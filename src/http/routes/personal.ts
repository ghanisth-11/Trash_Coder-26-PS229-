import { Router } from 'express';
import { z } from 'zod';
import type { Services } from '../../services/index.js';
import * as v from '../../validation.js';
import { paginate, param } from '../helpers.js';
import { aiLimit, requireRole } from '../middleware.js';

/** Each person's own ledger, notifications and pickups, plus reference prices. */
export function personalRoutes(services: Services) {
  const router = Router();
  const { store, pickups, listings, prices } = services;

  router.get('/ledger', async (req, res) => {
    res.json(
      paginate(await store.query('ledgerEntries', [['userId', '==', req.actor.uid]]), req.query),
    );
  });
  router.get('/notifications', async (req, res) => {
    res.json(
      paginate(await store.query('notifications', [['userId', '==', req.actor.uid]]), req.query),
    );
  });
  router.get('/pickups', requireRole('kabadiwala', 'admin'), async (req, res) => {
    res.json(paginate(await pickups.list(req.actor), req.query));
  });
  router.patch('/pickups/:id', requireRole('kabadiwala', 'admin'), async (req, res) => {
    z.object({ status: z.literal('completed') })
      .strict()
      .parse(req.body);
    res.json(await pickups.complete(req.actor, param(req)));
  });
  /** Known reference prices. Never triggers an AI estimate. */
  router.get('/prices', async (_req, res) => {
    res.json({ items: await prices.list() });
  });
  /** One category's reference price, estimated by AI on first use. */
  router.get('/price/:category', aiLimit, async (req, res) => {
    res.json(await listings.reference(v.category.parse(req.params.category)));
  });
  return router;
}
