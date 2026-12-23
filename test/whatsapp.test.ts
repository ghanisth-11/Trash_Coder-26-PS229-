import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import type { Integrations } from '../src/integrations/index.js';
import { createServices } from '../src/services/index.js';
import { fakeIntegrations, setup } from './helpers.js';

const message = (id: string, extra: Record<string, unknown> = {}) => ({
  webhookId: `hook-${id}`,
  sessionId: 'sales',
  event: 'message.received',
  timestamp: Date.now(),
  payload: { message: { id, from: '919876543210@c.us', body: 'hi', ...extra } },
});

test('webhooks need the shared secret and redeliveries are deduplicated', async () => {
  const { app, store } = await setup();
  await request(app).post('/api/whatsapp/openwa/webhook').send(message('A')).expect(403);
  for (let i = 0; i < 2; i++)
    await request(app)
      .post('/api/whatsapp/openwa/webhook')
      .set('x-webhook-secret', 'valid')
      .send(message('A'))
      .expect(204);
  assert.equal((await store.query('jobs')).length, 1);
});

test('own, group and non-message events are acknowledged and ignored', async () => {
  const { app, store } = await setup();
  for (const body of [
    message('B', { fromMe: true }),
    message('C', { isGroupMsg: true }),
    { ...message('D'), event: 'message.ack' },
  ])
    await request(app)
      .post('/api/whatsapp/openwa/webhook')
      .set('x-webhook-secret', 'valid')
      .send(body)
      .expect(204);
  assert.equal((await store.query('jobs')).length, 0);
});

test('shared locations keep coordinates and their label', async () => {
  const { app, store } = await setup();
  await request(app)
    .post('/api/whatsapp/openwa/webhook')
    .set('x-webhook-secret', 'valid')
    .send(
      message('LOC', {
        body: undefined,
        type: 'location',
        lat: 28.6139,
        lng: 77.209,
        loc: 'New Delhi',
      }),
    )
    .expect(204);
  const [job] = await store.query('jobs');
  assert.deepEqual(job!.payload, {
    From: 'whatsapp:+919876543210',
    Body: '',
    Latitude: '28.6139',
    Longitude: '77.209',
    Address: 'New Delhi',
    Label: 'New Delhi',
  });
});

test('a conversation survives separate workers and assigns the nearest collector', async () => {
  const { store } = await setup();
  await store.run(async (tx) => {
    const user = await tx.get('users', 'seller2');
    tx.set('users', 'seller2', { ...user!, geo: { lat: 12, lng: 80 } });
  });
  const inputs: Array<Record<string, string>> = [
    { Body: 'hi' },
    { Body: 'Old laptop' },
    { Body: 'Delhi', Latitude: '28.61', Longitude: '77.21' },
    { Body: 'Tomorrow at 10' },
  ];
  for (let i = 0; i < inputs.length; i++) {
    const { queue } = createServices(store, fakeIntegrations);
    await queue.enqueueInbound(`msg${i}`, { From: 'whatsapp:+919876543210', ...inputs[i] });
    await queue.tick();
  }
  const pickups = await store.query('whatsappRequests');
  assert.equal(pickups.length, 1);
  assert.equal(pickups[0]!.assignedKabadiwalaId, 'seller');
  assert.equal(pickups[0]!.wasteDescription, 'Old laptop');
  assert.equal((await store.query('whatsappSessions')).length, 0);
  const replies = (await store.query('jobs', [['kind', '==', 'whatsapp']])).map(
    (j) => j.payload.text,
  );
  assert.equal(replies.length, 4);
  assert.match(replies.at(-1)!, /seller has been assigned/);
});

test('a text-only address with no matching locality waits for an admin', async () => {
  const { store, app, services } = await setup();
  for (const [i, Body] of ['hi', 'Fridge', 'Somewhere far', 'Monday'].entries()) {
    // Real OpenWA IDs, as the webhook builds them: session, then message ID.
    await services.queue.enqueueInbound(`sales:false_911111111111@c.us_3EB0${i}`, {
      From: 'whatsapp:+911111111111',
      Body,
    });
    await services.queue.tick();
  }
  const [pickup] = await store.query('whatsappRequests');
  assert.match(pickup!.id, /^[A-Za-z0-9_-]+$/);
  assert.equal(pickup!.status, 'pending');
  await request(app)
    .patch(`/api/pickups/${pickup!.id}`)
    .set('Authorization', 'Bearer admin')
    .send({ status: 'completed' })
    .expect(409);
  await request(app)
    .patch(`/api/admin/pickups/${pickup!.id}/assign`)
    .set('Authorization', 'Bearer admin')
    .send({ kabadiwalaId: 'seller2' })
    .expect(200);
  const mine = await request(app)
    .get('/api/pickups')
    .set('Authorization', 'Bearer seller2')
    .expect(200);
  assert.equal(mine.body.items.length, 1);
  await request(app)
    .patch(`/api/pickups/${pickup!.id}`)
    .set('Authorization', 'Bearer seller2')
    .send({ status: 'completed' })
    .expect(200);
});

test('failed sends back off and give up after five attempts', async () => {
  let attempts = 0;
  const failing: Integrations = {
    ...fakeIntegrations,
    send: async () => {
      attempts++;
      throw new Error('down');
    },
  };
  const { store } = await setup(failing);
  const services = createServices(store, failing);
  await store.run(async (tx) => services.ctx.queueWhatsapp(tx, '+919876543210', 'hello', 'job-1'));
  for (let i = 0; i < 5; i++) {
    await store.run(async (tx) => {
      const job = await tx.get('jobs', 'job-1');
      tx.set('jobs', 'job-1', { ...job!, availableAt: new Date(0).toISOString() });
    });
    await services.queue.tick();
  }
  assert.equal(attempts, 5);
  assert.equal((await store.get('jobs', 'job-1'))!.status, 'failed');
});
