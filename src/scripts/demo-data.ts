import type { Auth, UserRecord } from 'firebase-admin/auth';
import type { Inventory, Listing, Role, User } from '../domain/index.js';
import type { Store } from '../store/store.js';

/** Demo accounts. These passwords are for demos only; never reuse them. */
export const demoAccounts = [
  {
    key: 'admin',
    email: 'admin@demo.local',
    password: 'admin123',
    name: 'Demo Administrator',
    role: 'admin',
  },
  {
    key: 'operator',
    email: 'operator@demo.local',
    password: 'operator123',
    name: 'Demo QC Operator',
    role: 'operator',
  },
  {
    key: 'collector',
    email: 'kabadiwala@demo.local',
    password: 'kabadiwala123',
    name: 'Demo Collector',
    role: 'kabadiwala',
  },
  {
    key: 'aggregator',
    email: 'middleman@demo.local',
    password: 'middleman123',
    name: 'Demo Aggregator',
    role: 'middleman',
  },
  {
    key: 'recycler',
    email: 'recycler@demo.local',
    password: 'recycler123',
    name: 'Demo Recycler',
    role: 'recycler',
  },
] as const satisfies ReadonlyArray<{
  key: string;
  email: string;
  password: string;
  name: string;
  role: Role;
}>;
export type DemoKey = (typeof demoAccounts)[number]['key'];

const hasCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

/** Creates or refreshes each demo Auth account and returns their UIDs. */
export async function ensureDemoIdentities(auth: Auth) {
  const ids = {} as Record<DemoKey, string>;
  for (const account of demoAccounts) {
    const profile = {
      email: account.email,
      password: account.password,
      displayName: account.name,
      emailVerified: true,
    };
    let identity: UserRecord;
    try {
      identity = await auth.updateUser((await auth.getUserByEmail(account.email)).uid, profile);
    } catch (error) {
      if (!hasCode(error, 'auth/user-not-found')) throw error;
      identity = await auth.createUser(profile);
    }
    ids[account.key] = identity.uid;
  }
  return ids;
}

const delhi = { lat: 28.6139, lng: 77.209 };

const lots = [
  {
    id: 'demo-collector-cardboard-lot',
    name: 'Sorted cardboard cartons',
    category: 'cardboard',
    subType: 'corrugated-cardboard',
    condition: 'intact',
    weight: 180,
    quantity: 24,
    buyPrice: 11,
    sellPrice: 15,
    priceNote: 'Clean, dry cartons bundled for pickup.',
  },
  {
    id: 'demo-collector-metal-lot',
    name: 'Iron and steel scrap',
    category: 'metal',
    subType: 'ferrous-scrap',
    condition: 'damaged',
    weight: 95,
    quantity: 18,
    buyPrice: 28,
    sellPrice: 36,
    priceNote: 'Sorted ferrous scrap, ready for weighing.',
  },
  {
    id: 'demo-collector-mixed-lot',
    name: 'Household mixed scrap',
    category: 'mixed',
    subType: 'household',
    condition: 'unknown',
    weight: 40,
    quantity: 1,
    buyPrice: 9,
    sellPrice: 12,
    priceNote: 'Paper, plastic and some metal together. Needs sorting.',
  },
];
const batches: Array<Pick<Inventory, 'id' | 'aggregatedCategory' | 'totalWeight' | 'askingPrice'>> =
  [
    {
      id: 'demo-aggregator-paper-lot',
      aggregatedCategory: 'paper',
      totalWeight: 420,
      askingPrice: 7140,
    },
    {
      id: 'demo-aggregator-plastic-lot',
      aggregatedCategory: 'plastic',
      totalWeight: 260,
      askingPrice: 14300,
    },
  ];

/**
 * Writes verified profiles and demo shop lots. Lots already in a deal are left
 * untouched, so re-running never breaks an ongoing demo.
 */
export async function seedDemoData(store: Store, ids: Record<DemoKey, string>) {
  const now = new Date().toISOString();
  for (const account of demoAccounts) {
    const uid = ids[account.key];
    await store.run(async (tx) => {
      const current = await tx.get('users', uid);
      const user: User = {
        id: uid,
        role: account.role,
        name: account.name,
        phone: '',
        email: account.email,
        address: 'Connaught Place',
        locality: 'new delhi',
        geo: delhi,
        available: account.role === 'kabadiwala',
        verificationStatus: 'verified',
        createdAt: current?.createdAt ?? now,
        lastActiveAt: now,
      };
      tx.set('users', uid, user);
    });
  }
  await store.run(async (tx) => {
    const existingLots = await Promise.all(lots.map((l) => tx.get('listings', l.id)));
    const existingBatches = await Promise.all(
      batches.map((b) => tx.get('middlemanInventory', b.id)),
    );
    lots.forEach((lot, index) => {
      const existing = existingLots[index];
      if (existing?.dealId || existing?.status === 'sold') return;
      const listing: Listing = {
        ...lot,
        type: 'known',
        status: 'listed',
        kabadiwalaId: ids.collector,
        middlemanId: null,
        volume: 0,
        photoUrl: [],
        isEwaste: false,
        needsOperatorQC: false,
        aiDescription: '',
        aiConfidence: 'high',
        aiFailed: false,
        aiPipeline: {
          status: 'not_run',
          model: 'demo-seed',
          promptVersion: 'demo-seed-v1',
          attemptedAt: null,
          completedAt: null,
          failureCode: null,
          identification: null,
          classification: null,
          pricing: null,
        },
        keyComponents: [],
        currency: 'INR',
        marketTrend: 'stable',
        priceUnit: 'per_kg',
        finalPrice: null,
        qcPriceLocked: false,
        geo: delhi,
        inventoryId: null,
        dealId: null,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      tx.set('listings', listing.id, listing);
    });
    batches.forEach((batch, index) => {
      const existing = existingBatches[index];
      if (existing?.dealId || existing?.status === 'sold') return;
      tx.set('middlemanInventory', batch.id, {
        ...batch,
        sourcedFrom: [],
        status: 'listed_to_recycler',
        dealId: null,
        middlemanId: ids.aggregator,
        createdAt: existing?.createdAt ?? now,
      });
    });
  });
}
