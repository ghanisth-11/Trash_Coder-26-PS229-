import type { Auth, UserRecord } from 'firebase-admin/auth';
import {
  isStaffRole,
  totalPrice,
  type Deal,
  type Inventory,
  type Listing,
  type Role,
  type User,
} from '../domain/index.js';
import { listingSummary } from '../services/deals.js';
import type { Store, Unit } from '../store/store.js';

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
export type DemoAccount = (typeof demoAccounts)[number];
export type DemoKey = DemoAccount['key'];
/** The staff accounts are optional, because a public project must not have them. */
export type DemoIds = Record<'collector' | 'aggregator' | 'recycler', string> &
  Partial<Record<DemoKey, string>>;

/** Demo accounts that are safe on a public site. Their passwords are in this repository. */
export const publicDemoAccounts = demoAccounts.filter((a) => !isStaffRole(a.role));

const hasCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

/** Creates or refreshes the given demo Auth accounts and returns their UIDs. */
export async function ensureDemoIdentities(
  auth: Auth,
  accounts: readonly DemoAccount[] = demoAccounts,
) {
  const ids = {} as DemoIds;
  for (const account of accounts) {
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
/** Each batch lists the collector lots it was made from, already bought by the aggregator. */
const batches = [
  {
    id: 'demo-aggregator-paper-lot',
    aggregatedCategory: 'paper',
    askingPrice: 7140,
    sources: [
      { id: 'demo-source-newspaper', name: 'Old newspapers', weight: 240, buyPrice: 12 },
      { id: 'demo-source-office-paper', name: 'Office paper', weight: 180, buyPrice: 13 },
    ],
  },
  {
    id: 'demo-aggregator-plastic-lot',
    aggregatedCategory: 'plastic',
    askingPrice: 14300,
    sources: [
      { id: 'demo-source-pet-bottles', name: 'PET bottles', weight: 150, buyPrice: 42 },
      { id: 'demo-source-hdpe-cans', name: 'HDPE cans', weight: 110, buyPrice: 40 },
    ],
  },
];

type LotDetails = Pick<
  Listing,
  | 'id'
  | 'name'
  | 'category'
  | 'subType'
  | 'condition'
  | 'weight'
  | 'quantity'
  | 'buyPrice'
  | 'sellPrice'
  | 'priceNote'
>;

/** A listed collector lot with every other field at its default. */
const demoListing = (
  lot: LotDetails,
  kabadiwalaId: string,
  createdAt: string,
  updatedAt: string,
): Listing => ({
  ...lot,
  type: 'known',
  status: 'listed',
  kabadiwalaId,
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
  createdAt,
  updatedAt,
});

/** The completed sale of a source lot to the aggregator, with its chat thread and ledger. */
function writeSourceSale(tx: Unit, source: Listing, ids: DemoIds) {
  const deal: Deal = {
    id: source.dealId!,
    listingId: source.id,
    inventoryId: null,
    sellerId: ids.collector,
    buyerId: ids.aggregator,
    sellerRole: 'kabadiwala',
    buyerRole: 'middleman',
    assignmentType: 'direct_offer',
    agreedPrice: totalPrice(source, 'middleman'),
    askingPrice: totalPrice(source, 'middleman'),
    status: 'completed',
    sellerApproved: true,
    confirmations: [ids.collector, ids.aggregator],
    lockedAt: source.createdAt,
    completedAt: source.createdAt,
    cancelledAt: null,
    cancelledBy: null,
    createdAt: source.createdAt,
    summary: listingSummary(source),
  };
  tx.set('deals', deal.id, deal);
  tx.set('chatThreads', deal.id, {
    id: deal.id,
    dealId: deal.id,
    participantIds: [deal.sellerId, deal.buyerId],
    operatorId: null,
  });
  for (const [userId, role, direction] of [
    [deal.sellerId, deal.sellerRole, 'credit'],
    [deal.buyerId, deal.buyerRole, 'debit'],
  ] as const) {
    const id = `${deal.id}_${direction}`;
    tx.set('ledgerEntries', id, {
      id,
      userId,
      role,
      dealId: deal.id,
      listingId: source.id,
      amount: deal.agreedPrice,
      direction,
      ts: source.createdAt,
      summary: deal.summary!,
    });
  }
}

/**
 * Writes verified profiles and demo shop lots. Lots already in a deal are left
 * untouched, so re-running never breaks an ongoing demo.
 */
export async function seedDemoData(store: Store, ids: DemoIds) {
  const now = new Date().toISOString();
  for (const account of demoAccounts) {
    const uid = ids[account.key];
    if (!uid) continue;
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
      const createdAt = existing?.createdAt ?? now;
      tx.set('listings', lot.id, demoListing(lot, ids.collector, createdAt, now));
    });
    batches.forEach((batch, index) => {
      const existing = existingBatches[index];
      if (existing?.dealId || existing?.status === 'sold') return;
      const createdAt = existing?.createdAt ?? now;
      const inventory: Inventory = {
        id: batch.id,
        middlemanId: ids.aggregator,
        sourcedFrom: batch.sources.map((s) => s.id),
        aggregatedCategory: batch.aggregatedCategory,
        totalWeight: batch.sources.reduce((sum, s) => sum + s.weight, 0),
        askingPrice: batch.askingPrice,
        status: 'listed_to_recycler',
        dealId: null,
        createdAt,
      };
      tx.set('middlemanInventory', batch.id, inventory);
      for (const source of batch.sources) {
        const details: LotDetails = {
          ...source,
          category: batch.aggregatedCategory,
          subType: batch.aggregatedCategory,
          condition: 'intact',
          quantity: 1,
          sellPrice: source.buyPrice + 4,
          priceNote: 'Sold to an aggregator and added to a bulk lot.',
        };
        const listing: Listing = {
          ...demoListing(details, ids.collector, createdAt, now),
          status: 'sold',
          middlemanId: ids.aggregator,
          inventoryId: batch.id,
          dealId: `${source.id}-deal`,
        };
        tx.set('listings', listing.id, listing);
        writeSourceSale(tx, listing, ids);
      }
    });
  });
}
