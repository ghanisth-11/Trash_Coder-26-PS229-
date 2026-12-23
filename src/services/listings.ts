import {
  AppError,
  distanceKm,
  ensure,
  isStaffRole,
  needsMiddlemanProcessing,
  notFound,
  totalPrice,
  type Actor,
  type AiPipeline,
  type Listing,
  type Price,
  type Role,
  type Ticket,
} from '../domain/index.js';
import {
  defaultModel,
  PROMPT_VERSION,
  type AIResult,
  type ImageInput,
} from '../integrations/index.js';
import type { EwasteInput, KnownInput, ShopQuery } from '../validation.js';
import type { Context } from './context.js';
import type { Priority } from './priority.js';
import { QC_PRICE_NOTE } from './qc.js';

const SELLER_PRICE_NOTE = 'Seller supplied price; verify before trading.';

/** The restricted view of a listing that buyers see. No seller ID or exact location. */
export function shopItem(listing: Listing, buyerRole: Role) {
  return {
    id: listing.id,
    name: listing.name,
    category: listing.category,
    subType: listing.subType,
    condition: listing.condition,
    weight: listing.weight,
    volume: listing.volume,
    quantity: listing.quantity,
    photoUrl: listing.photoUrl,
    price: totalPrice(listing, buyerRole),
    priceUnit: listing.priceUnit,
    priceNote: listing.priceNote,
    priceIsTotal: true as const,
    qcPriceLocked: listing.qcPriceLocked,
    status: listing.status,
    requiresMiddlemanProcessing: needsMiddlemanProcessing(listing),
    createdAt: listing.createdAt,
  };
}

function failureCode(error: unknown): AiPipeline['failureCode'] {
  if (
    error instanceof AppError &&
    (error.code === 'AI_UNAVAILABLE' || error.code === 'INVALID_MODEL_RESPONSE')
  )
    return error.code;
  if (error instanceof Error && /zod|json|parse|model response/i.test(error.message))
    return 'INVALID_MODEL_RESPONSE';
  if (error instanceof Error && /AI_UNAVAILABLE/i.test(error.message)) return 'AI_UNAVAILABLE';
  return 'UNKNOWN';
}

/** Collector listings: creation, AI detection, manual pricing, cancellation and shops. */
export class Listings {
  constructor(
    private readonly ctx: Context,
    private readonly priority: Priority,
  ) {}

  /** Returns the reference price, estimating and caching it on first use. */
  async reference(category: string): Promise<Price> {
    const existing = await this.ctx.store.get('priceReference', category);
    if (existing) return existing;
    const estimate = await this.ctx.integrations.estimate(category);
    return this.ctx.store.run(async (tx) => {
      const current = await tx.get('priceReference', category);
      if (current) return current;
      tx.create('priceReference', category, { ...estimate, id: category });
      return estimate;
    });
  }

  private blank(actor: Actor, input: KnownInput | EwasteInput, photoUrl: string[]): Listing {
    const now = this.ctx.now();
    return {
      id: this.ctx.id(),
      type: 'known',
      status: 'draft',
      kabadiwalaId: actor.uid,
      middlemanId: null,
      category: input.category,
      subType: '',
      name: 'Scrap material',
      condition: 'unknown',
      weight: input.weight,
      volume: input.volume,
      quantity: input.quantity,
      photoUrl,
      isEwaste: false,
      needsOperatorQC: false,
      aiDescription: '',
      aiConfidence: '',
      aiFailed: false,
      aiPipeline: {
        status: 'not_run',
        model: defaultModel(),
        promptVersion: PROMPT_VERSION,
        attemptedAt: null,
        completedAt: null,
        failureCode: null,
        identification: null,
        classification: null,
        pricing: null,
      },
      keyComponents: [],
      currency: 'INR',
      marketTrend: null,
      buyPrice: 0,
      sellPrice: 0,
      priceUnit: 'per_kg',
      priceNote: '',
      finalPrice: null,
      qcPriceLocked: false,
      geo: input.geo ?? actor.user.geo,
      inventoryId: null,
      dealId: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * A known material. Seller rates win; otherwise the reference price is used.
   * With neither, the lot stays a draft the seller can price later.
   */
  async createKnown(actor: Actor, input: KnownInput, image?: ImageInput) {
    const photos = image ? [await this.ctx.integrations.upload(image)] : [];
    const sellerPriced = input.buyPrice !== undefined && input.sellPrice !== undefined;
    let reference: Price | null = await this.ctx.store.get('priceReference', input.category);
    if (!reference && !sellerPriced) {
      try {
        reference = await this.reference(input.category);
      } catch {
        // No estimate: the draft keeps the manual pricing route open.
      }
    }
    const listing: Listing = {
      ...this.blank(actor, input, photos),
      name: input.name,
      buyPrice: input.buyPrice ?? reference?.buyPrice ?? 0,
      sellPrice: input.sellPrice ?? reference?.sellPrice ?? 0,
      priceUnit: sellerPriced ? input.priceUnit : (reference?.priceUnit ?? input.priceUnit),
      priceNote: reference?.priceNote ?? SELLER_PRICE_NOTE,
      marketTrend: reference?.marketTrend ?? null,
    };
    listing.status = reference || sellerPriced ? 'priced' : 'draft';
    await this.ctx.store.run(async (tx) => tx.create('listings', listing.id, listing));
    if (listing.status === 'priced') await this.priority.assign(listing.id);
    return this.ctx.store.get('listings', listing.id);
  }

  /**
   * E-waste always has a photo. Gemini identifies and prices it; e-waste and
   * high-value metal go to operator QC. If AI fails, the lot is kept and a
   * manual-review QC ticket is opened instead.
   */
  async createEwaste(actor: Actor, input: EwasteInput, image: ImageInput) {
    const listing = this.blank(actor, input, [await this.ctx.integrations.upload(image)]);
    listing.type = 'ewaste';
    listing.isEwaste = true;
    listing.needsOperatorQC = true;
    const attemptedAt = this.ctx.now();
    let ai: AIResult | null = null;
    try {
      ai = await this.ctx.integrations.detect(image);
      Object.assign(listing, {
        category: ai.detection.category,
        subType: ai.detection.subType,
        name: ai.detection.name,
        condition: ai.detection.condition,
        isEwaste: ai.detection.isEwaste,
        needsOperatorQC: ai.detection.needsOperatorQC,
        aiDescription: ai.description,
        aiConfidence: ai.detection.confidence,
        keyComponents: ai.detection.keyComponents,
        currency: ai.price.currency,
        marketTrend: ai.price.marketTrend,
        buyPrice: ai.price.buyPrice,
        sellPrice: ai.price.sellPrice,
        priceUnit: ai.price.priceUnit,
        priceNote: ai.price.priceNote,
        aiPipeline: {
          ...ai.provenance,
          status: 'succeeded',
          attemptedAt,
          completedAt: this.ctx.now(),
          failureCode: null,
        },
      } satisfies Partial<Listing>);
    } catch (error) {
      listing.aiFailed = true;
      listing.aiConfidence = 'low';
      listing.aiPipeline = {
        ...listing.aiPipeline,
        status: 'failed',
        attemptedAt,
        failureCode: failureCode(error),
      };
      listing.priceNote =
        'AI unavailable. Operator must identify and price this material manually.';
    }
    if (listing.priceUnit === 'per_kg' && listing.weight <= 0) listing.needsOperatorQC = true;
    listing.status = listing.needsOperatorQC ? 'qc_pending' : 'priced';
    const ticket: Ticket | null = listing.needsOperatorQC
      ? {
          id: this.ctx.id(),
          listingId: listing.id,
          kabadiwalaId: actor.uid,
          operatorId: null,
          aiCategory: listing.category,
          aiConfidence: listing.aiConfidence,
          qcStatus: 'pending',
          qcCategory: null,
          qcCondition: null,
          qcNotes: '',
          finalPrice: null,
          useCase: '',
          collectedAt: null,
          pricedAt: null,
          createdAt: this.ctx.now(),
        }
      : null;
    await this.ctx.store.run(async (tx) => {
      const reference = ai ? await tx.get('priceReference', listing.category) : null;
      tx.create('listings', listing.id, listing);
      if (ticket) tx.create('tickets', ticket.id, ticket);
      // An operator's manual reference price is never overwritten by an AI estimate.
      if (ai && reference?.source !== 'operator_manual')
        tx.set('priceReference', listing.category, { ...ai.price, id: listing.category });
      if (ticket && process.env.OPERATOR_ALERT_WHATSAPP)
        this.ctx.queueWhatsapp(
          tx,
          process.env.OPERATOR_ALERT_WHATSAPP,
          `QC ticket ${ticket.id} needs inspection.`,
        );
    });
    if (!ticket) await this.priority.assign(listing.id);
    return {
      listingId: listing.id,
      ticketId: ticket?.id ?? null,
      aiResult: ai,
      manualReviewRequired: listing.aiFailed,
      listing: await this.ctx.store.get('listings', listing.id),
    };
  }

  /** Read-only photo identification. Creates nothing and stores no image. */
  async scan(image: ImageInput) {
    const result = await this.ctx.integrations.detect(image);
    return { description: result.description, detection: result.detection, price: result.price };
  }

  /** The owner prices a known-material draft. */
  async priceDraft(
    actor: Actor,
    listingId: string,
    input: Pick<Listing, 'buyPrice' | 'sellPrice' | 'priceUnit'>,
  ) {
    await this.ctx.store.run(async (tx) => {
      const listing = await tx.get('listings', listingId);
      ensure(listing?.kabadiwalaId === actor.uid, 404, 'NOT_FOUND', 'Listing not found');
      ensure(
        listing.type === 'known' && listing.status === 'draft',
        409,
        'INVALID_STATE',
        'Only known-material drafts can be manually priced',
      );
      tx.set('listings', listingId, {
        ...listing,
        ...input,
        status: 'priced',
        priceNote: SELLER_PRICE_NOTE,
        updatedAt: this.ctx.now(),
      });
    });
    return this.priority.assign(listingId);
  }

  /**
   * Withdraws a lot that has no deal. Collectors may withdraw drafts and
   * unreserved shop listings; admins may withdraw anything unreserved.
   */
  async cancel(actor: Actor, listingId: string) {
    const admin = actor.user.role === 'admin';
    return this.ctx.store.run(async (tx) => {
      const listing = await tx.get('listings', listingId);
      ensure(listing, 404, 'NOT_FOUND', 'Listing not found');
      ensure(
        admin || listing.kabadiwalaId === actor.uid,
        403,
        'FORBIDDEN',
        'Listing belongs to another user',
      );
      ensure(
        !listing.dealId && listing.status !== 'sold',
        409,
        'ACTIVE_DEAL',
        'Cannot remove an item with a deal',
      );
      ensure(
        admin || listing.status === 'draft' || listing.status === 'listed',
        409,
        'INVALID_STATE',
        'Only drafts and unreserved listings can be withdrawn',
      );
      const tickets = await tx.query('tickets', [['listingId', '==', listing.id]]);
      tx.set('listings', listing.id, {
        ...listing,
        status: 'cancelled',
        updatedAt: this.ctx.now(),
      });
      for (const t of tickets) tx.delete('tickets', t.id);
      return { id: listing.id, status: 'cancelled' as const };
    });
  }

  /** An admin sets a final total on an unreserved, inspected listing. */
  async adminReprice(
    listingId: string,
    input: { name?: string; finalPrice: number; category: string; condition: Listing['condition'] },
  ) {
    await this.ctx.store.run(async (tx) => {
      const listing = await tx.get('listings', listingId);
      ensure(listing, 404, 'NOT_FOUND', 'Listing not found');
      ensure(
        !listing.dealId && !['sold', 'cancelled', 'qc_pending'].includes(listing.status),
        409,
        'INVALID_STATE',
        'Cannot reprice a reserved, sold, cancelled or uninspected listing',
      );
      // Only listing fields are copied; QC notes belong to the ticket.
      tx.set('listings', listingId, {
        ...listing,
        name: input.name ?? listing.name,
        category: input.category,
        condition: input.condition,
        finalPrice: input.finalPrice,
        priceNote: QC_PRICE_NOTE,
        qcPriceLocked: true,
        status: 'priced',
        updatedAt: this.ctx.now(),
      });
    });
    return this.priority.assign(listingId);
  }

  async mine(actor: Actor) {
    return this.ctx.store.query('listings', [['kabadiwalaId', '==', actor.uid]]);
  }

  /**
   * Participants and staff see the full listing. Anyone else sees only the
   * restricted shop view, and only while it is listed.
   */
  async view(actor: Actor, listingId: string) {
    const listing = await this.ctx.store.get('listings', listingId);
    if (!listing) throw notFound('Listing');
    const deal = listing.dealId ? await this.ctx.store.get('deals', listing.dealId) : null;
    const participant =
      listing.kabadiwalaId === actor.uid ||
      listing.middlemanId === actor.uid ||
      deal?.buyerId === actor.uid ||
      isStaffRole(actor.user.role);
    if (participant) return listing;
    ensure(listing.status === 'listed', 403, 'FORBIDDEN', 'This listing is private');
    return shopItem(listing, actor.user.role);
  }

  /** The Collector Shop for a middleman or recycler. */
  async shop(buyer: Actor, query: ShopQuery) {
    const role = buyer.user.role;
    const listings = await this.ctx.store.query('listings', [['status', '==', 'listed']]);
    return listings
      .filter((l) => l.kabadiwalaId !== buyer.uid)
      .filter((l) => {
        const price = totalPrice(l, role);
        return (
          (!query.category || l.category === query.category) &&
          (query.minPrice === undefined || price >= query.minPrice) &&
          (query.maxPrice === undefined || price <= query.maxPrice) &&
          (query.radiusKm === undefined ||
            (l.geo !== null &&
              distanceKm({ lat: query.lat!, lng: query.lng! }, l.geo) <= query.radiusKm))
        );
      })
      .map((l) => shopItem(l, role));
  }
}
