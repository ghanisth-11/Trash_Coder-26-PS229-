import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import type { Integrations } from '../src/integrations/index.js';
import { buyAsMiddleman, detected, fakeIntegrations, paperLot, PNG, setup } from './helpers.js';

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

test('health and categories are public; everything else needs a token', async () => {
  const { app } = await setup();
  await request(app).get('/health').expect(200, { status: 'ok', version: 'local' });
  const categories = await request(app).get('/api/categories').expect(200);
  assert.ok(categories.body.categories.includes('ram-storage'));
  await request(app).get('/api/deals').expect(401);
  await request(app).get('/api/deals').set(as('nobody')).expect(401);
});

test('the Android app may call the API; unknown sites may not', async () => {
  const { app } = await setup();
  const preflight = (origin: string) =>
    request(app)
      .options('/api/auth/verify-token')
      .set({ Origin: origin, 'Access-Control-Request-Method': 'POST' });
  const android = await preflight('https://localhost');
  assert.equal(android.headers['access-control-allow-origin'], 'https://localhost');
  const other = await preflight('https://example.com');
  assert.equal(other.headers['access-control-allow-origin'], undefined);
});

test('one busy account is limited without locking out anyone else', async () => {
  const { app } = await setup();
  const server = app.listen(0);
  try {
    const statuses = new Set<number>();
    for (let i = 0; i < 31; i++) {
      const batch = Array.from({ length: 10 }, () =>
        request(server).get('/api/auth/me').set(as('new-busy')),
      );
      for (const response of await Promise.all(batch)) statuses.add(response.status);
    }
    assert.ok(statuses.has(429));
    await request(server).get('/api/auth/me').set(as('seller')).expect(200);
  } finally {
    server.close();
  }
});

test('onboarding creates a profile once; buyers start pending', async () => {
  const { app } = await setup();
  const fresh = await request(app)
    .post('/api/auth/verify-token')
    .set(as('new-aggregator'))
    .expect(200);
  assert.equal(fresh.body.profile, null);
  await request(app).get('/api/auth/me').set(as('new-aggregator')).expect(403);
  await request(app)
    .post('/api/auth/profile')
    .set(as('new-aggregator'))
    .send({ role: 'admin', name: 'Sneaky' })
    .expect(400);
  const created = await request(app)
    .post('/api/auth/profile')
    .set(as('new-aggregator'))
    .send({ role: 'middleman', name: 'Asha', locality: 'Delhi' })
    .expect(201);
  assert.equal(created.body.verificationStatus, 'pending');
  assert.equal(created.body.email, 'new-aggregator@example.test');
  await request(app)
    .post('/api/auth/profile')
    .set(as('new-aggregator'))
    .send({ role: 'middleman', name: 'Asha' })
    .expect(409);
  const me = await request(app).get('/api/auth/me').set(as('new-aggregator')).expect(200);
  assert.equal(me.body.name, 'Asha');
  const shop = await request(app).get('/api/middleman/collector-shop').set(as('new-aggregator'));
  assert.equal(shop.status, 200);
  await request(app)
    .post('/api/middleman/buy')
    .set(as('new-aggregator'))
    .send({ listingId: 'x', agreedPrice: 1 })
    .expect(403);
});

test('roles are enforced and the buyer shop hides private fields', async () => {
  const { app } = await setup();
  await request(app).post('/api/listings/known').set(as('buyer')).send(paperLot).expect(403);
  await request(app)
    .post('/api/listings/known')
    .set(as('seller'))
    .send({ ...paperLot, role: 'admin' })
    .expect(400);
  await request(app).post('/api/listings/known').set(as('seller')).send(paperLot).expect(201);
  const shop = await request(app)
    .get('/api/middleman/collector-shop')
    .set(as('middle'))
    .expect(200);
  const [item] = shop.body.items;
  assert.equal(item.price, 100);
  assert.equal(item.priceIsTotal, true);
  assert.equal(item.geo, undefined);
  assert.equal(item.kabadiwalaId, undefined);
  const recyclerView = await request(app).get('/api/recycler/collector-shop').set(as('buyer'));
  assert.equal(recyclerView.body.items[0].price, 150);
  const mine = await request(app).get('/api/listings/mine').set(as('seller')).expect(200);
  assert.equal(mine.body.items.length, 1);
});

test('a material scan identifies a photo without creating a listing', async () => {
  const ai: Integrations = {
    ...fakeIntegrations,
    detect: () => detected('copper-scrap', { needsOperatorQC: true }),
  };
  const { app, store } = await setup(ai);
  const scan = await request(app)
    .post('/api/detection/material')
    .set(as('seller'))
    .attach('photo', PNG, { filename: 'cable.png', contentType: 'image/png' })
    .expect(200);
  assert.equal(scan.body.detection.category, 'copper-scrap');
  assert.equal((await store.query('listings')).length, 0);
});

test('invalid geo, bodies and disguised images are rejected', async () => {
  const { app } = await setup();
  await request(app).get('/api/middleman/collector-shop?lat=20').set(as('middle')).expect(400);
  await request(app)
    .post('/api/listings/known')
    .set(as('seller'))
    .send({ ...paperLot, weight: -1 })
    .expect(400);
  const fake = await request(app)
    .post('/api/listings/ewaste')
    .set(as('seller'))
    .attach('photo', Buffer.from('<script>hi</script>'), 'fake.png')
    .expect(400);
  assert.equal(fake.body.error.code, 'INVALID_IMAGE');
  assert.ok(fake.body.error.requestId);
});

test('deals, ledger and administration are private', async () => {
  const { app, services, actor } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const deal = await services.deals.offer(await actor('buyer'), 'listings', listing.id, 150);
  await request(app).get(`/api/deals/${deal.id}`).set(as('buyer2')).expect(403);
  await request(app).get(`/api/listings/${listing.id}`).set(as('buyer2')).expect(403);
  await request(app).get('/api/admin/stats').set(as('seller')).expect(403);
  await request(app)
    .post('/api/auth/set-role')
    .set(as('seller'))
    .send({ uid: 'seller', role: 'admin' })
    .expect(403);
  const described = await request(app).get(`/api/deals/${deal.id}`).set(as('seller')).expect(200);
  assert.equal(described.body.side, 'seller');
  assert.equal(described.body.counterpartyName, 'buyer');
  const operatorView = await request(app)
    .get(`/api/deals/${deal.id}`)
    .set(as('operator'))
    .expect(200);
  assert.equal(operatorView.body.side, null);
});

test('the full collector → middleman → recycler journey works over HTTP', async () => {
  const { app, services, actor, store } = await setup();
  const listing = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  const bought = await request(app)
    .post('/api/middleman/buy')
    .set(as('middle'))
    .send({ listingId: listing.id, agreedPrice: 100 })
    .expect(201);
  assert.equal(bought.body.status, 'locked');
  for (const [action, user] of [
    ['accept', 'middle'],
    ['complete', 'seller'],
    ['complete', 'middle'],
  ] as const)
    await request(app).post(`/api/deals/${bought.body.id}/${action}`).set(as(user)).expect(200);

  const inventory = await request(app)
    .get('/api/middleman/inventory')
    .set(as('middle'))
    .expect(200);
  assert.equal(inventory.body.unaggregated.items.length, 1);
  const batch = await request(app)
    .post('/api/middleman/aggregate')
    .set(as('middle'))
    .send({ listingIds: [listing.id], aggregatedCategory: 'paper', askingPrice: 200 })
    .expect(201);
  await request(app)
    .post('/api/middleman/list-to-recycler')
    .set(as('middle'))
    .send({ inventoryId: batch.body.id })
    .expect(200);
  const shop = await request(app).get('/api/recycler/middleman-shop').set(as('buyer')).expect(200);
  assert.deepEqual(shop.body.items[0], {
    id: batch.body.id,
    name: 'Paper bulk lot',
    category: 'paper',
    condition: 'processed',
    weight: 10,
    quantity: 1,
    photoUrl: [],
    price: 200,
    priceUnit: 'per_lot',
    priceNote: 'Processed and segregated by an aggregator.',
    priceIsTotal: true,
    status: 'listed_to_recycler',
  });
  const offered = await request(app)
    .post(`/api/recycler/offer/inventory/${batch.body.id}`)
    .set(as('buyer'))
    .send({ agreedPrice: 200 })
    .expect(201);
  for (const user of ['middle', 'buyer'])
    await request(app).post(`/api/deals/${offered.body.id}/complete`).set(as(user)).expect(200);

  assert.equal((await store.get('middlemanInventory', batch.body.id))!.status, 'sold');
  assert.equal((await store.query('ledgerEntries')).length, 4);
  const ledger = await request(app).get('/api/ledger').set(as('middle')).expect(200);
  assert.deepEqual(ledger.body.items.map((e: { direction: string }) => e.direction).sort(), [
    'credit',
    'debit',
  ]);
  const deals = await request(app).get('/api/deals').set(as('middle')).expect(200);
  assert.equal(deals.body.items.length, 2);
  const notes = await request(app).get('/api/notifications').set(as('seller')).expect(200);
  assert.ok(notes.body.items.some((n: { kind: string }) => n.kind === 'deal_completed'));
  const stats = await request(app).get('/api/admin/stats').set(as('admin')).expect(200);
  assert.equal(stats.body.completedDeals, 2);
  assert.equal(stats.body.totalValueTransacted, 300);
});

test('deal chat is limited to the parties and one mediating operator', async () => {
  const ctx = await setup();
  const { app, store } = ctx;
  await buyAsMiddleman(ctx);
  const [deal] = await store.query('deals');
  await request(app)
    .post(`/api/deals/${deal!.id}/chat`)
    .set(as('seller'))
    .send({ text: 'Pickup at 5?' })
    .expect(201);
  await request(app)
    .post(`/api/deals/${deal!.id}/chat`)
    .set(as('operator'))
    .send({ text: 'I will mediate.' })
    .expect(201);
  await request(app)
    .post(`/api/deals/${deal!.id}/chat`)
    .set(as('buyer'))
    .send({ text: 'Let me in' })
    .expect(403);
  const chat = await request(app).get(`/api/deals/${deal!.id}/chat`).set(as('middle')).expect(200);
  assert.equal(chat.body.items.length, 2);
  assert.equal(chat.body.thread.operatorId, 'operator');
});

test('operators see QC tickets with listing details and set the final price', async () => {
  const { app } = await setup();
  const created = await request(app)
    .post('/api/listings/ewaste')
    .set(as('seller'))
    .field('weight', '2')
    .attach('photo', PNG, { filename: 'battery.png', contentType: 'image/png' })
    .expect(201);
  assert.equal(created.body.listing.status, 'qc_pending');
  const tickets = await request(app).get('/api/operator/tickets').set(as('operator')).expect(200);
  assert.equal(tickets.body.items[0].listing.id, created.body.listingId);
  await request(app).get('/api/operator/tickets').set(as('seller')).expect(403);
  const priced = await request(app)
    .patch(`/api/operator/tickets/${created.body.ticketId}`)
    .set(as('operator'))
    .send({ category: 'electronic-battery', condition: 'damaged', finalPrice: 240 })
    .expect(200);
  assert.equal(priced.body.status, 'listed');
  assert.equal(priced.body.finalPrice, 240);
});

test('unverified buyers cannot buy or subscribe; admins verify them', async () => {
  const { app, store, users } = await setup();
  await store.run(async (tx) =>
    tx.set('users', 'buyer', { ...users.buyer!, verificationStatus: 'pending' }),
  );
  const subscription = {
    category: 'paper',
    premiumTier: 3,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  };
  await request(app)
    .post('/api/recycler/offer/listings/missing')
    .set(as('buyer'))
    .send({ agreedPrice: 10 })
    .expect(403);
  await request(app).post('/api/recycler/priority').set(as('buyer')).send(subscription).expect(403);
  await request(app)
    .patch('/api/admin/users/buyer/verify')
    .set(as('admin'))
    .send({ verificationStatus: 'verified' })
    .expect(200);
  await request(app).post('/api/recycler/priority').set(as('buyer')).send(subscription).expect(200);
  const subs = await request(app).get('/api/recycler/priority').set(as('buyer')).expect(200);
  assert.equal(subs.body.items.length, 1);
});

test('admins set reference prices that everyone can read', async () => {
  const { app } = await setup();
  await request(app)
    .patch('/api/admin/price/paper')
    .set(as('admin'))
    .send({ buyPrice: 12, sellPrice: 18, priceUnit: 'per_kg', priceNote: 'Local rate' })
    .expect(200);
  const prices = await request(app).get('/api/prices').set(as('seller')).expect(200);
  assert.equal(prices.body.items[0].source, 'operator_manual');
  await request(app)
    .patch('/api/admin/price/paper')
    .set(as('operator'))
    .send({ buyPrice: 1, sellPrice: 1, priceUnit: 'per_kg', priceNote: 'x' })
    .expect(403);
});
