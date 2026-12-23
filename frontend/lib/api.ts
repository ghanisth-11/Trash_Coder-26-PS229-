import { getFirebaseAuth } from './firebase';
import type {
  AdminStats,
  Batch,
  ChatMessage,
  Deal,
  LedgerEntry,
  Listing,
  Notification,
  Page,
  Pickup,
  PriceReference,
  PriceUnit,
  Profile,
  Role,
  ScanResult,
  SelfServiceRole,
  ShopItem,
  Subscription,
  Ticket,
  Geo,
  Condition,
} from './types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
/**
 * On Vercel the API is proxied on the same origin (see vercel.json), which
 * avoids CORS. Elsewhere the configured URL, or the local API, is used.
 */
function baseUrl() {
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')) return '';
  return configured || 'http://localhost:3000';
}

/** The hosted API sleeps when idle. Calling it as the app opens has it awake by sign-in. */
export const wakeApi = () => void fetch(`${baseUrl()}/api/categories`).catch(() => undefined);

type Query = Record<string, string | number | undefined | null>;
function withQuery(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

async function request<T>(path: string, init: RequestInit & { query?: Query } = {}): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new ApiError('Please sign in again.', 'UNAUTHENTICATED', 401);
  const token = await user.getIdToken();
  const { query, ...rest } = init;
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${withQuery(path, query)}`, {
      ...rest,
      headers: {
        ...(rest.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        Authorization: `Bearer ${token}`,
        ...rest.headers,
      },
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 'NETWORK');
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string; requestId?: string };
    } | null;
    throw new ApiError(
      body?.error?.message ?? 'Something went wrong. Please try again.',
      body?.error?.code ?? 'REQUEST_FAILED',
      response.status,
      body?.error?.requestId,
    );
  }
  return response.json() as Promise<T>;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
const ALL = { limit: 100 };

export interface ShopFilters {
  category?: string;
  minPrice?: string;
  maxPrice?: string;
}

export interface ProcessedMaterialInput {
  name: string;
  category: string;
  condition: Condition;
  weight: number;
  quantity: number;
}

export const api = {
  // Account
  verifyToken: () => request<{ uid: string; profile: Profile | null }>('/api/auth/verify-token', json('POST')),
  createProfile: (body: {
    role: SelfServiceRole;
    name: string;
    locality?: string;
    address?: string;
    geo?: Geo | null;
    available?: boolean;
  }) => request<Profile>('/api/auth/profile', json('POST', body)),
  updateProfile: (body: Partial<Pick<Profile, 'name' | 'address' | 'locality' | 'geo' | 'available'>>) =>
    request<Profile>('/api/auth/profile', json('PATCH', body)),

  // Collector listings
  createKnownListing: (body: FormData) => request<Listing>('/api/listings/known', { method: 'POST', body }),
  createEwasteListing: (body: FormData) =>
    request<{ listingId: string; ticketId: string | null; manualReviewRequired: boolean; listing: Listing }>(
      '/api/listings/ewaste',
      { method: 'POST', body },
    ),
  scanMaterial: (photo: File) => {
    const body = new FormData();
    body.set('photo', photo);
    return request<ScanResult>('/api/detection/material', { method: 'POST', body });
  },
  myListings: () => request<Page<Listing>>('/api/listings/mine', { query: ALL }),
  priceDraft: (id: string, body: { buyPrice: number; sellPrice: number; priceUnit: PriceUnit }) =>
    request<Listing>(`/api/listings/${id}/manual`, json('PATCH', body)),
  withdrawListing: (id: string) => request<{ id: string }>(`/api/listings/${id}`, json('DELETE')),

  // Shops
  collectorShop: (role: 'middleman' | 'recycler', filters: ShopFilters = {}) =>
    request<Page<ShopItem>>(`/api/${role}/collector-shop`, { query: { ...ALL, ...filters } }),
  middlemanShop: (filters: ShopFilters = {}) =>
    request<Page<ShopItem>>('/api/recycler/middleman-shop', { query: { ...ALL, ...filters } }),
  buyCollectorLot: (listingId: string, agreedPrice: number) =>
    request<Deal>('/api/middleman/buy', json('POST', { listingId, agreedPrice })),
  offerOnListing: (id: string, agreedPrice: number) =>
    request<Deal>(`/api/recycler/offer/listings/${id}`, json('POST', { agreedPrice })),
  offerOnBatch: (id: string, agreedPrice: number) =>
    request<Deal>(`/api/recycler/offer/inventory/${id}`, json('POST', { agreedPrice })),

  // Middleman inventory
  inventory: () =>
    request<{ batches: Page<Batch>; unaggregated: Page<Listing> }>('/api/middleman/inventory', { query: ALL }),
  processLot: (listingId: string, materials: ProcessedMaterialInput[]) =>
    request<{ outputListingIds: string[] }>('/api/middleman/process', json('POST', { listingId, materials })),
  createBatch: (listingIds: string[], aggregatedCategory: string, askingPrice: number) =>
    request<Batch>('/api/middleman/aggregate', json('POST', { listingIds, aggregatedCategory, askingPrice })),
  listBatch: (inventoryId: string, askingPrice?: number) =>
    request<Batch>('/api/middleman/list-to-recycler', json('POST', { inventoryId, askingPrice })),

  // Recycler priority
  subscriptions: () => request<Page<Subscription>>('/api/recycler/priority', { query: ALL }),
  subscribe: (body: { category: string; premiumTier: number; active: boolean; expiresAt: string }) =>
    request<Subscription>('/api/recycler/priority', json('POST', body)),

  // Deals
  deals: () => request<Page<Deal>>('/api/deals', { query: ALL }),
  deal: (id: string) => request<Deal>(`/api/deals/${id}`),
  acceptDeal: (id: string) => request<Deal>(`/api/deals/${id}/accept`, json('POST', {})),
  declineDeal: (id: string) => request<Deal>(`/api/deals/${id}/decline`, json('POST', {})),
  confirmHandover: (id: string) => request<Deal>(`/api/deals/${id}/complete`, json('POST', {})),
  chat: (id: string) => request<Page<ChatMessage>>(`/api/deals/${id}/chat`, { query: ALL }),
  sendChat: (id: string, text: string) => request<ChatMessage>(`/api/deals/${id}/chat`, json('POST', { text })),

  // Personal
  ledger: () => request<Page<LedgerEntry>>('/api/ledger', { query: ALL }),
  notifications: () => request<Page<Notification>>('/api/notifications', { query: ALL }),
  pickups: () => request<Page<Pickup>>('/api/pickups', { query: ALL }),
  completePickup: (id: string) => request<Pickup>(`/api/pickups/${id}`, json('PATCH', { status: 'completed' })),
  prices: () => request<{ items: PriceReference[] }>('/api/prices'),

  // Quality control
  tickets: () => request<Page<Ticket>>('/api/operator/tickets', { query: ALL }),
  claimTicket: (id: string) => request<Ticket>(`/api/operator/tickets/${id}/claim`, json('POST', {})),
  completeTicket: (
    id: string,
    body: { name?: string; category: string; condition: Condition; finalPrice: number; qcNotes: string; useCase: string },
  ) => request<Listing>(`/api/operator/tickets/${id}`, json('PATCH', body)),

  // Administration
  adminStats: () => request<AdminStats>('/api/admin/stats'),
  adminUsers: (role?: Role) => request<Page<Profile>>('/api/admin/users', { query: { ...ALL, role } }),
  verifyUser: (uid: string, verificationStatus: 'verified' | 'rejected') =>
    request<Profile>(`/api/admin/users/${uid}/verify`, json('PATCH', { verificationStatus })),
  changeRole: (uid: string, role: Role) =>
    request<{ uid: string; role: Role }>(`/api/admin/users/${uid}/role`, json('PATCH', { role })),
  setReferencePrice: (
    category: string,
    body: { buyPrice: number; sellPrice: number; priceUnit: PriceUnit; priceNote: string },
  ) => request<PriceReference>(`/api/admin/price/${encodeURIComponent(category)}`, json('PATCH', body)),
  assignPickup: (id: string, kabadiwalaId: string) =>
    request<Pickup>(`/api/admin/pickups/${id}/assign`, json('PATCH', { kabadiwalaId })),
};

export const errorMessage = (error: unknown, fallback = 'Something went wrong. Please try again.') =>
  error instanceof Error && error.message ? error.message : fallback;
