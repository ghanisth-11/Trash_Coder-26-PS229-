import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { AppError, slug, type Price } from '../domain/index.js';
import { createApp } from '../http/app.js';
import { validateImageInput, type Integrations } from '../integrations/index.js';
import { createServices } from '../services/index.js';
import { MemoryStore } from '../store/memory.js';
import { demoAccounts, ensureDemoIdentities, seedDemoData } from './demo-data.js';

/**
 * Offline local mode. Runs the API and worker against an in-memory store and
 * the Firebase Auth emulator, with demo accounts and lots already seeded.
 * Nothing touches a real Firebase project, Cloudinary, Gemini or WhatsApp.
 *
 *   npx firebase emulators:start --only auth --project demo-kabadiwala
 *   npm run local
 */
const PROJECT_ID = 'demo-kabadiwala';
const PORT = Number(process.env.PORT ?? 3000);
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';

const rates: Record<string, [number, number]> = {
  paper: [12, 15],
  cardboard: [11, 14],
  plastic: [18, 24],
  metal: [28, 36],
  glass: [2, 4],
  mixed: [8, 11],
  'copper-scrap': [600, 680],
  other: [5, 8],
};

const offline: Integrations = {
  // Photos stay in memory as data URLs so they still show in the app.
  upload: async (input) => {
    const image = validateImageInput(input);
    return `data:${image.mimetype};base64,${image.buffer.toString('base64')}`;
  },
  // No AI offline: e-waste goes to the operator QC queue, as it does when Gemini fails.
  detect: async () => {
    throw new AppError(503, 'AI_UNAVAILABLE', 'AI is not available in local mode');
  },
  estimate: async (category): Promise<Price> => {
    const [buyPrice, sellPrice] = rates[category] ?? rates.other!;
    return {
      category: slug(category),
      buyPrice,
      sellPrice,
      priceUnit: 'per_kg',
      currency: 'INR',
      priceNote: 'Local-mode reference rate; verify locally before trading.',
      marketTrend: 'stable',
      source: 'gemini_estimate',
      lastUpdated: new Date().toISOString(),
    };
  },
  send: async (to, text) => console.log(`[whatsapp → ${to}] ${text}`),
};

const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
const auth = getAuth(app);
const store = new MemoryStore();
const services = createServices(store, offline);

await seedDemoData(store, await ensureDemoIdentities(auth));

createApp({
  store,
  integrations: offline,
  services,
  verifyToken: (token) => auth.verifyIdToken(token),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3001')
    .split(',')
    .map((s) => s.trim()),
  validateWebhook: (secret) =>
    secret === (process.env.OPENWA_WEBHOOK_SECRET ?? 'local-webhook-secret'),
}).listen(PORT, () => {
  console.log(`Kabadiwala Connect local API on http://localhost:${PORT} (in-memory data)`);
  for (const a of demoAccounts) console.log(`  ${a.role.padEnd(10)} ${a.email} / ${a.password}`);
});

setInterval(() => {
  void services.queue.tick().catch(() => console.error('Local worker tick failed'));
}, 2000);
