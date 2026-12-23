import {
  ensure,
  isStaffRole,
  needsMiddlemanProcessing,
  notFound,
  totalPrice,
  type Actor,
  type Deal,
  type DealSummary,
  type Inventory,
  type Listing,
  type Role,
} from '../domain/index.js';
import type { Unit } from '../store/store.js';
import type { Context } from './context.js';

export type OfferTarget = 'listings' | 'middlemanInventory';

interface OpenDeal {
  sellerId: string;
  sellerRole: Role;
  buyerId: string;
  buyerRole: Role;
  agreedPrice: number;
  askingPrice: number;
  listingId: string | null;
  inventoryId: string | null;
  assignmentType: Deal['assignmentType'];
  sellerApproved: boolean;
  locked: boolean;
  summary: DealSummary;
}

const inr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export const listingSummary = (l: Listing): DealSummary => ({
  name: l.name,
  category: l.category,
  weight: l.weight,
});
export const batchName = (category: string) => {
  const words = category.replace(/-/g, ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} bulk lot`;
};
export const inventorySummary = (i: Inventory): DealSummary => ({
  name: batchName(i.aggregatedCategory),
  category: i.aggregatedCategory,
  weight: i.totalWeight,
});

/**
 * Deal lifecycle. Creating an offer reserves the item in the same transaction,
 * so two buyers can never hold the same lot. A deal completes only when both
 * original parties confirm, which writes two immutable ledger entries.
 */
export class Deals {
  constructor(private readonly ctx: Context) {}

  /** Writes a new deal and its chat thread. Caller reserves the item. */
  open(tx: Unit, input: OpenDeal): Deal {
    const now = this.ctx.now();
    const deal: Deal = {
      id: this.ctx.id(),
      listingId: input.listingId,
      inventoryId: input.inventoryId,
      sellerId: input.sellerId,
      buyerId: input.buyerId,
      sellerRole: input.sellerRole,
      buyerRole: input.buyerRole,
      assignmentType: input.assignmentType,
      agreedPrice: input.agreedPrice,
      askingPrice: input.askingPrice,
      status: input.locked ? 'locked' : 'offered',
      sellerApproved: input.sellerApproved,
      confirmations: [],
      lockedAt: input.locked ? now : null,
      completedAt: null,
      cancelledAt: null,
      cancelledBy: null,
      createdAt: now,
      summary: input.summary,
    };
    tx.create('deals', deal.id, deal);
    tx.create('chatThreads', deal.id, {
      id: deal.id,
      dealId: deal.id,
      participantIds: [deal.sellerId, deal.buyerId],
      operatorId: null,
    });
    return deal;
  }

  /**
   * A buyer offers a total price for a collector lot or an aggregator batch.
   * At or above the asking total, the deal locks at once. Below it, the seller
   * must accept first.
   */
  async offer(actor: Actor, target: OfferTarget, targetId: string, amount: number) {
    const role = actor.user.role;
    ensure(role === 'middleman' || role === 'recycler', 403, 'FORBIDDEN', 'Buyer role required');
    return this.ctx.store.run(async (tx) => {
      const item = await tx.get(target, targetId);
      ensure(item, 404, 'NOT_FOUND', 'Item not found');
      let sellerId: string;
      let sellerRole: Role;
      let asking: number;
      let summary: DealSummary;
      if (target === 'listings') {
        const listing = item as Listing;
        ensure(
          role !== 'recycler' || !needsMiddlemanProcessing(listing),
          403,
          'MIDDLEMEN_REQUIRED',
          'Mixed material and e-waste must be processed by a middleman before recycler purchase',
        );
        ensure(
          listing.status === 'listed' && !listing.dealId,
          409,
          'UNAVAILABLE',
          'Listing is already reserved or unavailable',
        );
        ensure(
          !listing.qcPriceLocked || amount === listing.finalPrice,
          409,
          'QC_PRICE_LOCKED',
          'Operator QC price is final',
        );
        sellerId = listing.kabadiwalaId;
        sellerRole = 'kabadiwala';
        asking = totalPrice(listing, role);
        summary = listingSummary(listing);
      } else {
        ensure(role === 'recycler', 403, 'FORBIDDEN', 'Only recyclers buy inventory');
        const batch = item as Inventory;
        ensure(
          batch.status === 'listed_to_recycler' && !batch.dealId,
          409,
          'UNAVAILABLE',
          'Inventory is unavailable',
        );
        sellerId = batch.middlemanId;
        sellerRole = 'middleman';
        asking = batch.askingPrice;
        summary = inventorySummary(batch);
      }
      ensure(sellerId !== actor.uid, 409, 'SELF_PURCHASE', 'Cannot buy your own item');
      const meetsAsking = amount >= asking;
      const deal = this.open(tx, {
        sellerId,
        sellerRole,
        buyerId: actor.uid,
        buyerRole: role,
        agreedPrice: amount,
        askingPrice: asking,
        listingId: target === 'listings' ? targetId : null,
        inventoryId: target === 'middlemanInventory' ? targetId : null,
        assignmentType: 'direct_offer',
        sellerApproved: meetsAsking,
        locked: meetsAsking,
        summary,
      });
      if (target === 'listings')
        tx.set('listings', targetId, {
          ...(item as Listing),
          status: 'assigned',
          dealId: deal.id,
          updatedAt: this.ctx.now(),
        });
      else
        tx.set('middlemanInventory', targetId, {
          ...(item as Inventory),
          status: 'assigned',
          dealId: deal.id,
        });
      this.ctx.notify(
        tx,
        sellerId,
        meetsAsking ? 'deal_locked' : 'offer',
        deal.id,
        meetsAsking
          ? `${actor.user.name} bought "${summary.name}" for ${inr(amount)}. Confirm when it is handed over.`
          : `${actor.user.name} offered ${inr(amount)} for "${summary.name}" (asking ${inr(asking)}). Accept or decline.`,
      );
      return deal;
    });
  }

  private async load(tx: Unit, actor: Actor, dealId: string) {
    const deal = await tx.get('deals', dealId);
    ensure(deal, 404, 'NOT_FOUND', 'Deal not found');
    ensure(
      deal.sellerId === actor.uid || deal.buyerId === actor.uid,
      403,
      'FORBIDDEN',
      'Only deal parties can do this',
    );
    return deal;
  }

  private counterparty(deal: Deal, uid: string) {
    return deal.sellerId === uid ? deal.buyerId : deal.sellerId;
  }

  /**
   * Seller approval of a below-asking offer locks it, because the buyer already
   * committed by offering. For a priority match, the recycler's acceptance locks it.
   */
  async accept(actor: Actor, dealId: string) {
    return this.ctx.store.run(async (tx) => {
      const deal = await this.load(tx, actor, dealId);
      ensure(
        deal.status === 'offered' || deal.status === 'locked',
        409,
        'INVALID_STATE',
        deal.status === 'completed' ? 'Deal already complete' : 'Deal was cancelled',
      );
      if (deal.status === 'locked') return deal;
      const isSeller = actor.uid === deal.sellerId;
      if (isSeller) deal.sellerApproved = true;
      else
        ensure(
          deal.sellerApproved,
          409,
          'SELLER_APPROVAL_REQUIRED',
          'Seller must approve a below-asking offer',
        );
      const locks = !isSeller || deal.assignmentType === 'direct_offer';
      if (locks) {
        deal.status = 'locked';
        deal.lockedAt = this.ctx.now();
        this.ctx.notify(
          tx,
          this.counterparty(deal, actor.uid),
          'deal_locked',
          deal.id,
          `Deal for "${deal.summary?.name ?? 'your lot'}" is agreed at ${inr(deal.agreedPrice)}. Confirm when it is handed over.`,
        );
      }
      tx.set('deals', deal.id, deal);
      return deal;
    });
  }

  /** Either party may back out before a deal locks. The item returns to its shop. */
  async decline(actor: Actor, dealId: string) {
    return this.ctx.store.run(async (tx) => {
      const deal = await this.load(tx, actor, dealId);
      if (deal.status === 'cancelled') return deal;
      ensure(
        deal.status === 'offered',
        409,
        'INVALID_STATE',
        'Only an offer that has not been agreed can be declined',
      );
      const listing = deal.listingId ? await tx.get('listings', deal.listingId) : null;
      const batch = deal.inventoryId ? await tx.get('middlemanInventory', deal.inventoryId) : null;
      const now = this.ctx.now();
      if (listing?.dealId === deal.id)
        tx.set('listings', listing.id, {
          ...listing,
          status: 'listed',
          dealId: null,
          updatedAt: now,
        });
      if (batch?.dealId === deal.id)
        tx.set('middlemanInventory', batch.id, {
          ...batch,
          status: 'listed_to_recycler',
          dealId: null,
        });
      const next: Deal = { ...deal, status: 'cancelled', cancelledAt: now, cancelledBy: actor.uid };
      tx.set('deals', deal.id, next);
      this.ctx.notify(
        tx,
        this.counterparty(deal, actor.uid),
        'deal_cancelled',
        deal.id,
        `${actor.user.name} declined the deal for "${deal.summary?.name ?? 'a lot'}".`,
      );
      return next;
    });
  }

  /** Records a handover confirmation. The second confirmation completes the deal. */
  async complete(actor: Actor, dealId: string) {
    return this.ctx.store.run(async (tx) => {
      const deal = await this.load(tx, actor, dealId);
      if (deal.status === 'completed') return deal;
      ensure(deal.status === 'locked', 409, 'INVALID_STATE', 'Accept the deal first');
      const listing = deal.listingId ? await tx.get('listings', deal.listingId) : null;
      const batch = deal.inventoryId ? await tx.get('middlemanInventory', deal.inventoryId) : null;
      ensure(
        (listing ?? batch)?.dealId === deal.id,
        409,
        'INVALID_STATE',
        'Reservation does not match deal',
      );
      const now = this.ctx.now();
      deal.confirmations = Array.from(new Set([...deal.confirmations, actor.uid]));
      const other = this.counterparty(deal, actor.uid);
      if (deal.confirmations.length < 2) {
        if (!deal.confirmations.includes(other))
          this.ctx.notify(
            tx,
            other,
            'handover_confirmed',
            deal.id,
            `${actor.user.name} confirmed the handover of "${deal.summary?.name ?? 'the lot'}". Please confirm too.`,
          );
      } else {
        deal.status = 'completed';
        deal.completedAt = now;
        for (const [userId, role, direction] of [
          [deal.sellerId, deal.sellerRole, 'credit'],
          [deal.buyerId, deal.buyerRole, 'debit'],
        ] as const) {
          const id = `${deal.id}_${direction}`;
          tx.create('ledgerEntries', id, {
            id,
            userId,
            role,
            dealId: deal.id,
            listingId: deal.listingId,
            amount: deal.agreedPrice,
            direction,
            ts: now,
            ...(deal.summary ? { summary: deal.summary } : {}),
          });
        }
        if (listing)
          tx.set('listings', listing.id, {
            ...listing,
            status: 'sold',
            middlemanId: deal.buyerRole === 'middleman' ? deal.buyerId : null,
            updatedAt: now,
          });
        if (batch) tx.set('middlemanInventory', batch.id, { ...batch, status: 'sold' });
        this.ctx.notify(
          tx,
          other,
          'deal_completed',
          deal.id,
          `Deal for "${deal.summary?.name ?? 'the lot'}" is complete. ${inr(deal.agreedPrice)} recorded in your ledger.`,
        );
      }
      tx.set('deals', deal.id, deal);
      return deal;
    });
  }

  /** Reads a deal the actor may see: its parties and staff. */
  async read(actor: Actor, dealId: string) {
    const deal = await this.ctx.store.get('deals', dealId);
    if (!deal) throw notFound('Deal');
    ensure(
      deal.buyerId === actor.uid || deal.sellerId === actor.uid || isStaffRole(actor.user.role),
      403,
      'FORBIDDEN',
      'Deal is private',
    );
    return deal;
  }

  /** The actor's deals, newest first. */
  async mine(actor: Actor) {
    const [buying, selling] = await Promise.all([
      this.ctx.store.query('deals', [['buyerId', '==', actor.uid]]),
      this.ctx.store.query('deals', [['sellerId', '==', actor.uid]]),
    ]);
    const all = new Map([...buying, ...selling].map((d) => [d.id, d]));
    return [...all.values()];
  }

  /**
   * Adds the actor's side and the other party's display name to each deal,
   * so a client can say who it is trading with.
   */
  async describe(actor: Actor, deals: Deal[]) {
    const ids = [...new Set(deals.flatMap((d) => [d.sellerId, d.buyerId]))];
    const users = await Promise.all(ids.map((id) => this.ctx.store.get('users', id)));
    const names = new Map(users.filter((u) => u !== null).map((u) => [u.id, u.name]));
    return deals.map((deal) => {
      const side =
        deal.buyerId === actor.uid ? 'buyer' : deal.sellerId === actor.uid ? 'seller' : null;
      const otherId = side === 'buyer' ? deal.sellerId : deal.buyerId;
      return {
        ...deal,
        side,
        sellerName: names.get(deal.sellerId) ?? 'Seller',
        buyerName: names.get(deal.buyerId) ?? 'Buyer',
        counterpartyName: side ? (names.get(otherId) ?? 'Trader') : null,
        confirmedByMe: deal.confirmations.includes(actor.uid),
      };
    });
  }

  async messages(actor: Actor, dealId: string) {
    const deal = await this.read(actor, dealId);
    const [thread, messages] = await Promise.all([
      this.ctx.store.get('chatThreads', deal.id),
      this.ctx.store.query('chatMessages', [['dealId', '==', deal.id]]),
    ]);
    return { deal, thread, messages: messages.sort((a, b) => a.ts.localeCompare(b.ts)) };
  }

  /** Posts to a deal's chat. The first staff member to post becomes its mediator. */
  async post(actor: Actor, dealId: string, text: string) {
    const deal = await this.read(actor, dealId);
    return this.ctx.store.run(async (tx) => {
      const thread = await tx.get('chatThreads', deal.id);
      ensure(thread, 404, 'NOT_FOUND', 'Thread not found');
      const staff = isStaffRole(actor.user.role);
      ensure(
        !staff ||
          !thread.operatorId ||
          thread.operatorId === actor.uid ||
          actor.user.role === 'admin',
        403,
        'ASSIGNED_ELSEWHERE',
        'Another operator mediates this chat',
      );
      if (staff && !thread.operatorId)
        tx.set('chatThreads', thread.id, { ...thread, operatorId: actor.uid });
      const message = {
        id: this.ctx.id(),
        dealId: deal.id,
        senderId: actor.uid,
        text,
        ts: this.ctx.now(),
      };
      tx.create('chatMessages', message.id, message);
      return message;
    });
  }
}

export const isOpenDeal = (deal: Deal) => deal.status === 'offered' || deal.status === 'locked';
