import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError, ensure, type Actor, type Role } from '../domain/index.js';
import { MAX_IMAGE_BYTES } from '../integrations/index.js';
import type { Services } from '../services/index.js';
import type { Identity } from '../services/users.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      identity: Identity;
      actor: Actor;
      requestId: string;
    }
  }
}

export type VerifyToken = (token: string) => Promise<Identity>;

export const requestId: RequestHandler = (req, _res, next) => {
  req.requestId = randomUUID();
  next();
};

/** One JSON line per request: never tokens, bodies or secrets. */
export const requestLog: RequestHandler = (req, res, next) => {
  const startedAt = performance.now();
  res.on('finish', () =>
    console.info(
      JSON.stringify({
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      }),
    ),
  );
  next();
};

const limitMessage = (message: string) => (req: Request) => ({
  error: { code: 'RATE_LIMITED', message, requestId: req.requestId },
});

/**
 * Flood guard, applied before the token is checked. Behind Vercel and Render
 * every visitor can arrive from the same proxy address, so this is shared by
 * all of them and is deliberately high; `userLimit` is the everyday limit.
 */
export const apiLimit = rateLimit({
  windowMs: 60000,
  limit: 1500,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limitMessage('Too many requests'),
});

/** Per account, so one busy person cannot lock everyone else out. */
export const userLimit = rateLimit({
  windowMs: 60000,
  limit: 300,
  keyGenerator: (req) => req.identity.uid,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limitMessage('Too many requests'),
});

/** AI calls are costly, so they are limited per account rather than per IP. */
export const aiLimit = rateLimit({
  windowMs: 60000,
  limit: 8,
  keyGenerator: (req) => req.actor.uid,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: limitMessage('Too many AI requests'),
});

export const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 15, fieldSize: 8192 },
}).single('photo');

/** Verifies the Firebase ID token in `Authorization: Bearer …`. */
export function authenticate(verifyToken: VerifyToken): RequestHandler {
  return async (req, _res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    ensure(token, 401, 'UNAUTHENTICATED', 'Firebase bearer token required');
    try {
      req.identity = await verifyToken(token);
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token');
    }
    next();
  };
}

/** Loads the Firestore profile; the role on it is authoritative for every request. */
export function loadProfile(services: Services): RequestHandler {
  return async (req, _res, next) => {
    const user = await services.store.get('users', req.identity.uid);
    ensure(user, 403, 'PROFILE_REQUIRED', 'Create your profile first');
    ensure(user.verificationStatus !== 'rejected', 403, 'ACCOUNT_REJECTED', 'Account is disabled');
    req.actor = { uid: req.identity.uid, user };
    next();
  };
}

export const requireRole =
  (...allowed: Role[]): RequestHandler =>
  (req, _res, next) => {
    ensure(
      allowed.includes(req.actor.user.role),
      403,
      'FORBIDDEN',
      'Your role cannot perform this action',
    );
    next();
  };

export const requireVerified: RequestHandler = (req, _res, next) => {
  ensure(
    req.actor.user.verificationStatus === 'verified',
    403,
    'VERIFICATION_REQUIRED',
    'An admin must verify your account',
  );
  next();
};

export const notFoundRoute: RequestHandler = (_req, _res, next) =>
  next(new AppError(404, 'NOT_FOUND', 'Route not found'));

/** Errors become `{ error: { code, message, requestId } }` with a fitting status. */
export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'An unexpected error occurred';
  if (error instanceof AppError) ({ status, code, message } = error);
  else if (error instanceof ZodError) {
    status = 400;
    code = 'INVALID_INPUT';
    message = error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  } else if (error instanceof multer.MulterError) {
    status = 400;
    code = 'INVALID_UPLOAD';
    message = 'Upload must be one image no larger than 8 MB';
  } else if (
    error instanceof SyntaxError ||
    (typeof error === 'object' && error !== null && 'status' in error && error.status === 400)
  ) {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Malformed request body';
  }
  if (status === 500) console.error(JSON.stringify({ requestId: req.requestId, code }));
  res.status(status).json({ error: { code, message, requestId: req.requestId } });
}
