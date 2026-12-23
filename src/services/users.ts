import {
  ensure,
  isBuyerRole,
  roles,
  roundMoney,
  type Actor,
  type Role,
  type User,
} from '../domain/index.js';
import type { ProfileInput, ProfileUpdate } from '../validation.js';
import type { Context } from './context.js';
import { isOpenDeal } from './deals.js';

export interface Identity {
  uid: string;
  phone_number?: string;
  email?: string;
}

/** Accounts, roles, verification and platform statistics. */
export class Users {
  constructor(private readonly ctx: Context) {}

  /** Records activity and returns the profile, or null before onboarding. */
  async touch(uid: string) {
    return this.ctx.store.run(async (tx) => {
      const current = await tx.get('users', uid);
      if (!current) return null;
      const updated = { ...current, lastActiveAt: this.ctx.now() };
      tx.set('users', current.id, updated);
      return updated;
    });
  }

  /** Self sign-up. Collectors are verified at once; buyers wait for an admin. */
  async create(identity: Identity, input: ProfileInput) {
    return this.ctx.store.run(async (tx) => {
      const existing = await tx.get('users', identity.uid);
      ensure(!existing, 409, 'PROFILE_EXISTS', 'Profile already exists');
      const now = this.ctx.now();
      const user: User = {
        ...input,
        id: identity.uid,
        phone: identity.phone_number ?? '',
        email: identity.email ?? '',
        verificationStatus: input.role === 'kabadiwala' ? 'verified' : 'pending',
        createdAt: now,
        lastActiveAt: now,
      };
      tx.create('users', user.id, user);
      return user;
    });
  }

  async update(actor: Actor, input: ProfileUpdate) {
    return this.ctx.store.run(async (tx) => {
      const current = await tx.get('users', actor.uid);
      ensure(current, 404, 'NOT_FOUND', 'Profile not found');
      const next = { ...current, ...input, lastActiveAt: this.ctx.now() };
      tx.set('users', current.id, next);
      return next;
    });
  }

  /**
   * Admin role change. Blocked while the person has open deals, or unsold
   * listings or batches that would be orphaned by the change.
   */
  async changeRole(uid: string, role: Role) {
    return this.ctx.store.run(async (tx) => {
      const user = await tx.get('users', uid);
      ensure(user, 404, 'NOT_FOUND', 'User not found');
      const [buying, selling, listings, batches] = await Promise.all([
        tx.query('deals', [['buyerId', '==', uid]]),
        tx.query('deals', [['sellerId', '==', uid]]),
        tx.query('listings', [['kabadiwalaId', '==', uid]]),
        tx.query('middlemanInventory', [['middlemanId', '==', uid]]),
      ]);
      ensure(
        ![...buying, ...selling].some(isOpenDeal),
        409,
        'ACTIVE_DEALS',
        'Finish active deals before changing roles',
      );
      ensure(
        role === user.role ||
          (!listings.some((l) => !['sold', 'cancelled'].includes(l.status)) &&
            !batches.some((b) => b.status !== 'sold')),
        409,
        'ACTIVE_HOLDINGS',
        'Resolve listings and inventory before changing roles',
      );
      tx.set('users', uid, {
        ...user,
        role,
        verificationStatus:
          role === user.role ? user.verificationStatus : isBuyerRole(role) ? 'pending' : 'verified',
      });
      return { uid, role };
    });
  }

  async verify(uid: string, verificationStatus: 'verified' | 'rejected') {
    return this.ctx.store.run(async (tx) => {
      const user = await tx.get('users', uid);
      ensure(user, 404, 'NOT_FOUND', 'User not found');
      ensure(isBuyerRole(user.role), 400, 'INVALID_ROLE', 'Verification applies to buyers');
      const next = { ...user, verificationStatus };
      tx.set('users', user.id, next);
      this.ctx.notify(
        tx,
        user.id,
        'verification',
        user.id,
        verificationStatus === 'verified'
          ? 'Your account is verified. You can now buy and trade.'
          : 'Your account verification was rejected. Contact support for help.',
      );
      return next;
    });
  }

  async list(role?: Role) {
    return this.ctx.store.query('users', role ? [['role', '==', role]] : []);
  }

  async stats() {
    const [listings, deals, users] = await Promise.all([
      this.ctx.store.query('listings'),
      this.ctx.store.query('deals'),
      this.ctx.store.query('users'),
    ]);
    const completed = deals.filter((d) => d.status === 'completed');
    const cutoff = new Date(Date.parse(this.ctx.now()) - 30 * 86400000).toISOString();
    const active = (role: Role) =>
      users.filter(
        (u) => u.role === role && u.verificationStatus !== 'rejected' && u.lastActiveAt >= cutoff,
      ).length;
    return {
      totalListings: listings.length,
      liveListings: listings.filter((l) => l.status === 'listed').length,
      qcPending: listings.filter((l) => l.status === 'qc_pending').length,
      openDeals: deals.filter(isOpenDeal).length,
      completedDeals: completed.length,
      totalUsers: users.length,
      pendingVerifications: users.filter(
        (u) => isBuyerRole(u.role) && u.verificationStatus === 'pending',
      ).length,
      activeKabadiwalas: active('kabadiwala'),
      activeRecyclers: active('recycler'),
      activeUsersByRole: Object.fromEntries(roles.map((r) => [r, active(r)])),
      totalValueTransacted: roundMoney(completed.reduce((s, d) => s + d.agreedPrice, 0)),
      currency: 'INR' as const,
      activeWindowDays: 30,
    };
  }
}
