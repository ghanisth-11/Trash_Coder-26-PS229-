/** Shapes returned by the Kabadiwala Connect API (see src/domain/types.ts). */

export type Role = 'kabadiwala' | 'middleman' | 'recycler' | 'operator' | 'admin';
export type SelfServiceRole = 'kabadiwala' | 'middleman' | 'recycler';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type PriceUnit = 'per_kg' | 'per_piece' | 'per_lot';
export type Condition = 'intact' | 'damaged' | 'broken' | 'corroded' | 'burnt' | 'unknown';

export interface Geo {
  lat: number;
  lng: number;
}

export interface Profile {
  id: string;
  role: Role;
  name: string;
  phone: string;
  email: string;
  address: string;
  locality: string;
  geo: Geo | null;
  available: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
  lastActiveAt: string;
}

export type ListingStatus =
  | 'draft'
  | 'qc_pending'
  | 'priced'
  | 'listed'
  | 'assigned'
  | 'sold'
  | 'cancelled';

export interface Listing {
  id: string;
  type: 'known' | 'ewaste';
  status: ListingStatus;
  kabadiwalaId: string;
  middlemanId: string | null;
  category: string;
  subType: string;
  name: string;
  condition: string;
  weight: number;
  quantity: number;
  photoUrl: string[];
  isEwaste: boolean;
  needsOperatorQC: boolean;
  aiDescription: string;
  aiConfidence: string;
  aiFailed: boolean;
  keyComponents: string[];
  buyPrice: number;
  sellPrice: number;
  priceUnit: PriceUnit;
  priceNote: string;
  finalPrice: number | null;
  qcPriceLocked: boolean;
  inventoryId: string | null;
  dealId: string | null;
  middlemanInspectedAt?: string | null;
  parentListingId?: string | null;
  processedInto?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ShopItem {
  id: string;
  name: string;
  category: string;
  subType?: string;
  condition: string;
  weight: number;
  quantity: number;
  photoUrl: string[];
  /** Always the total for the whole lot. */
  price: number;
  priceUnit: PriceUnit;
  priceNote: string;
  priceIsTotal: true;
  qcPriceLocked?: boolean;
  status: string;
  requiresMiddlemanProcessing?: boolean;
  createdAt?: string;
}

export interface Batch {
  id: string;
  middlemanId: string;
  sourcedFrom: string[];
  aggregatedCategory: string;
  totalWeight: number;
  askingPrice: number;
  status: 'holding' | 'listed_to_recycler' | 'assigned' | 'sold';
  dealId: string | null;
  createdAt: string;
}

export type DealStatus = 'offered' | 'locked' | 'completed' | 'cancelled';

export interface Deal {
  id: string;
  listingId: string | null;
  inventoryId: string | null;
  sellerId: string;
  buyerId: string;
  sellerRole: Role;
  buyerRole: Role;
  assignmentType: 'priority_auto' | 'open_shop' | 'direct_offer';
  agreedPrice: number;
  askingPrice?: number;
  status: DealStatus;
  sellerApproved: boolean;
  confirmations: string[];
  lockedAt: string | null;
  completedAt: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  summary?: { name: string; category: string; weight: number };
  side: 'buyer' | 'seller' | null;
  sellerName: string;
  buyerName: string;
  counterpartyName: string | null;
  confirmedByMe: boolean;
}

export interface ChatMessage {
  id: string;
  dealId: string;
  senderId: string;
  text: string;
  ts: string;
}

export interface LedgerEntry {
  id: string;
  userId: string;
  role: Role;
  dealId: string;
  listingId: string | null;
  amount: number;
  direction: 'credit' | 'debit';
  ts: string;
  summary?: { name: string; category: string; weight: number };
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

export interface PriceReference {
  id: string;
  category: string;
  buyPrice: number;
  sellPrice: number;
  priceUnit: PriceUnit;
  priceNote: string;
  marketTrend: 'stable' | 'rising' | 'falling';
  source: 'gemini_estimate' | 'operator_manual';
  lastUpdated: string;
}

export interface Detection {
  name: string;
  category: string;
  subType: string;
  condition: Condition;
  isEwaste: boolean;
  needsOperatorQC: boolean;
  keyComponents: string[];
  confidence: 'high' | 'medium' | 'low';
}

export interface ScanResult {
  description: string;
  detection: Detection;
  price: Omit<PriceReference, 'id'>;
}

export interface Ticket {
  id: string;
  listingId: string;
  kabadiwalaId: string;
  operatorId: string | null;
  aiCategory: string;
  aiConfidence: string;
  qcStatus: 'pending' | 'in_progress' | 'complete';
  qcNotes: string;
  finalPrice: number | null;
  createdAt: string;
  listing: {
    id: string;
    name: string;
    category: string;
    subType: string;
    condition: string;
    weight: number;
    quantity: number;
    photoUrl: string[];
    aiDescription: string;
    aiFailed: boolean;
    keyComponents: string[];
    buyPrice: number;
    sellPrice: number;
    priceUnit: PriceUnit;
    priceNote: string;
    status: ListingStatus;
  } | null;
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

export interface AdminStats {
  totalListings: number;
  liveListings: number;
  qcPending: number;
  openDeals: number;
  completedDeals: number;
  totalUsers: number;
  pendingVerifications: number;
  activeKabadiwalas: number;
  activeRecyclers: number;
  totalValueTransacted: number;
  currency: 'INR';
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
