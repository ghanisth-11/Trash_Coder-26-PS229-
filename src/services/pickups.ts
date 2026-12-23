import { ensure, type Actor, type Pickup } from '../domain/index.js';
import type { Context } from './context.js';

/** Household pickups that arrive through WhatsApp. */
export class Pickups {
  constructor(private readonly ctx: Context) {}

  /** Admins see every request; a collector sees those assigned to them. */
  async list(actor: Actor) {
    return actor.user.role === 'admin'
      ? this.ctx.store.query('whatsappRequests')
      : this.ctx.store.query('whatsappRequests', [['assignedKabadiwalaId', '==', actor.uid]]);
  }

  async complete(actor: Actor, pickupId: string) {
    return this.ctx.store.run(async (tx) => {
      const pickup = await tx.get('whatsappRequests', pickupId);
      ensure(pickup, 404, 'NOT_FOUND', 'Pickup not found');
      ensure(
        pickup.assignedKabadiwalaId === actor.uid || actor.user.role === 'admin',
        403,
        'FORBIDDEN',
        'Pickup belongs to another collector',
      );
      ensure(pickup.status !== 'pending', 409, 'INVALID_STATE', 'Assign a collector first');
      const next: Pickup = { ...pickup, status: 'completed' };
      tx.set('whatsappRequests', pickup.id, next);
      if (pickup.status !== 'completed')
        this.ctx.queueWhatsapp(
          tx,
          pickup.fromNumber,
          'Your Kabadiwala Connect pickup is marked complete. Thank you for recycling!',
        );
      return next;
    });
  }

  /** An admin assigns a pending request to an available collector. */
  async assign(pickupId: string, kabadiwalaId: string) {
    return this.ctx.store.run(async (tx) => {
      const pickup = await tx.get('whatsappRequests', pickupId);
      const collector = await tx.get('users', kabadiwalaId);
      ensure(
        pickup && pickup.status !== 'completed',
        409,
        'INVALID_STATE',
        'Pickup is unavailable',
      );
      ensure(
        collector?.role === 'kabadiwala' &&
          collector.available &&
          collector.verificationStatus !== 'rejected',
        409,
        'UNAVAILABLE',
        'Collector unavailable',
      );
      const next: Pickup = { ...pickup, status: 'assigned', assignedKabadiwalaId: collector.id };
      tx.set('whatsappRequests', pickup.id, next);
      this.ctx.notify(
        tx,
        collector.id,
        'pickup_assigned',
        pickup.id,
        'A household pickup has been assigned to you.',
      );
      this.ctx.queueWhatsapp(
        tx,
        pickup.fromNumber,
        `${collector.name} will collect your scrap. Preferred time: ${pickup.preferredTime}.`,
      );
      return next;
    });
  }
}
