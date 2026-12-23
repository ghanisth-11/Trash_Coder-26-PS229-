'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Bell,
  BarChart3,
  ClipboardList,
  Handshake,
  Home,
  IndianRupee,
  Layers,
  LogOut,
  MoreHorizontal,
  Recycle,
  ScanLine,
  ShoppingBag,
  Split,
  Star,
  Truck,
  UserRound,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useT } from '@/lib/language';
import { navFor, normalizePath, type NavIcon } from '@/lib/routes';
import { useSession } from '@/lib/session';
import type { Role } from '@/lib/types';
import { LanguageSwitcher } from './language-switcher';
import { Modal } from './ui';

const icons: Record<NavIcon, LucideIcon> = {
  home: Home,
  archive: Archive,
  handshake: Handshake,
  truck: Truck,
  user: UserRound,
  shop: ShoppingBag,
  recycle: Recycle,
  layers: Layers,
  clipboard: ClipboardList,
  wallet: WalletCards,
  star: Star,
  scan: ScanLine,
  chart: BarChart3,
  users: Users,
  rupee: IndianRupee,
  split: Split,
};

const roleNames: Record<Role, string> = {
  kabadiwala: 'Collector',
  middleman: 'Aggregator',
  recycler: 'Recycler',
  operator: 'QC Operator',
  admin: 'Administrator',
};
export const roleName = (role: Role) => roleNames[role];

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark" aria-hidden>
        <Recycle size={18} />
      </span>
      <span>
        Kabadiwala <b>Connect</b>
      </span>
    </span>
  );
}

const seenKey = (uid: string) => `kabadiwala-notifications-seen:${uid}`;

/** Counts notifications newer than the last visit to the notifications page. */
function useUnreadCount(uid: string, onNotificationsPage: boolean) {
  const [count, setCount] = useState(0);
  const check = useCallback(async () => {
    try {
      const { items } = await api.notifications();
      const seen = window.localStorage.getItem(seenKey(uid)) ?? '';
      setCount(items.filter((n) => n.createdAt > seen).length);
    } catch {
      // The bell is a hint; a failed poll should not interrupt the page.
    }
  }, [uid]);
  useEffect(() => {
    if (onNotificationsPage) {
      window.localStorage.setItem(seenKey(uid), new Date().toISOString());
      setCount(0);
      return;
    }
    void check();
    const timer = window.setInterval(() => void check(), 30000);
    return () => window.clearInterval(timer);
  }, [check, onNotificationsPage, uid]);
  return count;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = normalizePath(usePathname());
  const { profile, signOut } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);
  const role = profile!.role;
  const nav = navFor(role);
  const notificationsPath = `/${role}/notifications`;
  const unread = useUnreadCount(profile!.id, pathname === notificationsPath);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const primary = nav.length <= 5 ? nav : nav.slice(0, 4);
  const overflow = nav.length <= 5 ? [] : nav.slice(4);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const bell = (
    <Link
      href={notificationsPath}
      className="icon-btn bell"
      aria-label={unread ? `${t('Notifications')} (${unread})` : t('Notifications')}
    >
      <Bell size={20} aria-hidden />
      {unread > 0 && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <Logo />
        <div className="sidebar-user">
          <span className="avatar" aria-hidden>
            {profile!.name.charAt(0).toUpperCase()}
          </span>
          <span>
            <b>{profile!.name}</b>
            <small>{t(roleName(role))}</small>
          </span>
          {bell}
        </div>
        <nav aria-label={t('Main')}>
          {nav.map((item) => {
            const Icon = icons[item.nav!.icon];
            return (
              <Link
                key={item.path}
                href={item.path}
                className={`nav-item${isActive(item.path) ? ' active' : ''}`}
                aria-current={isActive(item.path) ? 'page' : undefined}
              >
                <Icon size={19} aria-hidden />
                <span>{t(item.nav!.label)}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <LanguageSwitcher />
          <button type="button" className="nav-item" onClick={() => void signOut()}>
            <LogOut size={19} aria-hidden />
            <span>{t('Logout')}</span>
          </button>
        </div>
      </aside>

      <header className="topbar">
        <Logo />
        <div className="topbar-actions">
          <LanguageSwitcher compact />
          {bell}
        </div>
      </header>

      <main className="content" id="main">
        {profile!.verificationStatus === 'pending' && (
          <div className="banner">
            {t('Your account is waiting for admin verification. You can browse, but buying and selling unlock once you are verified.')}
          </div>
        )}
        {children}
      </main>

      <nav className="tabbar" aria-label={t('Main')}>
        {primary.map((item) => {
          const Icon = icons[item.nav!.icon];
          return (
            <Link
              key={item.path}
              href={item.path}
              className={isActive(item.path) ? 'active' : ''}
              aria-current={isActive(item.path) ? 'page' : undefined}
            >
              <Icon size={21} aria-hidden />
              <span>{t(item.nav!.label)}</span>
            </Link>
          );
        })}
        {overflow.length > 0 && (
          <button
            type="button"
            className={overflow.some((i) => isActive(i.path)) ? 'active' : ''}
            onClick={() => setMoreOpen(true)}
          >
            <MoreHorizontal size={21} aria-hidden />
            <span>{t('More')}</span>
          </button>
        )}
      </nav>

      <Modal open={moreOpen} title={t('More')} onClose={() => setMoreOpen(false)}>
        <div className="more-list">
          {overflow.map((item) => {
            const Icon = icons[item.nav!.icon];
            return (
              <Link key={item.path} href={item.path} className="nav-item">
                <Icon size={19} aria-hidden />
                <span>{t(item.nav!.label)}</span>
              </Link>
            );
          })}
          <button type="button" className="nav-item" onClick={() => void signOut()}>
            <LogOut size={19} aria-hidden />
            <span>{t('Logout')}</span>
          </button>
        </div>
      </Modal>
    </div>
  );
}
