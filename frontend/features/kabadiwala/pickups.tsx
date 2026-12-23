'use client';

import { CheckCircle2, MapPin, MessageCircle } from 'lucide-react';
import { Button, Card, EmptyState, Loadable, Notice, PageHeader, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { newestFirst, place, timeAgo } from '@/lib/format';
import { useT } from '@/lib/language';
import { useAction, useData } from '@/lib/use-data';

/** Pickup requests that came in over WhatsApp and were assigned to this collector. */
export function Pickups() {
  const t = useT();
  const { data, error, loading, reload, setData } = useData(() => api.pickups().then((p) => newestFirst(p.items)));
  const { busy, error: actionError, run } = useAction();

  return (
    <div className="page">
      <PageHeader
        title={t('Pickups')}
        subtitle={t('Households ask for pickups on WhatsApp. Requests near you appear here.')}
      />
      {actionError && <Notice tone="error">{actionError}</Notice>}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && data.length === 0 ? (
          <EmptyState
            icon={<MessageCircle size={28} />}
            title={t('No pickups assigned')}
            copy={t('Keep “Available for pickups” on from your home screen to receive requests.')}
          />
        ) : (
          <div className="cards">
            {data?.map((pickup) => (
              <Card key={pickup.id}>
                <div className="row between">
                  <b>{pickup.wasteDescription || t('Scrap pickup')}</b>
                  <Status status={pickup.status} label={pickup.status === 'assigned' ? 'Assigned' : undefined} />
                </div>
                <p className="row muted small">
                  <MapPin size={15} aria-hidden /> {place(pickup)}
                </p>
                <p className="muted small">
                  {pickup.preferredTime && `${t('Preferred time')}: ${pickup.preferredTime} · `}
                  {timeAgo(pickup.createdAt)}
                </p>
                {pickup.status === 'assigned' && (
                  <Button
                    size="sm"
                    busy={busy}
                    onClick={async () => {
                      const done = await run(() => api.completePickup(pickup.id));
                      if (done) setData((items) => items?.map((p) => (p.id === done.id ? done : p)) ?? null);
                    }}
                  >
                    <CheckCircle2 size={16} aria-hidden /> {t('Mark collected')}
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )}
      </Loadable>
    </div>
  );
}
