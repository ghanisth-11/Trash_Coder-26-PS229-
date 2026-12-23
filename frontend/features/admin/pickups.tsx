'use client';

import { useState } from 'react';
import { MapPin, MessageCircle } from 'lucide-react';
import { Button, Card, EmptyState, Loadable, Notice, PageHeader, Segmented, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { newestFirst, place, timeAgo } from '@/lib/format';
import { useT } from '@/lib/language';
import type { Pickup } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

/** WhatsApp pickup requests; the bot assigns the nearest collector, admins can reassign. */
export function AdminPickups() {
  const t = useT();
  const [tab, setTab] = useState<Pickup['status']>('pending');
  const [choice, setChoice] = useState<Record<string, string>>({});
  const { data, error, loading, reload, setData } = useData(async () => {
    const [pickups, collectors] = await Promise.all([api.pickups(), api.adminUsers('kabadiwala')]);
    return { pickups: newestFirst(pickups.items), collectors: collectors.items };
  });
  const action = useAction();
  const pickups = data?.pickups.filter((p) => p.status === tab) ?? [];
  const nameOf = (id: string | null) => data?.collectors.find((c) => c.id === id)?.name ?? id ?? '—';

  return (
    <div className="page">
      <PageHeader title={t('Pickups')} subtitle={t('Requests that came in on WhatsApp.')} />
      <Segmented
        label={t('Pickups')}
        value={tab}
        onChange={setTab}
        options={(['pending', 'assigned', 'completed'] as const).map((status) => ({
          value: status,
          label: t(status === 'pending' ? 'Unassigned' : status === 'assigned' ? 'Assigned' : 'Completed'),
          count: data?.pickups.filter((p) => p.status === status).length,
        }))}
      />
      {action.error && <Notice tone="error">{action.error}</Notice>}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {pickups.length === 0 ? (
          <EmptyState icon={<MessageCircle size={28} />} title={t('No pickups here')} />
        ) : (
          <div className="cards">
            {pickups.map((pickup) => (
              <Card key={pickup.id}>
                <div className="row between">
                  <b>{pickup.wasteDescription || t('Scrap pickup')}</b>
                  <Status status={pickup.status} label={pickup.status === 'assigned' ? 'Assigned' : undefined} />
                </div>
                <p className="row muted small">
                  <MapPin size={15} aria-hidden /> {place(pickup) || '—'}
                </p>
                <p className="muted small">
                  {pickup.fromNumber} · {pickup.preferredTime ? `${pickup.preferredTime} · ` : ''}
                  {timeAgo(pickup.createdAt)}
                </p>
                {pickup.assignedKabadiwalaId && (
                  <p className="small">
                    {t('Collector')}: <b>{nameOf(pickup.assignedKabadiwalaId)}</b>
                  </p>
                )}
                {pickup.status !== 'completed' && (
                  <div className="row">
                    <select
                      aria-label={t('Collector')}
                      value={choice[pickup.id] ?? ''}
                      onChange={(e) => setChoice({ ...choice, [pickup.id]: e.target.value })}
                    >
                      <option value="">{t('Choose a collector')}</option>
                      {data?.collectors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.locality ? ` · ${c.locality}` : ''}
                          {c.available ? '' : ` (${t('unavailable')})`}
                        </option>
                      ))}
                    </select>
                    <Button
                      size="sm"
                      busy={action.busy}
                      disabled={!choice[pickup.id]}
                      onClick={async () => {
                        const next = await action.run(() => api.assignPickup(pickup.id, choice[pickup.id]!));
                        if (next)
                          setData((d) => d && { ...d, pickups: d.pickups.map((p) => (p.id === next.id ? next : p)) });
                      }}
                    >
                      {pickup.assignedKabadiwalaId ? t('Reassign') : t('Assign')}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Loadable>
    </div>
  );
}
