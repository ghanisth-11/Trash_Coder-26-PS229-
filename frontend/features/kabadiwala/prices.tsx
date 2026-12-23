'use client';

import { TrendingDown, TrendingUp } from 'lucide-react';
import { Card, Loadable, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { inr, shortDate, unitLabel } from '@/lib/format';
import { categoryLabel, rateCard } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useData } from '@/lib/use-data';

export function Prices() {
  const t = useT();
  const { data, error, loading, reload } = useData(() => api.prices().then((p) => p.items));
  return (
    <div className="page">
      <PageHeader
        title={t('Today’s rates')}
        subtitle={t('Market rates the app uses for your lots, and the local collection rate card.')}
        back="/kabadiwala/home"
      />
      <Card title={t('Market rates')}>
        <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
          {data && data.length === 0 ? (
            <p className="muted">{t('No market rates yet. They appear after the first lots are priced.')}</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('Material')}</th>
                    <th>{t('Aggregator pays')}</th>
                    <th>{t('Recycler pays')}</th>
                    <th>{t('Updated')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.map((price) => (
                    <tr key={price.id}>
                      <td>
                        <b>{t(categoryLabel(price.category))}</b>
                        {price.marketTrend !== 'stable' && (
                          <span className={`trend trend-${price.marketTrend}`}>
                            {price.marketTrend === 'rising' ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                            {t(price.marketTrend === 'rising' ? 'Rising' : 'Falling')}
                          </span>
                        )}
                      </td>
                      <td>
                        {inr(price.buyPrice)} / {t(unitLabel(price.priceUnit))}
                      </td>
                      <td>
                        {inr(price.sellPrice)} / {t(unitLabel(price.priceUnit))}
                      </td>
                      <td className="muted">{shortDate(price.lastUpdated)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loadable>
      </Card>
      {rateCard.map((group) => (
        <Card key={group.id} title={t(group.name)}>
          <div className="rates">
            {group.rates.map((rate) => (
              <div key={rate.name} className="rate">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/images/material-rates/items/${rate.image}.jpg`} alt="" loading="lazy" />
                <span>{t(rate.name)}</span>
                <b>
                  {inr(rate.rate)} / {t(rate.unit ?? 'kg')}
                </b>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}
