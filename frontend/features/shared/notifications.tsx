'use client';

import Link from 'next/link';
import { Bell, ChevronRight } from 'lucide-react';
import { EmptyState, Loadable, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { newestFirst, timeAgo } from '@/lib/format';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { Role } from '@/lib/types';
import { useData } from '@/lib/use-data';

const dealsPath: Partial<Record<Role, string>> = {
  kabadiwala: '/kabadiwala/deals',
  middleman: '/middleman/orders',
  recycler: '/recycler/orders',
};

/** Where a notification leads, by its kind. */
function target(kind: string, role: Role): string | null {
  if (['offer', 'deal_locked', 'deal_cancelled', 'deal_completed', 'handover_confirmed', 'priority_assignment'].includes(kind))
    return dealsPath[role] ?? null;
  if (kind === 'qc_complete') return role === 'kabadiwala' ? '/kabadiwala/lots' : null;
  if (kind === 'pickup_assigned') return role === 'kabadiwala' ? '/kabadiwala/pickups' : null;
  if (kind === 'verification') return role === 'admin' ? null : `/${role}/profile`;
  return null;
}

export function Notifications() {
  const t = useT();
  const profile = useProfile();
  const { data, error, loading, reload } = useData(() => api.notifications().then((p) => newestFirst(p.items)));
  return (
    <div className="page narrow">
      <PageHeader title={t('Notifications')} />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && data.length === 0 ? (
          <EmptyState icon={<Bell size={28} />} title={t('You are all caught up')} />
        ) : (
          <ul className="list card">
            {data?.map((n) => {
              const href = target(n.kind, profile.role);
              const body = (
                <>
                  <div className="grow">
                    <span>{n.text}</span>
                    <span className="muted small">{timeAgo(n.createdAt)}</span>
                  </div>
                  {href && <ChevronRight size={18} aria-hidden />}
                </>
              );
              return (
                <li key={n.id}>
                  {href ? (
                    <Link href={href} className="list-row list-button">
                      {body}
                    </Link>
                  ) : (
                    <div className="list-row">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Loadable>
    </div>
  );
}
