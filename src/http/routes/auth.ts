import { Router, type RequestHandler } from 'express';
import type { Services } from '../../services/index.js';
import * as v from '../../validation.js';
import { requireRole } from '../middleware.js';

/** Routes for a signed-in person who may not have a profile yet. */
export function onboardingRoutes(services: Services, authenticate: RequestHandler[]) {
  const router = Router();
  router.post('/auth/verify-token', ...authenticate, async (req, res) => {
    res.json({ uid: req.identity.uid, profile: await services.users.touch(req.identity.uid) });
  });
  router.post('/auth/profile', ...authenticate, async (req, res) => {
    res.status(201).json(await services.users.create(req.identity, v.profile.parse(req.body)));
  });
  return router;
}

/** Profile routes that need an existing profile. */
export function profileRoutes(services: Services) {
  const router = Router();
  router.get('/auth/me', (req, res) => {
    res.json(req.actor.user);
  });
  router.patch('/auth/profile', async (req, res) => {
    res.json(await services.users.update(req.actor, v.profileUpdate.parse(req.body)));
  });
  router.post('/auth/set-role', requireRole('admin'), async (req, res) => {
    const input = v.roleChange.extend({ uid: v.id }).strict().parse(req.body);
    res.json(await services.users.changeRole(input.uid, input.role));
  });
  return router;
}
