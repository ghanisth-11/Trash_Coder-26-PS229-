import { ensure, type Actor, type Ticket } from '../domain/index.js';
import type { QCInput } from '../validation.js';
import type { Context } from './context.js';
import type { Priority } from './priority.js';

export const QC_PRICE_NOTE = 'Inspected and priced by a QC operator. The price is final.';

/**
 * Operator quality control. The operator's `finalPrice` is a total for the
 * whole lot and is locked: later offers must match it exactly.
 */
export class QualityControl {
  constructor(
    private readonly ctx: Context,
    private readonly priority: Priority,
  ) {}

  /** Open tickets this operator may work on, oldest first, with their listings. */
  async queue(actor: Actor) {
    const admin = actor.user.role === 'admin';
    const tickets = (await this.ctx.store.query('tickets')).filter(
      (t) => t.qcStatus !== 'complete' && (!t.operatorId || t.operatorId === actor.uid || admin),
    );
    return tickets.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async claim(actor: Actor, ticketId: string) {
    return this.ctx.store.run(async (tx) => {
      const ticket = await tx.get('tickets', ticketId);
      ensure(ticket, 404, 'NOT_FOUND', 'Ticket not found');
      ensure(
        ticket.qcStatus !== 'complete' && (!ticket.operatorId || ticket.operatorId === actor.uid),
        409,
        'UNAVAILABLE',
        'Ticket is already claimed',
      );
      const next: Ticket = {
        ...ticket,
        operatorId: actor.uid,
        qcStatus: 'in_progress',
        collectedAt: ticket.collectedAt ?? this.ctx.now(),
      };
      tx.set('tickets', ticket.id, next);
      return next;
    });
  }

  /** Completes inspection, prices the lot and sends it to priority matching. */
  async complete(actor: Actor, ticketId: string, input: QCInput) {
    const listingId = await this.ctx.store.run(async (tx) => {
      const ticket = await tx.get('tickets', ticketId);
      ensure(ticket, 404, 'NOT_FOUND', 'Ticket not found');
      ensure(ticket.qcStatus !== 'complete', 409, 'ALREADY_COMPLETE', 'QC already completed');
      ensure(
        !ticket.operatorId || ticket.operatorId === actor.uid || actor.user.role === 'admin',
        403,
        'ASSIGNED_ELSEWHERE',
        'Ticket belongs to another operator',
      );
      const listing = await tx.get('listings', ticket.listingId);
      ensure(
        listing?.status === 'qc_pending' && !listing.dealId,
        409,
        'INVALID_STATE',
        'Listing is not awaiting QC',
      );
      const now = this.ctx.now();
      tx.set('tickets', ticket.id, {
        ...ticket,
        operatorId: actor.uid,
        qcStatus: 'complete',
        qcCategory: input.category,
        qcCondition: input.condition,
        qcNotes: input.qcNotes,
        useCase: input.useCase,
        finalPrice: input.finalPrice,
        collectedAt: ticket.collectedAt ?? now,
        pricedAt: now,
      });
      const name = input.name ?? listing.name;
      tx.set('listings', listing.id, {
        ...listing,
        name,
        category: input.category,
        condition: input.condition,
        finalPrice: input.finalPrice,
        qcPriceLocked: true,
        // Buyers see this note; the AI's own note may say it failed.
        priceNote: QC_PRICE_NOTE,
        status: 'priced',
        updatedAt: now,
      });
      this.ctx.notify(
        tx,
        listing.kabadiwalaId,
        'qc_complete',
        listing.id,
        `QC complete for "${name}". Final total price ₹${input.finalPrice.toLocaleString('en-IN')}.`,
      );
      return listing.id;
    });
    return this.priority.assign(listingId);
  }

  /** The open ticket for a listing, if any. */
  async openTicketFor(listingId: string) {
    const tickets = await this.ctx.store.query('tickets', [['listingId', '==', listingId]]);
    return tickets.find((t) => t.qcStatus !== 'complete') ?? null;
  }
}
