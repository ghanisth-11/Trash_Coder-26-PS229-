import { Router } from 'express';
import { ensure } from '../../domain/index.js';
import type { Services } from '../../services/index.js';
import * as v from '../../validation.js';
import { formBody, paginate, param, uploadedImage } from '../helpers.js';
import { aiLimit, photoUpload, requireRole } from '../middleware.js';

export function listingRoutes(services: Services) {
  const router = Router();
  const { listings, qc } = services;

  router.post('/listings/known', requireRole('kabadiwala'), photoUpload, async (req, res) => {
    const input = v.known.parse(formBody(req));
    res.status(201).json(await listings.createKnown(req.actor, input, uploadedImage(req)));
  });

  router.post(
    '/listings/ewaste',
    requireRole('kabadiwala'),
    aiLimit,
    photoUpload,
    async (req, res) => {
      const photo = uploadedImage(req);
      ensure(photo, 400, 'PHOTO_REQUIRED', 'Photo is required');
      res
        .status(201)
        .json(await listings.createEwaste(req.actor, v.ewaste.parse(formBody(req)), photo));
    },
  );

  /** Identify a photo without creating a listing or storing the image. */
  router.post(
    '/detection/material',
    requireRole('kabadiwala'),
    aiLimit,
    photoUpload,
    async (req, res) => {
      const photo = uploadedImage(req);
      ensure(photo, 400, 'PHOTO_REQUIRED', 'Photo is required');
      res.json(await listings.scan(photo));
    },
  );

  router.get('/listings/mine', async (req, res) => {
    res.json(paginate(await listings.mine(req.actor), req.query));
  });

  router.get('/listings/:id', async (req, res) => {
    res.json(await listings.view(req.actor, param(req)));
  });

  router.patch('/listings/:id/manual', requireRole('kabadiwala'), async (req, res) => {
    res.json(await listings.priceDraft(req.actor, param(req), v.manualPrice.parse(req.body)));
  });

  /** Sets a final total: through the open QC ticket, or as an admin override. */
  router.patch('/listings/:id/price', requireRole('operator', 'admin'), async (req, res) => {
    const listingId = param(req);
    const input = v.qc.parse(req.body);
    const ticket = await qc.openTicketFor(listingId);
    if (ticket) {
      res.json(await qc.complete(req.actor, ticket.id, input));
      return;
    }
    ensure(
      req.actor.user.role === 'admin',
      409,
      'QC_REQUIRED',
      'Submit the pending QC ticket to set the final price',
    );
    res.json(await listings.adminReprice(listingId, input));
  });

  router.delete('/listings/:id', requireRole('kabadiwala', 'admin'), async (req, res) => {
    res.json(await listings.cancel(req.actor, param(req)));
  });

  return router;
}
