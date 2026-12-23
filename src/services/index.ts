import type { Integrations } from '../integrations/index.js';
import type { Store } from '../store/store.js';
import { Context } from './context.js';
import { Deals } from './deals.js';
import { InventoryService } from './inventory.js';
import { Listings } from './listings.js';
import { Pickups } from './pickups.js';
import { Prices } from './prices.js';
import { Priority } from './priority.js';
import { QualityControl } from './qc.js';
import { Users } from './users.js';
import { JobQueue } from './whatsapp.js';

/** Builds every service over one store, shared by the API and the worker. */
export function createServices(store: Store, integrations: Integrations) {
  const ctx = new Context(store, integrations);
  const deals = new Deals(ctx);
  const priority = new Priority(ctx, deals);
  return {
    ctx,
    store,
    integrations,
    deals,
    priority,
    listings: new Listings(ctx, priority),
    qc: new QualityControl(ctx, priority),
    inventory: new InventoryService(ctx),
    users: new Users(ctx),
    pickups: new Pickups(ctx),
    prices: new Prices(ctx),
    queue: new JobQueue(ctx),
  };
}
export type Services = ReturnType<typeof createServices>;
