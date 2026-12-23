import assert from 'node:assert/strict';
import test from 'node:test';
import type { Integrations } from '../src/integrations/index.js';
import { buyAsMiddleman, detected, fakeIntegrations, now, paperLot, setup } from './helpers.js';

const ewasteInput = { category: 'other', weight: 1, volume: 0, quantity: 1, geo: null };
const photo = { buffer: Buffer.from('image'), mimetype: 'image/png' };

test('concurrent offers reserve once and remove the listing from the shop', async () => {
  const { services, store, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const results = await Promise.allSettled([
    services.deals.offer(await actor('buyer'), 'listings', listing.id, 150),
    services.deals.offer(await actor('buyer2'), 'listings', listing.id, 150),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await store.query('deals')).length, 1);
  assert.equal((await store.get('listings', listing.id))!.status, 'assigned');
  assert.equal((await services.listings.shop(await actor('buyer'), { limit: 30 })).length, 0);
});

test('an offer at the asking total locks at once and notifies the seller', async () => {
  const { services, store, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const deal = await services.deals.offer(await actor('middle'), 'listings', listing.id, 100);
  assert.equal(deal.status, 'locked');
  assert.equal(deal.askingPrice, 100);
  assert.deepEqual(deal.summary, { name: 'Paper', category: 'paper', weight: 10 });
  const notes = await store.query('notifications', [['userId', '==', 'seller']]);
  assert.equal(notes[0]!.kind, 'deal_locked');
});

test('both parties must confirm; repeated completion writes exactly two ledger entries', async () => {
  const { services, store, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const deal = await services.deals.offer(await actor('middle'), 'listings', listing.id, 100);
  await services.deals.complete(await actor('seller'), deal.id);
  assert.equal((await store.query('ledgerEntries')).length, 0);
  await Promise.all([
    services.deals.complete(await actor('middle'), deal.id),
    services.deals.complete(await actor('middle'), deal.id),
  ]);
  const ledger = await store.query('ledgerEntries');
  assert.equal(ledger.length, 2);
  assert.deepEqual(
    ledger.map((l) => l.summary?.name),
    ['Paper', 'Paper'],
  );
  assert.equal((await store.get('listings', listing.id))!.middlemanId, 'middle');
  await assert.rejects(services.deals.complete(await actor('buyer2'), deal.id));
});

test('a below-asking offer needs the seller, whose acceptance locks it', async () => {
  const { services, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const deal = await services.deals.offer(await actor('buyer'), 'listings', listing.id, 90);
  assert.equal(deal.status, 'offered');
  await assert.rejects(services.deals.accept(await actor('buyer'), deal.id), /Seller must approve/);
  assert.equal((await services.deals.accept(await actor('seller'), deal.id)).status, 'locked');
  assert.equal((await services.deals.accept(await actor('buyer'), deal.id)).status, 'locked');
});

test('declining an offer releases the lot back to the shop; a locked deal cannot be declined', async () => {
  const { services, store, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const low = await services.deals.offer(await actor('buyer'), 'listings', listing.id, 50);
  const declined = await services.deals.decline(await actor('seller'), low.id);
  assert.equal(declined.status, 'cancelled');
  const released = (await store.get('listings', listing.id))!;
  assert.equal(released.status, 'listed');
  assert.equal(released.dealId, null);
  await assert.rejects(
    services.deals.complete(await actor('seller'), low.id),
    /Accept the deal first/,
  );
  const full = await services.deals.offer(await actor('buyer2'), 'listings', listing.id, 150);
  await assert.rejects(services.deals.decline(await actor('buyer2'), full.id), /not been agreed/);
});

test('aggregation needs completed, owned, single-category holdings and prevents reuse', async () => {
  const ctx = await setup();
  const { services, actor } = ctx;
  const unsold = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  await assert.rejects(
    services.inventory.aggregate(await actor('middle'), [unsold.id], 'paper', 200),
  );
  const owned = await buyAsMiddleman(ctx);
  await assert.rejects(
    services.inventory.aggregate(await actor('middle'), [owned.id], 'metal', 200),
    /one segregated material category/,
  );
  const batch = await services.inventory.aggregate(await actor('middle'), [owned.id], 'paper', 200);
  assert.equal(batch.totalWeight, 10);
  await assert.rejects(
    services.inventory.aggregate(await actor('middle'), [owned.id], 'paper', 200),
  );
  await assert.rejects(
    services.deals.offer(await actor('middle'), 'middlemanInventory', batch.id, 200),
  );
});

test('a mixed lot is split into segregated outputs before it can be batched', async () => {
  const ctx = await setup();
  const { services, actor } = ctx;
  const mixed = await buyAsMiddleman(ctx, {
    ...paperLot,
    category: 'mixed',
    name: 'Mixed',
    weight: 10,
  });
  await assert.rejects(
    services.inventory.aggregate(await actor('middle'), [mixed.id], 'paper', 100),
    /Inspect and categorize/,
  );
  const material = (category: string, weight: number) => ({
    name: category,
    category,
    condition: 'intact' as const,
    weight,
    quantity: 1,
  });
  await assert.rejects(
    services.inventory.process(await actor('middle'), mixed.id, [material('paper', 10)]),
    /at least two/,
  );
  await assert.rejects(
    services.inventory.process(await actor('middle'), mixed.id, [
      material('paper', 4),
      material('metal', 4),
    ]),
    /add up/,
  );
  const { outputListingIds } = await services.inventory.process(await actor('middle'), mixed.id, [
    material('paper', 6),
    material('metal', 4),
  ]);
  const batch = await services.inventory.aggregate(
    await actor('middle'),
    [outputListingIds[0]!],
    'paper',
    90,
  );
  assert.equal(batch.totalWeight, 6);
  await assert.rejects(
    services.inventory.process(await actor('middle'), mixed.id, [
      material('paper', 5),
      material('metal', 5),
    ]),
    /already processed/,
  );
});

test('priority picks the highest eligible tier and skips expired subscriptions', async () => {
  const { store, services, actor } = await setup();
  await store.run(async (tx) => {
    for (const [id, recyclerId, tier, expires] of [
      ['s1', 'buyer', 1, '2099-01-01T00:00:00.000Z'],
      ['s2', 'buyer2', 3, '2099-01-01T00:00:00.000Z'],
      ['s3', 'buyer', 3, '2000-01-01T00:00:00.000Z'],
    ] as const)
      tx.create('prioritySubscriptions', id, {
        id,
        recyclerId,
        category: 'paper',
        premiumTier: tier,
        active: true,
        expiresAt: expires,
        createdAt: now(),
      });
  });
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  assert.equal(listing.status, 'assigned');
  const deal = (await store.get('deals', listing.dealId!))!;
  assert.equal(deal.buyerId, 'buyer2');
  assert.equal(deal.assignmentType, 'priority_auto');
  assert.equal(deal.status, 'offered');
  await services.priority.assign(listing.id);
  assert.equal((await store.query('deals')).length, 1);
  assert.equal((await services.deals.accept(await actor('buyer2'), deal.id)).status, 'locked');
});

test('AI failure keeps the lot and opens a QC ticket; the QC price is final', async () => {
  const { services, store, actor } = await setup();
  const created = await services.listings.createEwaste(await actor('seller'), ewasteInput, photo);
  assert.ok(created.manualReviewRequired);
  assert.equal(created.listing!.status, 'qc_pending');
  assert.equal(created.listing!.aiPipeline.status, 'failed');
  assert.equal(created.listing!.aiPipeline.identification, null);
  const queue = await services.qc.queue(await actor('operator'));
  assert.equal(queue.length, 1);
  await services.qc.claim(await actor('operator'), created.ticketId!);
  await assert.rejects(
    services.qc.claim(await actor('admin'), created.ticketId!),
    /already claimed/,
  );
  await services.qc.complete(await actor('operator'), created.ticketId!, {
    name: 'Laptop batteries',
    category: 'electronic-battery',
    condition: 'damaged',
    finalPrice: 80,
    qcNotes: 'Inspected',
    useCase: 'Recycle',
  });
  const priced = (await store.get('listings', created.listingId))!;
  assert.equal(priced.name, 'Laptop batteries');
  assert.doesNotMatch(priced.priceNote, /AI|unavailable/i);
  assert.equal('qcNotes' in priced, false);
  await assert.rejects(
    services.deals.offer(await actor('middle'), 'listings', created.listingId, 79),
    /QC price is final/,
  );
  const deal = await services.deals.offer(await actor('middle'), 'listings', created.listingId, 80);
  assert.equal(deal.status, 'locked');
  assert.equal((await store.get('tickets', created.ticketId!))!.qcStatus, 'complete');
});

test('a recycler cannot buy raw e-waste from a collector', async () => {
  const { services, actor } = await setup();
  const created = await services.listings.createEwaste(await actor('seller'), ewasteInput, photo);
  await services.qc.complete(await actor('operator'), created.ticketId!, {
    category: 'ewaste-cables',
    condition: 'intact',
    finalPrice: 40,
    qcNotes: '',
    useCase: '',
  });
  await assert.rejects(
    services.deals.offer(await actor('buyer'), 'listings', created.listingId, 40),
    /processed by a middleman/,
  );
});

test("an operator's manual reference price survives an AI estimate", async () => {
  const ai: Integrations = { ...fakeIntegrations, detect: () => detected('paper') };
  const { store, services, actor } = await setup(ai);
  await services.prices.setManual('paper', {
    buyPrice: 99,
    sellPrice: 120,
    priceUnit: 'per_kg',
    priceNote: 'Checked at the local yard',
  });
  await services.listings.createEwaste(await actor('seller'), ewasteInput, photo);
  assert.equal((await store.get('priceReference', 'paper'))!.buyPrice, 99);
});

test('an upload failure creates no listing and no fallback image', async () => {
  const unavailable: Integrations = {
    ...fakeIntegrations,
    upload: async () => {
      throw new Error('Cloudinary unavailable');
    },
  };
  const { store, services, actor } = await setup(unavailable);
  await assert.rejects(
    services.listings.createEwaste(await actor('seller'), ewasteInput, photo),
    /Cloudinary unavailable/,
  );
  assert.equal((await store.query('listings')).length, 0);
});

test('without an estimate a known lot stays a draft that its owner can price', async () => {
  const offline: Integrations = {
    ...fakeIntegrations,
    estimate: async () => {
      throw new Error('offline');
    },
  };
  const { services, actor } = await setup(offline);
  const { buyPrice: _b, sellPrice: _s, ...unpriced } = paperLot;
  const draft = (await services.listings.createKnown(await actor('seller'), unpriced))!;
  assert.equal(draft.status, 'draft');
  await assert.rejects(
    services.listings.priceDraft(await actor('seller2'), draft.id, {
      buyPrice: 12,
      sellPrice: 18,
      priceUnit: 'per_kg',
    }),
    /not found/,
  );
  const priced = await services.listings.priceDraft(await actor('seller'), draft.id, {
    buyPrice: 12,
    sellPrice: 18,
    priceUnit: 'per_kg',
  });
  assert.equal(priced.status, 'listed');
});

test('a collector can withdraw an unreserved listing but not a reserved one', async () => {
  const { services, actor } = await setup();
  const first = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  assert.equal(
    (await services.listings.cancel(await actor('seller'), first.id)).status,
    'cancelled',
  );
  const second = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  await services.deals.offer(await actor('middle'), 'listings', second.id, 100);
  await assert.rejects(services.listings.cancel(await actor('seller'), second.id), /with a deal/);
  await assert.rejects(services.listings.cancel(await actor('seller2'), first.id), /another user/);
});

test('role changes are blocked by open deals but not by cancelled ones', async () => {
  const { services, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const deal = await services.deals.offer(await actor('buyer'), 'listings', listing.id, 10);
  await assert.rejects(services.users.changeRole('buyer', 'middleman'), /Finish active deals/);
  await services.deals.decline(await actor('buyer'), deal.id);
  assert.deepEqual(await services.users.changeRole('buyer', 'middleman'), {
    uid: 'buyer',
    role: 'middleman',
  });
  assert.equal((await actor('buyer')).user.verificationStatus, 'pending');
});
