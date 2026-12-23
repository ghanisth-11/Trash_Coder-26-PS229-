import { Router } from 'express';
import { z } from 'zod';
import { roles, type Ticket } from '../../domain/index.js';
import type { Services } from '../../services/index.js';
import * as v from '../../validation.js';
import { paginate, param } from '../helpers.js';
import { requireRole } from '../middleware.js';

/** Adds what an inspector needs to see about each ticket's listing. */
async function withListings(services: Services, tickets: Ticket[]) {
  const listings = await Promise.all(
    tickets.map((t) => services.store.get('listings', t.listingId)),
  );
  return tickets.map((ticket, index) => {
    const l = listings[index];
    return {
      ...ticket,
      listing: l
        ? {
            id: l.id,
            name: l.name,
            category: l.category,
            subType: l.subType,
            condition: l.condition,
            weight: l.weight,
            quantity: l.quantity,
            photoUrl: l.photoUrl,
            aiDescription: l.aiDescription,
            aiFailed: l.aiFailed,
            keyComponents: l.keyComponents,
            buyPrice: l.buyPrice,
            sellPrice: l.sellPrice,
            priceUnit: l.priceUnit,
            priceNote: l.priceNote,
            status: l.status,
          }
        : null,
    };
  });
}

/** Operator quality-control routes. Admins may act as operators. */
export function operatorRoutes(services: Services) {
  const router = Router();
  const staff = requireRole('operator', 'admin');
  router.get('/operator/tickets', staff, async (req, res) => {
    const page = paginate(await services.qc.queue(req.actor), req.query);
    res.json({ ...page, items: await withListings(services, page.items) });
  });
  router.post('/operator/tickets/:id/claim', staff, async (req, res) => {
    res.json(await services.qc.claim(req.actor, param(req)));
  });
  router.patch('/operator/tickets/:id', staff, async (req, res) => {
    res.json(await services.qc.complete(req.actor, param(req), v.qc.parse(req.body)));
  });
  return router;
}

/** Administration. Every route here requires the admin role. */
export function adminRoutes(services: Services) {
  const router = Router();
  router.use('/admin', requireRole('admin'));
  router.get('/admin/users', async (req, res) => {
    const query = v.page
      .extend({ role: z.enum(roles).optional() })
      .strict()
      .parse(req.query);
    res.json(paginate(await services.users.list(query.role), query));
  });
  router.patch('/admin/users/:uid/verify', async (req, res) => {
    const { verificationStatus } = v.verification.parse(req.body);
    res.json(await services.users.verify(param(req, 'uid'), verificationStatus));
  });
  router.patch('/admin/users/:uid/role', async (req, res) => {
    res.json(await services.users.changeRole(param(req, 'uid'), v.roleChange.parse(req.body).role));
  });
  router.get('/admin/listings', async (req, res) => {
    res.json(paginate(await services.store.query('listings'), req.query));
  });
  router.get('/admin/tickets', async (req, res) => {
    const page = paginate(await services.store.query('tickets'), req.query);
    res.json({ ...page, items: await withListings(services, page.items) });
  });
  router.get('/admin/deals', async (req, res) => {
    res.json(paginate(await services.store.query('deals'), req.query));
  });
  router.get('/admin/stats', async (_req, res) => {
    res.json(await services.users.stats());
  });
  router.patch('/admin/price/:category', async (req, res) => {
    const category = v.category.parse(req.params.category);
    res.json(await services.prices.setManual(category, v.referencePrice.parse(req.body)));
  });
  router.delete('/admin/listings/:id', async (req, res) => {
    res.json(await services.listings.cancel(req.actor, param(req)));
  });
  router.patch('/admin/pickups/:id/assign', async (req, res) => {
    const { kabadiwalaId } = z.object({ kabadiwalaId: v.id }).strict().parse(req.body);
    res.json(await services.pickups.assign(param(req), kabadiwalaId));
  });
  return router;
}
