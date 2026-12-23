import { firebase } from './firebase.js';
import { createApp } from './http/app.js';
import { realIntegrations } from './integrations/index.js';
import { createServices } from './services/index.js';

const { config, store, auth } = firebase();
const integrations = realIntegrations();
const services = createServices(store, integrations);
const app = createApp({
  store,
  integrations,
  services,
  verifyToken: (token) => auth.verifyIdToken(token, true),
  corsOrigins: config.corsOrigins,
  trustProxyHops: config.TRUST_PROXY_HOPS,
});

const server = app.listen(config.PORT, () =>
  console.log(`Kabadiwala Connect API listening on port ${config.PORT}`),
);
// A restart may have cut a request off between pricing a lot and offering it.
services.priority
  .recover()
  .catch(() => console.error('Could not check for unfinished lots; the worker will retry'));

for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  });
