import type { Actor, Role, User } from '../src/domain/index.js';
import { createApp } from '../src/http/app.js';
import type { AIResult, Integrations } from '../src/integrations/index.js';
import { createServices } from '../src/services/index.js';
import type { KnownInput } from '../src/validation.js';
import { MemoryStore } from '../src/store/memory.js';

export const now = () => new Date().toISOString();
export const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Offline integrations: uploads succeed, AI detection fails, estimates are fixed. */
export const fakeIntegrations: Integrations = {
  upload: async () => 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
  detect: async () => {
    throw new Error('simulated failure');
  },
  estimate: async (category) => ({
    category,
    buyPrice: 10,
    sellPrice: 15,
    priceUnit: 'per_kg',
    currency: 'INR',
    priceNote: 'Approximate estimate; verify locally.',
    marketTrend: 'stable',
    source: 'gemini_estimate',
    lastUpdated: now(),
  }),
  send: async () => {},
};

export async function detected(
  category: string,
  overrides: Partial<AIResult['detection']> = {},
): Promise<AIResult> {
  const detection = {
    name: category,
    category,
    subType: category,
    condition: 'intact' as const,
    isEwaste: false,
    needsOperatorQC: false,
    keyComponents: [],
    confidence: 'high' as const,
    ...overrides,
  };
  const price = await fakeIntegrations.estimate(category);
  return {
    description: `A ${category}.`,
    detection,
    price,
    provenance: {
      model: 'test-model',
      promptVersion: 'test-v1',
      identification: `A ${category}.`,
      classification: detection,
      pricing: price,
    },
  };
}

export const paperLot: KnownInput = {
  category: 'paper',
  name: 'Paper',
  weight: 10,
  volume: 0,
  quantity: 1,
  geo: null,
  buyPrice: 10,
  sellPrice: 15,
  priceUnit: 'per_kg',
};

const people: Array<[string, Role]> = [
  ['seller', 'kabadiwala'],
  ['seller2', 'kabadiwala'],
  ['middle', 'middleman'],
  ['buyer', 'recycler'],
  ['buyer2', 'recycler'],
  ['operator', 'operator'],
  ['admin', 'admin'],
];

/**
 * A fresh in-memory marketplace with one verified account per role. Bearer
 * tokens in HTTP tests are simply the user ID.
 */
export async function setup(integrations: Integrations = fakeIntegrations) {
  const store = new MemoryStore();
  const users: Record<string, User> = {};
  for (const [id, role] of people) {
    const user: User = {
      id,
      role,
      name: id,
      phone: '',
      email: `${id}@example.test`,
      geo: { lat: 28.6, lng: 77.2 },
      address: '',
      locality: 'delhi',
      available: true,
      verificationStatus: 'verified',
      createdAt: now(),
      lastActiveAt: now(),
    };
    users[id] = user;
    await store.run(async (tx) => tx.create('users', id, user));
  }
  const services = createServices(store, integrations);
  const app = createApp({
    store,
    integrations,
    services,
    verifyToken: async (token) => {
      if (!(await store.get('users', token)) && !token.startsWith('new-'))
        throw new Error('invalid');
      return { uid: token, email: `${token}@example.test` };
    },
    validateWebhook: (secret) => secret === 'valid',
  });
  /** Reads the current profile so role and verification changes are seen. */
  const actor = async (id: string): Promise<Actor> => ({
    uid: id,
    user: (await store.get('users', id))!,
  });
  return { store, app, services, actor, users };
}

/** Takes a collector lot all the way to a completed middleman purchase. */
export async function buyAsMiddleman(
  ctx: Awaited<ReturnType<typeof setup>>,
  input: KnownInput = paperLot,
) {
  const { services, actor } = ctx;
  const listing = (await services.listings.createKnown(await actor('seller'), input))!;
  const deal = await services.deals.offer(await actor('middle'), 'listings', listing.id, 100000);
  await services.deals.complete(await actor('seller'), deal.id);
  await services.deals.complete(await actor('middle'), deal.id);
  return (await ctx.store.get('listings', listing.id))!;
}
