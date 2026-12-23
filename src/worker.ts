import { firebase } from './firebase.js';
import { realIntegrations } from './integrations/index.js';
import { createServices } from './services/index.js';
import { nextPollMs } from './services/whatsapp.js';

/**
 * Background worker: drains the WhatsApp job queue and re-runs priority
 * matching for any listing left `priced` by an interrupted request.
 */
const { store, config } = firebase();
const services = createServices(store, realIntegrations());
const RECOVER_EVERY_MS = 60_000;

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.on(signal, () => {
    stopping = true;
  });

console.log('Kabadiwala Connect worker started');
let wait = config.WORKER_POLL_MS;
let recoverAt = 0;
while (!stopping) {
  let processed = 0;
  try {
    processed = await services.queue.tick();
    if (Date.now() >= recoverAt) {
      await services.priority.recover();
      recoverAt = Date.now() + RECOVER_EVERY_MS;
    }
  } catch {
    console.error('Worker iteration failed; will retry');
  }
  wait = nextPollMs(processed, wait, config.WORKER_POLL_MS);
  if (!stopping) await new Promise((resolve) => setTimeout(resolve, wait));
}
