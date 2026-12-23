'use client';

import { BadgeCheck, ClipboardCheck, Handshake, IndianRupee, Package, Truck, Users } from 'lucide-react';
import { ButtonLink, Card, Loadable, PageHeader, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useT } from '@/lib/language';
import { useData } from '@/lib/use-data';

export function AdminOverview() {
  const t = useT();
  const { data, error, loading, reload } = useData(api.adminStats);
  return (
    <div className="page">
      <PageHeader title={t('Overview')} subtitle={t('The marketplace at a glance.')} />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && (
          <>
            <div className="stats">
              <Stat icon={<IndianRupee size={18} />} label={t('Value transacted')} value={inr(data.totalValueTransacted)} />
              <Stat icon={<Handshake size={18} />} label={t('Completed deals')} value={data.completedDeals} />
              <Stat icon={<Handshake size={18} />} label={t('Open deals')} value={data.openDeals} />
              <Stat icon={<Package size={18} />} label={t('Live lots')} value={data.liveListings} hint={`${data.totalListings} ${t('total')}`} />
            </div>
            <div className="stats">
              <Stat icon={<ClipboardCheck size={18} />} label={t('Awaiting QC')} value={data.qcPending} href="/admin/qc" />
              <Stat icon={<BadgeCheck size={18} />} label={t('Accounts to verify')} value={data.pendingVerifications} href="/admin/users" />
              <Stat icon={<Users size={18} />} label={t('Accounts')} value={data.totalUsers} href="/admin/users" />
              <Stat icon={<Truck size={18} />} label={t('Active collectors')} value={data.activeKabadiwalas} hint={`${data.activeRecyclers} ${t('active recyclers')}`} />
            </div>
            {data.pendingVerifications > 0 && (
              <Card title={t('Accounts to verify')}>
                <p className="muted">{t('Aggregators and recyclers cannot trade until you verify them.')}</p>
                <ButtonLink href="/admin/users" size="sm">
                  {t('Review accounts')}
                </ButtonLink>
              </Card>
            )}
          </>
        )}
      </Loadable>
    </div>
  );
}
