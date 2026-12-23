import type { Store, Unit } from '../store/store.js';
import type { Integrations } from '../integrations/index.js';

/** Shared plumbing for every service. */
export class Context {
  constructor(
    readonly store: Store,
    readonly integrations: Integrations,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  now() {
    return this.clock().toISOString();
  }

  id() {
    return this.store.id();
  }

  /**
   * Notification documents are the live-update seam: the app polls them and a
   * client may also listen in Firestore.
   */
  notify(tx: Unit, userId: string, kind: string, resourceId: string, text: string, id = this.id()) {
    tx.create('notifications', id, { id, userId, kind, resourceId, text, createdAt: this.now() });
  }

  /** Queues an outbound WhatsApp message for the worker to deliver with retries. */
  queueWhatsapp(tx: Unit, to: string, text: string, id = this.id()) {
    const now = this.now();
    tx.create('jobs', id, {
      id,
      kind: 'whatsapp',
      status: 'pending',
      payload: { to, text },
      attempts: 0,
      availableAt: now,
      leaseUntil: null,
      leaseToken: null,
      createdAt: now,
    });
  }
}
