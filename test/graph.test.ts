import assert from 'node:assert/strict';
import test from 'node:test';
import { publicDemoAccounts, seedDemoData } from '../src/scripts/demo-data.js';
import { nextPollMs } from '../src/services/whatsapp.js';
import { MemoryStore } from '../src/store/memory.js';
import { graphProblems } from './graph.js';
import { buyAsMiddleman, paperLot, setup } from './helpers.js';

test('the demo data is a connected graph, also without the staff accounts', async () => {
  const store = new MemoryStore();
  const ids = { collector: 'c', aggregator: 'a', recycler: 'r' };
  await seedDemoData(store, ids);
  await seedDemoData(store, ids);
  assert.deepEqual(await graphProblems(store), []);
  assert.equal((await store.query('users')).length, 3);
  assert.deepEqual(
    publicDemoAccounts.map((a) => a.role),
    ['kabadiwala', 'middleman', 'recycler'],
  );
  for (const batch of await store.query('middlemanInventory'))
    assert.equal(batch.sourcedFrom.length, 2);
});

test('the graph stays connected through every step from collector to recycler', async () => {
  const ctx = await setup();
  const { store, services, actor } = ctx;
  const check = async (step: string) =>
    assert.deepEqual(await graphProblems(store), [], `after ${step}`);

  const first = await buyAsMiddleman(ctx);
  await check('an aggregator purchase');
  const mixed = await buyAsMiddleman(ctx, { ...paperLot, category: 'mixed', name: 'Mixed' });
  const sorted = await services.inventory.process(await actor('middle'), mixed.id, [
    { name: 'Paper', category: 'paper', condition: 'intact', weight: 6, quantity: 1 },
    { name: 'Plastic', category: 'plastic', condition: 'intact', weight: 4, quantity: 1 },
  ]);
  await check('sorting mixed scrap');
  const batch = await services.inventory.aggregate(
    await actor('middle'),
    [first.id, sorted.outputListingIds[0]!],
    'paper',
    400,
  );
  await services.inventory.listToRecycler(await actor('middle'), batch.id);
  await check('listing a batch');
  const low = await services.deals.offer(await actor('buyer'), 'middlemanInventory', batch.id, 300);
  await check('a low offer');
  await services.deals.decline(await actor('middle'), low.id);
  await check('a declined offer');
  const sale = await services.deals.offer(
    await actor('buyer'),
    'middlemanInventory',
    batch.id,
    400,
  );
  await services.deals.post(await actor('buyer'), sale.id, 'On my way');
  await services.deals.complete(await actor('middle'), sale.id);
  await check('one confirmation');
  await services.deals.complete(await actor('buyer'), sale.id);
  await check('a completed batch sale');

  const ewaste = await services.listings.createEwaste(
    await actor('seller'),
    { category: 'other', weight: 2, volume: 0, quantity: 1, geo: null },
    { buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), mimetype: 'image/png' },
  );
  await check('an e-waste lot waiting for QC');
  await services.listings.cancel(await actor('admin'), ewaste.listingId);
  await check('an admin removing it');
});

test('a lot left unfinished by a crash is recovered and offered', async () => {
  const { store, services, actor } = await setup();
  const lot = (await services.listings.createKnown(await actor('seller'), paperLot))!;
  await store.run(async (tx) => tx.set('listings', lot.id, { ...lot, status: 'priced' }));
  assert.equal((await graphProblems(store)).length, 1);
  assert.equal(await services.priority.recover(), 1);
  assert.deepEqual(await graphProblems(store), []);
});

test('an idle worker slows down and a busy one speeds up', () => {
  assert.deepEqual(
    [2000, 4000, 8000, 15000].map((previous) => nextPollMs(0, previous, 2000)),
    [4000, 8000, 15000, 15000],
  );
  assert.equal(nextPollMs(3, 15000, 2000), 2000);
  assert.equal(nextPollMs(0, 60000, 60000), 60000);
});

test('the test database refuses what Firestore refuses', async () => {
  const store = new MemoryStore();
  const save = (data: object) => store.run(async (tx) => tx.set('jobs', 'x', data as never));
  await assert.rejects(save({ id: 'x', payload: { text: undefined } }), /undefined/);
  await assert.rejects(save({ id: 'x', rows: [[1]] }), /nested arrays/);
  assert.equal(await store.get('jobs', 'x'), null);
});
