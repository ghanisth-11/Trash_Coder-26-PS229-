'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LoaderCircle, LogOut, RotateCw } from 'lucide-react';
import { AdminOverview } from '@/features/admin/overview';
import { AdminPickups } from '@/features/admin/pickups';
import { AdminPrices } from '@/features/admin/prices';
import { AdminUsers } from '@/features/admin/users';
import { Onboarding } from '@/features/auth/onboarding';
import { SignIn } from '@/features/auth/sign-in';
import { BuyerDashboard } from '@/features/buyer/dashboard';
import { CollectorShop, MiddlemanShop } from '@/features/buyer/shop';
import { Deals } from '@/features/deals/deals';
import { Home } from '@/features/kabadiwala/home';
import { LotSuccess, Lots } from '@/features/kabadiwala/lots';
import { Pickups } from '@/features/kabadiwala/pickups';
import { Prices } from '@/features/kabadiwala/prices';
import { Scan } from '@/features/kabadiwala/scan';
import { Sell, SellForm } from '@/features/kabadiwala/sell';
import { Batches, CreateBatch } from '@/features/middleman/batches';
import { Inventory } from '@/features/middleman/inventory';
import { Processing } from '@/features/middleman/processing';
import { QualityControl } from '@/features/operator/qc';
import { Priority } from '@/features/recycler/priority';
import { Ledger } from '@/features/shared/ledger';
import { Notifications } from '@/features/shared/notifications';
import { ProfilePage } from '@/features/shared/profile';
import { useT } from '@/lib/language';
import { findRoute, normalizePath, publicPaths, roleHome, type PageKey } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { AppShell, Logo } from './shell';
import { Button, ButtonLink, EmptyState } from './ui';

const pages: Record<PageKey, React.ComponentType> = {
  home: Home,
  sell: Sell,
  sellForm: SellForm,
  lots: Lots,
  lotSuccess: LotSuccess,
  scan: Scan,
  prices: Prices,
  pickups: Pickups,
  buyerDashboard: BuyerDashboard,
  collectorShop: CollectorShop,
  middlemanShop: MiddlemanShop,
  inventory: Inventory,
  processing: Processing,
  createBatch: CreateBatch,
  batches: Batches,
  priority: Priority,
  deals: Deals,
  ledger: Ledger,
  profile: ProfilePage,
  notifications: Notifications,
  qc: QualityControl,
  adminOverview: AdminOverview,
  adminUsers: AdminUsers,
  adminPickups: AdminPickups,
  adminPrices: AdminPrices,
};

const SLOW_AFTER_MS = 5000;

function Splash({ label }: { label: string }) {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="splash" role="status">
      <Logo />
      <LoaderCircle className="spin" size={28} aria-hidden />
      <span>{label}</span>
      {slow && <span className="muted small">{t('The server is waking up. This can take up to a minute.')}</span>}
    </div>
  );
}

function Redirect({ to }: { to: string }) {
  const router = useRouter();
  const t = useT();
  useEffect(() => {
    router.replace(to);
  }, [router, to]);
  return <Splash label={t('Opening…')} />;
}

function SessionError() {
  const t = useT();
  const { error, refresh, signOut } = useSession();
  return (
    <div className="splash">
      <Logo />
      <p className="splash-error">{error ?? t('Something went wrong. Please try again.')}</p>
      <div className="row">
        <Button onClick={() => void refresh()}>
          <RotateCw size={16} aria-hidden /> {t('Try again')}
        </Button>
        <Button variant="secondary" onClick={() => void signOut()}>
          <LogOut size={16} aria-hidden /> {t('Logout')}
        </Button>
      </div>
    </div>
  );
}

/** Picks the screen for the current path, the session and the signed-in role. */
export function App() {
  const t = useT();
  const path = normalizePath(usePathname() || '/');
  const { status, profile } = useSession();

  if (status === 'loading') return <Splash label={t('Loading…')} />;
  if (status === 'error') return <SessionError />;
  if (status === 'signedOut') return <SignIn />;
  if (status === 'needsProfile' || !profile) return <Onboarding />;

  if (publicPaths.includes(path)) return <Redirect to={roleHome[profile.role]} />;

  const match = findRoute(path);
  if (!match)
    return (
      <AppShell>
        <EmptyState
          title={t('Page not found')}
          copy={t('That page does not exist.')}
          action={<ButtonLink href={roleHome[profile.role]}>{t('Go home')}</ButtonLink>}
        />
      </AppShell>
    );
  // Another role's page (e.g. after switching accounts): go to this account's home.
  if (match.role !== profile.role) return <Redirect to={roleHome[profile.role]} />;

  const Page = pages[match.route.page];
  return (
    <AppShell>
      <Page key={path} />
    </AppShell>
  );
}
