import { firebase } from './firebase.js';
import { realIntegrations } from './integrations/index.js';
import { createServices } from './services/index.js';

/**
 * Background worker: drains the WhatsApp job queue and re-runs priority
 * matching for any listing left `priced` by an interrupted request.
 */
const { store, config } = firebase();
const services = createServices(store, realIntegrations());

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    stopping = true;
  });

console.log('Kabadiwala Connect worker started');
while (!stopping) {
  try {
    await services.queue.tick();
    const priced = await store.query('listings', [['status', '==', 'priced']], 100);
    for (const listing of priced) await services.priority.assign(listing.id);
  } catch {
    console.error('Worker iteration failed; will retry');
  }
  if (!stopping) await new Promise((resolve) => setTimeout(resolve, config.WORKER_POLL_MS));
}
