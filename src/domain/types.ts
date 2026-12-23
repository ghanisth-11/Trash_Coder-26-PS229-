/**
 * Kabadiwala Connect domain model.
 *
 * Material moves from households and collectors (kabadiwalas) through
 * middlemen (aggregators) to recyclers. Every purchase is a deal that both
 * parties confirm, which writes two immutable ledger entries. Each interface
 * below is one Firestore collection, keyed by `Schema`.
 */

export const roles = ['kabadiwala', 'middleman', 'recycler', 'operator', 'admin'] as const;
export type Role = (typeof roles)[number];
/** Roles a person may choose for themselves when they sign up. */
export const selfServiceRoles = ['kabadiwala', 'middleman', 'recycler'] as const;
export type SelfServiceRole = (typeof selfServiceRoles)[number];
/** Buyers must be verified by an admin before they trade. */
export const buyerRoles = ['middleman', 'recycler'] as const;
export type BuyerRole = (typeof buyerRoles)[number];
export const isBuyerRole = (role: Role): role is BuyerRole =>
  (buyerRoles as readonly string[]).includes(role);
export const isStaffRole = (role: Role) => role === 'operator' || role === 'admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type PriceUnit = 'per_kg' | 'per_piece' | 'per_lot';
export type MarketTrend = 'stable' | 'rising' | 'falling';
export type Confidence = 'high' | 'medium' | 'low';
export const conditions = ['intact', 'damaged', 'broken', 'corroded', 'burnt', 'unknown'] as const;
export type Condition = (typeof conditions)[number];

export interface Geo {
  lat: number;
  lng: number;
}

export interface User {
  id: string;
  role: Role;
  name: string;
  phone: string;
  email: string;
  address: string;
  locality: string;
  geo: Geo | null;
  /** Collectors only: whether WhatsApp pickups may be assigned to them. */
  available: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
  lastActiveAt: string;
}

export interface Price {
  category: string;
  /** Unit rate a middleman pays a collector. */
  buyPrice: number;
  /** Unit rate a recycler pays. */
  sellPrice: number;
  priceUnit: PriceUnit;
  currency: 'INR';
  priceNote: string;
  marketTrend: MarketTrend;
  source: 'gemini_estimate' | 'operator_manual';
  lastUpdated: string;
}
export type PriceReference = Price & { id: string };

export interface Detection {
  name: string;
  category: string;
  subType: string;
  condition: Condition;
  isEwaste: boolean;
  needsOperatorQC: boolean;
  keyComponents: string[];
  confidence: Confidence;
}

export interface AiPipeline {
  status: 'not_run' | 'succeeded' | 'failed';
  model: string;
  promptVersion: string;
  attemptedAt: string | null;
  completedAt: string | null;
  failureCode: 'AI_UNAVAILABLE' | 'INVALID_MODEL_RESPONSE' | 'UNKNOWN' | null;
  /** Validated model outputs only. Never provider credentials or raw errors. */
  identification: string | null;
  classification: Detection | null;
  pricing: Price | null;
}

/**
 * draft      → no price yet; the seller can price it manually
 * qc_pending → waiting for an operator to inspect and set a final total
 * priced     → transient; priority matching moves it on
 * listed     → visible in the Collector Shop
 * assigned   → reserved by a deal
 * sold       → deal completed
 * cancelled  → withdrawn
 */
export const listingStatuses = [
  'draft',
  'qc_pending',
  'priced',
  'listed',
  'assigned',
  'sold',
  'cancelled',
] as const;
export type ListingStatus = (typeof listingStatuses)[number];

export interface Listing {
  id: string;
  type: 'known' | 'ewaste';
  status: ListingStatus;
  kabadiwalaId: string;
  /** Set when a middleman's purchase completes. */
  middlemanId: string | null;
  category: string;
  subType: string;
  name: string;
  condition: string;
  weight: number;
  volume: number;
  quantity: number;
  photoUrl: string[];
  isEwaste: boolean;
  needsOperatorQC: boolean;
  aiDescription: string;
  aiConfidence: string;
  aiFailed: boolean;
  aiPipeline: AiPipeline;
  keyComponents: string[];
  currency: 'INR';
  marketTrend: MarketTrend | null;
  buyPrice: number;
  sellPrice: number;
  priceUnit: PriceUnit;
  priceNote: string;
  /** Operator QC total for the whole lot. Overrides unit rates when set. */
  finalPrice: number | null;
  qcPriceLocked: boolean;
  geo: Geo | null;
  inventoryId: string | null;
  dealId: string | null;
  middlemanInspectedAt?: string | null;
  parentListingId?: string | null;
  processedInto?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Ticket {
  id: string;
  listingId: string;
  kabadiwalaId: string;
  operatorId: string | null;
  aiCategory: string;
  aiConfidence: string;
  qcStatus: 'pending' | 'in_progress' | 'complete';
  qcCategory: string | null;
  qcCondition: string | null;
  qcNotes: string;
  finalPrice: number | null;
  useCase: string;
  collectedAt: string | null;
  pricedAt: string | null;
  createdAt: string;
}

export interface Inventory {
  id: string;
  middlemanId: string;
  sourcedFrom: string[];
  aggregatedCategory: string;
  totalWeight: number;
  /** Total asking price for the whole batch. */
  askingPrice: number;
  status: 'holding' | 'listed_to_recycler' | 'assigned' | 'sold';
  dealId: string | null;
  createdAt: string;
}

export interface Subscription {
  id: string;
  recyclerId: string;
  category: string;
  premiumTier: number;
  active: boolean;
  expiresAt: string;
  createdAt: string;
}

/** A short description of what a deal is for, copied when the deal is made. */
export interface DealSummary {
  name: string;
  category: string;
  weight: number;
}

export interface Deal {
  id: string;
  listingId: string | null;
  inventoryId: string | null;
  sellerId: string;
  buyerId: string;
  sellerRole: Role;
  buyerRole: Role;
  assignmentType: 'priority_auto' | 'open_shop' | 'direct_offer';
  /** Total amount for the lot. */
  agreedPrice: number;
  /** Asking total at the time of the offer. */
  askingPrice?: number;
  /**
   * offered   → waiting for the seller (below asking) or the buyer (priority match)
   * locked    → both sides agreed; waiting for handover confirmations
   * completed → both confirmed; ledger written
   * cancelled → declined or withdrawn before it locked; the item is released
   */
  status: 'offered' | 'locked' | 'completed' | 'cancelled';
  sellerApproved: boolean;
  confirmations: string[];
  lockedAt: string | null;
  completedAt: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  createdAt: string;
  summary?: DealSummary;
}

export interface Thread {
  id: string;
  dealId: string;
  participantIds: string[];
  operatorId: string | null;
}

export interface Message {
  id: string;
  dealId: string;
  senderId: string;
  text: string;
  ts: string;
}

export interface Ledger {
  id: string;
  userId: string;
  role: Role;
  dealId: string;
  listingId: string | null;
  amount: number;
  direction: 'credit' | 'debit';
  ts: string;
  summary?: DealSummary;
}

export interface Notification {
  id: string;
  userId: string;
  kind: string;
  resourceId: string;
  text: string;
  createdAt: string;
}

export interface Pickup {
  id: string;
  fromNumber: string;
  address: string;
  locality: string;
  geo: Geo | null;
  wasteDescription: string;
  preferredTime: string;
  status: 'pending' | 'assigned' | 'completed';
  assignedKabadiwalaId: string | null;
  createdAt: string;
}

export interface Session {
  id: string;
  phoneNumber: string;
  conversationState: 'description' | 'address' | 'time';
  wasteDescription: string;
  address: string;
  locality: string;
  geo: Geo | null;
  updatedAt: string;
}

export interface Job {
  id: string;
  kind: 'inbound' | 'whatsapp';
  status: 'pending' | 'processing' | 'done' | 'failed';
  payload: Record<string, string>;
  attempts: number;
  availableAt: string;
  leaseUntil: string | null;
  leaseToken: string | null;
  createdAt: string;
}

export interface Schema {
  users: User;
  listings: Listing;
  tickets: Ticket;
  middlemanInventory: Inventory;
  prioritySubscriptions: Subscription;
  deals: Deal;
  chatThreads: Thread;
  chatMessages: Message;
  ledgerEntries: Ledger;
  notifications: Notification;
  whatsappRequests: Pickup;
  whatsappSessions: Session;
  jobs: Job;
  priceReference: PriceReference;
}
export type Collection = keyof Schema;

/** The authenticated person making a request. */
export interface Actor {
  uid: string;
  user: User;
}
