import type { Role } from './types';

/** Every screen the app can show. Components are mapped in components/app.tsx. */
export type PageKey =
  | 'home'
  | 'sell'
  | 'sellForm'
  | 'lots'
  | 'lotSuccess'
  | 'scan'
  | 'prices'
  | 'pickups'
  | 'buyerDashboard'
  | 'collectorShop'
  | 'middlemanShop'
  | 'inventory'
  | 'processing'
  | 'createBatch'
  | 'batches'
  | 'priority'
  | 'deals'
  | 'ledger'
  | 'profile'
  | 'notifications'
  | 'qc'
  | 'adminOverview'
  | 'adminUsers'
  | 'adminPickups'
  | 'adminPrices';

export type NavIcon =
  | 'home'
  | 'archive'
  | 'handshake'
  | 'truck'
  | 'user'
  | 'shop'
  | 'recycle'
  | 'layers'
  | 'clipboard'
  | 'wallet'
  | 'star'
  | 'scan'
  | 'chart'
  | 'users'
  | 'rupee'
  | 'split';

export interface RouteDef {
  path: string;
  page: PageKey;
  /** Shown in the navigation when set. */
  nav?: { label: string; icon: NavIcon };
}

const shared = (role: Role): RouteDef[] => [
  { path: `/${role}/ledger`, page: 'ledger' },
  { path: `/${role}/profile`, page: 'profile', nav: { label: 'Profile', icon: 'user' } },
  { path: `/${role}/notifications`, page: 'notifications' },
];

export const roleRoutes: Record<Role, RouteDef[]> = {
  kabadiwala: [
    { path: '/kabadiwala', page: 'home' },
    { path: '/kabadiwala/home', page: 'home', nav: { label: 'Home', icon: 'home' } },
    { path: '/kabadiwala/lots', page: 'lots', nav: { label: 'My Lots', icon: 'archive' } },
    { path: '/kabadiwala/deals', page: 'deals', nav: { label: 'Deals', icon: 'handshake' } },
    { path: '/kabadiwala/pickups', page: 'pickups', nav: { label: 'Pickups', icon: 'truck' } },
    { path: '/kabadiwala/create-lot', page: 'sell' },
    { path: '/kabadiwala/create-lot/single', page: 'sellForm' },
    { path: '/kabadiwala/create-lot/mixed', page: 'sellForm' },
    { path: '/kabadiwala/create-lot/e-waste', page: 'sellForm' },
    { path: '/kabadiwala/lots/success', page: 'lotSuccess' },
    { path: '/kabadiwala/scan', page: 'scan' },
    { path: '/kabadiwala/prices', page: 'prices' },
    ...shared('kabadiwala'),
  ],
  middleman: [
    { path: '/middleman/dashboard', page: 'buyerDashboard', nav: { label: 'Dashboard', icon: 'home' } },
    { path: '/middleman/collector-shop', page: 'collectorShop', nav: { label: 'Collector Shop', icon: 'shop' } },
    { path: '/middleman/orders', page: 'deals', nav: { label: 'Orders', icon: 'handshake' } },
    { path: '/middleman/inventory', page: 'inventory', nav: { label: 'Inventory', icon: 'archive' } },
    { path: '/middleman/e-waste', page: 'processing', nav: { label: 'Processing', icon: 'split' } },
    { path: '/middleman/batches', page: 'batches', nav: { label: 'Category Lots', icon: 'layers' } },
    { path: '/middleman/create-batch', page: 'createBatch' },
    { path: '/middleman/ledger', page: 'ledger', nav: { label: 'Ledger', icon: 'wallet' } },
    ...shared('middleman').filter((r) => r.page !== 'ledger'),
  ],
  recycler: [
    { path: '/recycler/dashboard', page: 'buyerDashboard', nav: { label: 'Dashboard', icon: 'home' } },
    { path: '/recycler/collector-shop', page: 'collectorShop', nav: { label: 'Collector Shop', icon: 'shop' } },
    { path: '/recycler/middleman-shop', page: 'middlemanShop', nav: { label: 'Aggregator Shop', icon: 'recycle' } },
    { path: '/recycler/orders', page: 'deals', nav: { label: 'Orders', icon: 'handshake' } },
    { path: '/recycler/priority', page: 'priority', nav: { label: 'Priority', icon: 'star' } },
    { path: '/recycler/ledger', page: 'ledger', nav: { label: 'Ledger', icon: 'wallet' } },
    ...shared('recycler').filter((r) => r.page !== 'ledger'),
  ],
  operator: [
    { path: '/operator', page: 'qc' },
    { path: '/operator/qc', page: 'qc', nav: { label: 'QC queue', icon: 'scan' } },
    { path: '/operator/profile', page: 'profile', nav: { label: 'Profile', icon: 'user' } },
    { path: '/operator/notifications', page: 'notifications' },
  ],
  admin: [
    { path: '/admin', page: 'adminOverview', nav: { label: 'Overview', icon: 'chart' } },
    { path: '/admin/users', page: 'adminUsers', nav: { label: 'Accounts', icon: 'users' } },
    { path: '/admin/qc', page: 'qc', nav: { label: 'QC queue', icon: 'scan' } },
    { path: '/admin/pickups', page: 'adminPickups', nav: { label: 'Pickups', icon: 'truck' } },
    { path: '/admin/prices', page: 'adminPrices', nav: { label: 'Prices', icon: 'rupee' } },
    { path: '/admin/profile', page: 'profile' },
    { path: '/admin/notifications', page: 'notifications' },
  ],
};

export const roleHome: Record<Role, string> = {
  kabadiwala: '/kabadiwala/home',
  middleman: '/middleman/dashboard',
  recycler: '/recycler/dashboard',
  operator: '/operator/qc',
  admin: '/admin',
};

/** Paths that do not belong to a role. */
export const publicPaths = ['/', '/auth/login', '/auth/select-role', '/onboarding'];

/** Every path exported as a static page. */
export const allPaths = [
  ...publicPaths,
  ...Object.values(roleRoutes).flatMap((routes) => routes.map((r) => r.path)),
];

export const normalizePath = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

/** The role a path belongs to, from its first segment. */
export function roleOfPath(path: string): Role | null {
  const first = normalizePath(path).split('/')[1];
  return first && first in roleRoutes ? (first as Role) : null;
}

export function findRoute(path: string): { role: Role; route: RouteDef } | null {
  const role = roleOfPath(path);
  if (!role) return null;
  const route = roleRoutes[role].find((r) => r.path === normalizePath(path));
  return route ? { role, route } : null;
}

export const navFor = (role: Role) => roleRoutes[role].filter((r) => r.nav);
