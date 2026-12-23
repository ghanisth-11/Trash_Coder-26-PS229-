import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { categories } from '../domain/index.js';
import type { Integrations } from '../integrations/index.js';
import { createServices, type Services } from '../services/index.js';
import type { Store } from '../store/store.js';
import {
  apiLimit,
  authenticate,
  errorHandler,
  loadProfile,
  notFoundRoute,
  requestId,
  requestLog,
  userLimit,
  type VerifyToken,
} from './middleware.js';
import { onboardingRoutes, profileRoutes } from './routes/auth.js';
import { listingRoutes } from './routes/listings.js';
import { personalRoutes } from './routes/personal.js';
import { adminRoutes, operatorRoutes } from './routes/staff.js';
import { dealRoutes, middlemanRoutes, recyclerRoutes } from './routes/trading.js';
import { webhookRoutes } from './routes/webhook.js';

/** Where the Capacitor Android app is served from (see frontend/capacitor.config.ts). */
const ANDROID_APP_ORIGIN = 'https://localhost';

export interface AppDependencies {
  store: Store;
  integrations: Integrations;
  verifyToken: VerifyToken;
  corsOrigins?: string[];
  trustProxyHops?: number;
  /** Overrides the OpenWA shared-secret check (tests). */
  validateWebhook?: (secret: string) => boolean;
  services?: Services;
}

/**
 * The HTTP API. Public: `/health`, `/api/categories` and the secret-checked
 * OpenWA webhook. Everything else needs a Firebase ID token and, past
 * onboarding, a profile whose role is checked on every route.
 */
export function createApp(deps: AppDependencies) {
  const services = deps.services ?? createServices(deps.store, deps.integrations);
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', deps.trustProxyHops ?? 0);
  app.use(helmet());
  app.use(
    cors({ origin: [...(deps.corsOrigins ?? ['http://localhost:3001']), ANDROID_APP_ORIGIN] }),
  );
  app.use(requestId, requestLog);

  app.get('/health', (_req, res) => {
    // Render sets the commit, so a deploy can be confirmed from outside.
    res.json({ status: 'ok', version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? 'local' });
  });

  app.use('/api', apiLimit);
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '32kb' }));

  app.use('/api', webhookRoutes(services, deps.validateWebhook));
  app.get('/api/categories', (_req, res) => {
    res.json({ categories });
  });

  const auth = [authenticate(deps.verifyToken), userLimit];
  app.use('/api', onboardingRoutes(services, auth));
  app.use('/api', auth, loadProfile(services));
  app.use('/api', profileRoutes(services));
  app.use('/api', listingRoutes(services));
  app.use('/api', middlemanRoutes(services));
  app.use('/api', recyclerRoutes(services));
  app.use('/api', dealRoutes(services));
  app.use('/api', operatorRoutes(services));
  app.use('/api', personalRoutes(services));
  app.use('/api', adminRoutes(services));

  app.use(notFoundRoute);
  app.use(errorHandler);
  return app;
}
