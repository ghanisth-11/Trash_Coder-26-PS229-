import { Router, type RequestHandler } from 'express';
import { ensure } from '../../domain/index.js';
import type { Services } from '../../services/index.js';
import * as v from '../../validation.js';
import { paginate, param } from '../helpers.js';
import { requireRole, requireVerified } from '../middleware.js';

/** Middleman routes: buy from collectors, process, batch and sell to recyclers. */
export function middlemanRoutes(services: Services) {
  const router = Router();
  const { listings, deals, inventory } = services;
  const middleman = requireRole('middleman');

  router.get('/middleman/collector-shop', middleman, async (req, res) => {
    const query = v.shopQuery.parse(req.query);
    res.json(paginate(await listings.shop(req.actor, query), query));
  });
  router.post('/middleman/buy', middleman, requireVerified, async (req, res) => {
    const body = v.buy.parse(req.body);
    res
      .status(201)
      .json(await deals.offer(req.actor, 'listings', body.listingId, body.agreedPrice));
  });
  router.post('/middleman/process', middleman, requireVerified, async (req, res) => {
    const body = v.processListing.parse(req.body);
    res.status(201).json(await inventory.process(req.actor, body.listingId, body.materials));
  });
  router.post('/middleman/aggregate', middleman, requireVerified, async (req, res) => {
    const b = v.aggregate.parse(req.body);
    res
      .status(201)
      .json(
        await inventory.aggregate(req.actor, b.listingIds, b.aggregatedCategory, b.askingPrice),
      );
  });
  router.post('/middleman/list-to-recycler', middleman, requireVerified, async (req, res) => {
    const b = v.listInventory.parse(req.body);
    res.json(await inventory.listToRecycler(req.actor, b.inventoryId, b.askingPrice));
  });
  router.get('/middleman/inventory', middleman, async (req, res) => {
    const { batches, unaggregated } = await inventory.holdings(req.actor);
    res.json({
      batches: paginate(batches, req.query),
      unaggregated: paginate(unaggregated, req.query),
    });
  });
  return router;
}

/** Recycler routes: both shops, priority subscriptions and offers. */
export function recyclerRoutes(services: Services) {
  const router = Router();
  const { listings, deals, inventory, priority, store } = services;
  const recycler = requireRole('recycler');
  const offerFor =
    (target: 'listings' | 'middlemanInventory'): RequestHandler =>
    async (req, res) => {
      const { agreedPrice } = v.offer.parse(req.body);
      res.status(201).json(await deals.offer(req.actor, target, param(req), agreedPrice));
    };

  router.get('/recycler/collector-shop', recycler, async (req, res) => {
    const query = v.shopQuery.parse(req.query);
    res.json(paginate(await listings.shop(req.actor, query), query));
  });
  router.get('/recycler/middleman-shop', recycler, async (req, res) => {
    const query = v.shopQuery.parse(req.query);
    res.json(paginate(await inventory.shop(query), query));
  });
  router.post('/recycler/priority', recycler, requireVerified, async (req, res) => {
    res.json(await priority.subscribe(req.actor, v.priority.parse(req.body)));
  });
  router.get('/recycler/priority', recycler, async (req, res) => {
    res.json(paginate(await priority.mine(req.actor), req.query));
  });
  router.post('/recycler/offer/listings/:id', recycler, requireVerified, offerFor('listings'));
  router.post(
    '/recycler/offer/inventory/:id',
    recycler,
    requireVerified,
    offerFor('middlemanInventory'),
  );
  /** Short form: resolves a unique listing or batch ID and rejects collisions. */
  router.post('/recycler/offer/:id', recycler, requireVerified, async (req, res) => {
    const id = param(req);
    const [listing, batch] = await Promise.all([
      store.get('listings', id),
      store.get('middlemanInventory', id),
    ]);
    ensure(
      !(listing && batch),
      409,
      'AMBIGUOUS_ID',
      'Use the explicit listings or inventory route',
    );
    const { agreedPrice } = v.offer.parse(req.body);
    res
      .status(201)
      .json(
        await deals.offer(req.actor, listing ? 'listings' : 'middlemanInventory', id, agreedPrice),
      );
  });
  return router;
}

/** Deal routes for both parties, plus read access for staff. */
export function dealRoutes(services: Services) {
  const router = Router();
  const { deals } = services;
  const noBody = (body: unknown) => v.empty.parse(body ?? {});

  router.get('/deals', async (req, res) => {
    const page = paginate(await deals.mine(req.actor), req.query);
    res.json({ ...page, items: await deals.describe(req.actor, page.items) });
  });
  router.get('/deals/:id', async (req, res) => {
    const [deal] = await deals.describe(req.actor, [await deals.read(req.actor, param(req))]);
    res.json(deal);
  });
  router.post('/deals/:id/accept', async (req, res) => {
    noBody(req.body);
    res.json(await deals.accept(req.actor, param(req)));
  });
  router.post('/deals/:id/decline', async (req, res) => {
    noBody(req.body);
    res.json(await deals.decline(req.actor, param(req)));
  });
  router.post('/deals/:id/complete', async (req, res) => {
    noBody(req.body);
    res.json(await deals.complete(req.actor, param(req)));
  });
  router.get('/deals/:id/chat', async (req, res) => {
    const { deal, thread, messages } = await deals.messages(req.actor, param(req));
    res.json({ thread, ...paginate(messages, req.query), dealId: deal.id });
  });
  router.post('/deals/:id/chat', async (req, res) => {
    const { text } = v.chatMessage.parse(req.body);
    res.status(201).json(await deals.post(req.actor, param(req), text));
  });
  return router;
}
