import { createHash, randomUUID } from 'node:crypto';
import {
  distanceKm,
  type Geo,
  type Job,
  type Pickup,
  type Session,
  type User,
} from '../domain/index.js';
import type { Unit } from '../store/store.js';
import type { Context } from './context.js';

const MAX_SEND_ATTEMPTS = 5;
const LEASE_MS = 60000;
const MAX_BACKOFF_MS = 300000;
const BATCH_SIZE = 30;
const MAX_IDLE_POLL_MS = 15000;

/**
 * Pickup IDs appear in API paths, which only accept [A-Za-z0-9_-]. OpenWA
 * message IDs contain ':', '@' and '.', so the ID is a hash of the inbound
 * message: still unique and stable if the same message is processed again.
 */
export const pickupId = (messageId: string) =>
  `pickup_${createHash('sha256').update(messageId).digest('hex').slice(0, 32)}`;

const REPLIES = {
  welcome:
    'Welcome to Kabadiwala Connect! What waste would you like to dispose of? Send restart any time to start again.',
  askDescription: 'Please describe the waste you want collected.',
  askAddress:
    'Please send your full address/locality, or share your WhatsApp location (include the address in its label).',
  askAddressAgain: 'Please send an address or share your location.',
  askTime: 'What day and time would you prefer for pickup?',
  askTimeAgain: 'Please send your preferred pickup day and time.',
  assigned: (name: string, time: string) =>
    `Pickup request received. ${name} has been assigned. Preferred time: ${time}. They will coordinate with you.`,
  unassigned:
    'Pickup request received. Our team will assign a local collector. Share location next time for nearest-collector matching.',
};

function sharedLocation(payload: Record<string, string>): Geo | null {
  if (!payload.Latitude || !payload.Longitude) return null;
  const lat = Number(payload.Latitude);
  const lng = Number(payload.Longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}

/**
 * Nearest available collector by coordinates, or by locality for a text-only
 * address. No geocoder is used and no coordinates are invented.
 */
export function nearestCollector(collectors: User[], session: Session) {
  const available = collectors.filter((u) => u.available && u.verificationStatus !== 'rejected');
  const geo = session.geo;
  if (geo)
    return available
      .filter((u) => u.geo)
      .sort(
        (a, b) => distanceKm(geo, a.geo!) - distanceKm(geo, b.geo!) || a.id.localeCompare(b.id),
      )[0];
  return available
    .filter((u) => u.locality && session.locality.includes(u.locality.toLowerCase()))
    .sort((a, b) => a.id.localeCompare(b.id))[0];
}

/**
 * How long the worker waits before its next check. Every check costs Firestore
 * reads even when nothing is queued, so an idle worker slows down to stay well
 * inside the free daily quota, and speeds up again as soon as there is work.
 */
export const nextPollMs = (processed: number, previousMs: number, baseMs: number) =>
  processed ? baseMs : Math.max(baseMs, Math.min(MAX_IDLE_POLL_MS, previousMs * 2));

/**
 * The durable job queue. Inbound WhatsApp messages are stored before the
 * webhook acknowledges them, then processed in order per phone number. Replies
 * are queued in the same transaction and sent with leases and backoff.
 */
export class JobQueue {
  constructor(private readonly ctx: Context) {}

  /** Idempotent: a redelivered webhook with the same message ID is ignored. */
  async enqueueInbound(messageId: string, payload: Record<string, string>) {
    return this.ctx.store.run(async (tx) => {
      if (await tx.get('jobs', messageId)) return;
      const now = this.ctx.now();
      tx.create('jobs', messageId, {
        id: messageId,
        kind: 'inbound',
        status: 'pending',
        payload,
        attempts: 0,
        availableAt: now,
        leaseUntil: null,
        leaseToken: null,
        createdAt: now,
      });
    });
  }

  /** Advances one person's pickup conversation by one message. */
  private async inbound(jobId: string) {
    return this.ctx.store.run(async (tx) => {
      const job = await tx.get('jobs', jobId);
      if (!job || job.status === 'done') return;
      const phone = job.payload.From!;
      const sessionId = createHash('sha256').update(phone).digest('hex');
      const session = await tx.get('whatsappSessions', sessionId);
      // Inbound jobs go straight from pending to done, so older history is not read.
      const waiting = await tx.query('jobs', [['status', '==', 'pending']]);
      const earlierPending = waiting.some(
        (j) =>
          j.kind === 'inbound' &&
          j.id !== job.id &&
          j.payload.From === phone &&
          (j.createdAt < job.createdAt || (j.createdAt === job.createdAt && j.id < job.id)),
      );
      if (earlierPending) return;
      const collectors =
        session?.conversationState === 'time'
          ? await tx.query('users', [['role', '==', 'kabadiwala']])
          : [];
      const reply = this.converse(tx, job, sessionId, session, collectors);
      this.ctx.queueWhatsapp(tx, phone, reply, `${job.id}_reply`);
      tx.set('jobs', job.id, { ...job, status: 'done' });
    });
  }

  private converse(
    tx: Unit,
    job: Job,
    sessionId: string,
    session: Session | null,
    collectors: User[],
  ): string {
    const now = this.ctx.now();
    const phone = job.payload.From!;
    const text = job.payload.Body?.trim() ?? '';
    if (!session || /^restart$/i.test(text)) {
      tx.set('whatsappSessions', sessionId, {
        id: sessionId,
        phoneNumber: phone,
        conversationState: 'description',
        wasteDescription: '',
        address: '',
        locality: '',
        geo: null,
        updatedAt: now,
      });
      return REPLIES.welcome;
    }
    if (session.conversationState === 'description') {
      if (!text) return REPLIES.askDescription;
      tx.set('whatsappSessions', sessionId, {
        ...session,
        wasteDescription: text,
        conversationState: 'address',
        updatedAt: now,
      });
      return REPLIES.askAddress;
    }
    if (session.conversationState === 'address') {
      const geo = sharedLocation(job.payload);
      const address = job.payload.Address || job.payload.Label || text;
      if (!address && !geo) return REPLIES.askAddressAgain;
      tx.set('whatsappSessions', sessionId, {
        ...session,
        address: address || `Shared location ${geo!.lat}, ${geo!.lng}`,
        locality: address.trim().toLowerCase(),
        geo,
        conversationState: 'time',
        updatedAt: now,
      });
      return REPLIES.askTime;
    }
    if (!text) return REPLIES.askTimeAgain;
    const nearest = nearestCollector(collectors, session);
    const pickup: Pickup = {
      id: pickupId(job.id),
      fromNumber: phone,
      address: session.address,
      locality: session.locality,
      geo: session.geo,
      wasteDescription: session.wasteDescription,
      preferredTime: text,
      status: nearest ? 'assigned' : 'pending',
      assignedKabadiwalaId: nearest?.id ?? null,
      createdAt: now,
    };
    tx.create('whatsappRequests', pickup.id, pickup);
    tx.delete('whatsappSessions', sessionId);
    if (!nearest) return REPLIES.unassigned;
    this.ctx.notify(
      tx,
      nearest.id,
      'pickup_assigned',
      pickup.id,
      'A household pickup has been assigned to you.',
      `${pickup.id}_notice`,
    );
    return REPLIES.assigned(nearest.name, text);
  }

  /** Processes due jobs in arrival order and returns how many there were. */
  async tick() {
    const now = this.ctx.now();
    const [pending, processing] = await Promise.all([
      this.ctx.store.query('jobs', [['status', '==', 'pending']]),
      this.ctx.store.query('jobs', [['status', '==', 'processing']]),
    ]);
    const due = [...pending, ...processing.filter((j) => j.leaseUntil && j.leaseUntil < now)]
      .filter((j) => j.availableAt <= now)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .slice(0, BATCH_SIZE);
    for (const candidate of due) {
      if (candidate.kind === 'inbound') await this.inbound(candidate.id);
      else await this.deliver(candidate.id, now);
    }
    return due.length;
  }

  /** At-least-once delivery with a lease, exponential backoff and a retry cap. */
  private async deliver(jobId: string, now: string) {
    const leaseToken = randomUUID();
    const job = await this.ctx.store.run(async (tx) => {
      const current = await tx.get('jobs', jobId);
      if (
        !current ||
        current.status === 'done' ||
        current.status === 'failed' ||
        (current.status === 'processing' && current.leaseUntil! > now)
      )
        return null;
      const next: Job = {
        ...current,
        status: 'processing',
        leaseToken,
        leaseUntil: new Date(Date.now() + LEASE_MS).toISOString(),
        attempts: current.attempts + 1,
      };
      tx.set('jobs', next.id, next);
      return next;
    });
    if (!job) return;
    let delivered = false;
    try {
      await this.ctx.integrations.send(job.payload.to!, job.payload.text!);
      delivered = true;
    } catch {
      // Retried below. Provider payloads and credentials are never logged.
    }
    await this.ctx.store.run(async (tx) => {
      const current = await tx.get('jobs', job.id);
      if (current?.leaseToken !== leaseToken) return;
      tx.set('jobs', job.id, {
        ...current,
        status: delivered ? 'done' : job.attempts >= MAX_SEND_ATTEMPTS ? 'failed' : 'pending',
        availableAt: new Date(
          Date.now() + Math.min(MAX_BACKOFF_MS, 2 ** job.attempts * 1000),
        ).toISOString(),
        leaseUntil: null,
        leaseToken: null,
      });
    });
  }
}
