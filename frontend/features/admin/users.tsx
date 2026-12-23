'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { roleName } from '@/components/shell';
import { Button, Card, EmptyState, Loadable, Notice, PageHeader, Segmented, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { shortDate, timeAgo } from '@/lib/format';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { Profile, Role } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

const allRoles: Role[] = ['kabadiwala', 'middleman', 'recycler', 'operator', 'admin'];
type Filter = 'pending' | Role;

export function AdminUsers() {
  const t = useT();
  const me = useProfile();
  const [filter, setFilter] = useState<Filter>('pending');
  const { data, error, loading, reload, setData } = useData(() => api.adminUsers().then((p) => p.items));
  const action = useAction();
  const pending = (p: Profile) => (p.role === 'middleman' || p.role === 'recycler') && p.verificationStatus === 'pending';
  const users = (data ?? [])
    .filter((p) => (filter === 'pending' ? pending(p) : p.role === filter))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const replace = (next: Profile) => setData((items) => items?.map((p) => (p.id === next.id ? next : p)) ?? null);

  return (
    <div className="page">
      <PageHeader title={t('Accounts')} subtitle={t('Verify buyers and change roles.')} />
      <Segmented
        label={t('Accounts')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'pending' as Filter, label: t('To verify'), count: data?.filter(pending).length },
          ...allRoles.map((role) => ({ value: role as Filter, label: t(roleName(role)), count: data?.filter((p) => p.role === role).length })),
        ]}
      />
      {action.error && <Notice tone="error">{action.error}</Notice>}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {users.length === 0 ? (
          <EmptyState title={filter === 'pending' ? t('Nobody is waiting for verification') : t('No accounts')} />
        ) : (
          <Card>
            <ul className="list">
              {users.map((user) => (
                <li key={user.id} className="list-row wrap">
                  <span className="avatar" aria-hidden>
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <div className="grow">
                    <b>{user.name}</b>
                    <span className="muted small">
                      {user.email || user.phone || user.id} {user.locality ? `· ${user.locality}` : ''}
                    </span>
                    <span className="muted small">
                      {t('Joined')} {shortDate(user.createdAt)} · {t('active')} {timeAgo(user.lastActiveAt)}
                    </span>
                  </div>
                  {(user.role === 'middleman' || user.role === 'recycler') && <Status status={user.verificationStatus} />}
                  <div className="row">
                    {(user.role === 'middleman' || user.role === 'recycler') && user.verificationStatus !== 'verified' && (
                      <Button size="sm" busy={action.busy} onClick={async () => {
                        const next = await action.run(() => api.verifyUser(user.id, 'verified'));
                        if (next) replace(next);
                      }}>
                        <Check size={15} aria-hidden /> {t('Verify')}
                      </Button>
                    )}
                    {user.verificationStatus === 'pending' && (user.role === 'middleman' || user.role === 'recycler') && (
                      <Button size="sm" variant="secondary" busy={action.busy} onClick={async () => {
                        const next = await action.run(() => api.verifyUser(user.id, 'rejected'));
                        if (next) replace(next);
                      }}>
                        <X size={15} aria-hidden /> {t('Reject')}
                      </Button>
                    )}
                    <select
                      aria-label={`${t('Role')}: ${user.name}`}
                      value={user.role}
                      disabled={action.busy || user.id === me.id}
                      onChange={async (e) => {
                        const role = e.target.value as Role;
                        const done = await action.run(() => api.changeRole(user.id, role));
                        if (done) void reload();
                      }}
                    >
                      {allRoles.map((role) => (
                        <option key={role} value={role}>
                          {t(roleName(role))}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Loadable>
    </div>
  );
}
