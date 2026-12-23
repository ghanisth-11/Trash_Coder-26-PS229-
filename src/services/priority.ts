import {
  ensure,
  needsMiddlemanProcessing,
  totalPrice,
  type Actor,
  type Subscription,
} from '../domain/index.js';
import type { Context } from './context.js';
import { listingSummary, type Deals } from './deals.js';

/**
 * Recycler priority subscriptions. When a listing is priced, the highest-tier
 * active subscription of a verified recycler reserves it automatically
 * (tier 3 first, then the oldest subscription, then a stable ID order).
 */
export class Priority {
  constructor(
    private readonly ctx: Context,
    private readonly deals: Deals,
  ) {}

  /** Finishes matching for lots left `priced` when a request was cut off midway. */
  async recover() {
    const stuck = await this.ctx.store.query('listings', [['status', '==', 'priced']], 100);
    for (const listing of stuck) await this.assign(listing.id);
    return stuck.length;
  }

  /** Moves a `priced` listing to `assigned` (priority match) or `listed` (shop). */
  async assign(listingId: string) {
    return this.ctx.store.run(async (tx) => {
      const listing = await tx.get('listings', listingId);
      ensure(listing, 404, 'NOT_FOUND', 'Listing not found');
      if (listing.status !== 'priced') return listing;
      const now = this.ctx.now();
      if (needsMiddlemanProcessing(listing)) {
        const next = { ...listing, status: 'listed' as const, updatedAt: now };
        tx.set('listings', listing.id, next);
        return next;
      }
      const subscriptions = await tx.query('prioritySubscriptions', [
        ['category', '==', listing.category],
      ]);
      const eligible = subscriptions
        .filter((s) => s.active && s.expiresAt > now && s.recyclerId !== listing.kabadiwalaId)
        .sort(
          (a, b) =>
            b.premiumTier - a.premiumTier ||
            a.createdAt.localeCompare(b.createdAt) ||
            a.id.localeCompare(b.id),
        );
      let buyer = null;
      for (const sub of eligible) {
        const user = await tx.get('users', sub.recyclerId);
        if (user?.role === 'recycler' && user.verificationStatus === 'verified') {
          buyer = user;
          break;
        }
      }
      const next = { ...listing, updatedAt: now };
      if (buyer) {
        const price = totalPrice(listing, 'recycler');
        const deal = this.deals.open(tx, {
          sellerId: listing.kabadiwalaId,
          sellerRole: 'kabadiwala',
          buyerId: buyer.id,
          buyerRole: 'recycler',
          agreedPrice: price,
          askingPrice: price,
          listingId: listing.id,
          inventoryId: null,
          assignmentType: 'priority_auto',
          sellerApproved: true,
          locked: false,
          summary: listingSummary(listing),
        });
        next.status = 'assigned';
        next.dealId = deal.id;
        this.ctx.notify(
          tx,
          buyer.id,
          'priority_assignment',
          deal.id,
          `"${listing.name}" matched your priority subscription and is reserved for you. Accept or decline.`,
        );
      } else next.status = 'listed';
      tx.set('listings', listing.id, next);
      return next;
    });
  }

  async subscribe(
    actor: Actor,
    input: Pick<Subscription, 'category' | 'premiumTier' | 'active' | 'expiresAt'>,
  ) {
    const id = `${actor.uid}_${input.category}`;
    return this.ctx.store.run(async (tx) => {
      const previous = await tx.get('prioritySubscriptions', id);
      const sub: Subscription = {
        ...input,
        id,
        recyclerId: actor.uid,
        createdAt: previous?.createdAt ?? this.ctx.now(),
      };
      tx.set('prioritySubscriptions', id, sub);
      return sub;
    });
  }

  async mine(actor: Actor) {
    const now = this.ctx.now();
    return (
      await this.ctx.store.query('prioritySubscriptions', [['recyclerId', '==', actor.uid]])
    ).filter((s) => s.active && s.expiresAt > now);
  }
}
