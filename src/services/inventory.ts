import {
  ensure,
  needsMiddlemanProcessing,
  type Actor,
  type Inventory,
  type Listing,
} from '../domain/index.js';
import type { ProcessedMaterial, ShopQuery } from '../validation.js';
import type { Context } from './context.js';
import { batchName } from './deals.js';

/** A purchased lot that can go straight into a category batch. */
export const isBatchReady = (l: Listing) =>
  l.status === 'sold' &&
  !l.inventoryId &&
  !l.processedInto?.length &&
  (!needsMiddlemanProcessing(l) || Boolean(l.middlemanInspectedAt));

/** A purchased mixed or e-waste lot that must be split before batching. */
export const isAwaitingProcessing = (l: Listing) =>
  l.status === 'sold' &&
  !l.inventoryId &&
  needsMiddlemanProcessing(l) &&
  !l.middlemanInspectedAt &&
  !l.processedInto?.length;

/**
 * Middleman inventory. Purchased lots are inspected and split when needed,
 * then grouped into single-category batches that recyclers can buy.
 */
export class InventoryService {
  constructor(private readonly ctx: Context) {}

  /** Splits a purchased mixed or e-waste lot into segregated, weighed outputs. */
  async process(actor: Actor, listingId: string, materials: ProcessedMaterial[]) {
    return this.ctx.store.run(async (tx) => {
      const source = await tx.get('listings', listingId);
      ensure(
        source?.status === 'sold' && source.middlemanId === actor.uid && !source.inventoryId,
        409,
        'INVALID_HOLDING',
        'Only your completed purchases can be processed',
      );
      ensure(
        needsMiddlemanProcessing(source),
        409,
        'PROCESSING_NOT_REQUIRED',
        'This material does not need special processing',
      );
      ensure(
        !source.middlemanInspectedAt && !source.processedInto?.length,
        409,
        'ALREADY_PROCESSED',
        'This lot was already processed',
      );
      const processedWeight = materials.reduce((sum, m) => sum + m.weight, 0);
      ensure(
        processedWeight > 0 &&
          (source.weight === 0 || Math.abs(processedWeight - source.weight) <= 0.05),
        400,
        'WEIGHT_MISMATCH',
        'Processed material weights must add up to the purchased lot weight',
      );
      if (source.category === 'mixed')
        ensure(
          materials.length >= 2,
          400,
          'SEGREGATION_REQUIRED',
          'Split a mixed lot into at least two material categories',
        );
      const now = this.ctx.now();
      const outputIds = materials.map(() => this.ctx.id());
      materials.forEach((material, index) => {
        const output: Listing = {
          ...source,
          id: outputIds[index]!,
          type: 'known',
          name: material.name,
          category: material.category,
          condition: material.condition,
          weight: material.weight,
          quantity: material.quantity,
          isEwaste: false,
          needsOperatorQC: false,
          inventoryId: null,
          dealId: null,
          middlemanInspectedAt: now,
          parentListingId: source.id,
          processedInto: [],
          updatedAt: now,
        };
        tx.create('listings', output.id, output);
      });
      tx.set('listings', source.id, {
        ...source,
        weight: source.weight || processedWeight,
        processedInto: outputIds,
        updatedAt: now,
      });
      return { sourceListingId: source.id, outputListingIds: outputIds };
    });
  }

  /** Groups completed, owned, same-category holdings into one batch. */
  async aggregate(actor: Actor, listingIds: string[], category: string, askingPrice: number) {
    return this.ctx.store.run(async (tx) => {
      const listings = await Promise.all(listingIds.map((id) => tx.get('listings', id)));
      const owned: Listing[] = [];
      for (const listing of listings) {
        ensure(
          listing?.status === 'sold' && listing.middlemanId === actor.uid && !listing.inventoryId,
          409,
          'INVALID_HOLDING',
          'Every listing must be purchased, completed, owned by you and not already aggregated',
        );
        owned.push(listing);
      }
      ensure(
        owned.every((l) => !needsMiddlemanProcessing(l) || l.middlemanInspectedAt),
        409,
        'PROCESSING_REQUIRED',
        'Inspect and categorize e-waste and mixed material before creating a batch',
      );
      ensure(
        category !== 'mixed' && owned.every((l) => l.category === category),
        409,
        'CATEGORY_MISMATCH',
        'A category bulk lot can contain only one segregated material category',
      );
      const batch: Inventory = {
        id: this.ctx.id(),
        middlemanId: actor.uid,
        sourcedFrom: listingIds,
        aggregatedCategory: category,
        totalWeight: Math.round(owned.reduce((s, l) => s + l.weight, 0) * 1000) / 1000,
        askingPrice,
        status: 'holding',
        dealId: null,
        createdAt: this.ctx.now(),
      };
      tx.create('middlemanInventory', batch.id, batch);
      for (const listing of owned)
        tx.set('listings', listing.id, { ...listing, inventoryId: batch.id });
      return batch;
    });
  }

  /** Publishes a batch to the recyclers' Middleman Shop, optionally repricing it. */
  async listToRecycler(actor: Actor, inventoryId: string, askingPrice?: number) {
    return this.ctx.store.run(async (tx) => {
      const batch = await tx.get('middlemanInventory', inventoryId);
      ensure(batch?.middlemanId === actor.uid, 404, 'NOT_FOUND', 'Inventory not found');
      ensure(
        batch.status === 'holding' || batch.status === 'listed_to_recycler',
        409,
        'INVALID_STATE',
        'Inventory already reserved',
      );
      const next: Inventory = {
        ...batch,
        status: 'listed_to_recycler',
        askingPrice: askingPrice ?? batch.askingPrice,
      };
      tx.set('middlemanInventory', batch.id, next);
      return next;
    });
  }

  /** The middleman's batches and purchased lots not yet in a batch. */
  async holdings(actor: Actor) {
    const [batches, listings] = await Promise.all([
      this.ctx.store.query('middlemanInventory', [['middlemanId', '==', actor.uid]]),
      this.ctx.store.query('listings', [['middlemanId', '==', actor.uid]]),
    ]);
    return { batches, unaggregated: listings.filter((l) => !l.inventoryId) };
  }

  /** The recyclers' Middleman Shop: listed batches only. */
  async shop(query: ShopQuery) {
    const batches = await this.ctx.store.query('middlemanInventory', [
      ['status', '==', 'listed_to_recycler'],
    ]);
    return batches
      .filter(
        (b) =>
          (!query.category || b.aggregatedCategory === query.category) &&
          (query.minPrice === undefined || b.askingPrice >= query.minPrice) &&
          (query.maxPrice === undefined || b.askingPrice <= query.maxPrice) &&
          // Batches have no location, so a radius search matches none.
          query.radiusKm === undefined,
      )
      .map((batch) => ({
        id: batch.id,
        name: batchName(batch.aggregatedCategory),
        category: batch.aggregatedCategory,
        condition: 'processed',
        weight: batch.totalWeight,
        quantity: batch.sourcedFrom.length,
        photoUrl: [] as string[],
        price: batch.askingPrice,
        priceUnit: 'per_lot' as const,
        priceNote: 'Processed and segregated by an aggregator.',
        priceIsTotal: true as const,
        status: batch.status,
      }));
  }
}
