'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Layers, Store } from 'lucide-react';
import { Button, ButtonLink, Card, EmptyState, Field, Loadable, Modal, Notice, PageHeader, Segmented, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { inr, newestFirst, shortDate, weight } from '@/lib/format';
import { categoryLabel } from '@/lib/materials';
import { useT } from '@/lib/language';
import type { Batch } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';
import { isBatchReady, loadHoldings, recyclerValue } from './holdings';

export function Batches() {
  const t = useT();
  const { data, error, loading, reload } = useData(() => loadHoldings().then((h) => newestFirst(h.batches)));
  const [tab, setTab] = useState<'open' | 'sold'>('open');
  const [listing, setListing] = useState<Batch | null>(null);
  const batches = data?.filter((b) => (tab === 'sold' ? b.status === 'sold' : b.status !== 'sold')) ?? [];

  return (
    <div className="page">
      <PageHeader
        title={t('Category Lots')}
        subtitle={t('Single-material batches you sell to recyclers in the Aggregator Shop.')}
        actions={
          <ButtonLink href="/middleman/create-batch" size="sm">
            <Layers size={16} aria-hidden /> {t('Create category lot')}
          </ButtonLink>
        }
      />
      <Segmented
        label={t('Category Lots')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'open', label: t('Open'), count: data?.filter((b) => b.status !== 'sold').length },
          { value: 'sold', label: t('Sold'), count: data?.filter((b) => b.status === 'sold').length },
        ]}
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {batches.length === 0 ? (
          <EmptyState icon={<Layers size={28} />} title={tab === 'open' ? t('No open category lots') : t('Nothing sold yet')} />
        ) : (
          <div className="cards">
            {batches.map((batch) => (
              <Card key={batch.id}>
                <div className="row between">
                  <b>{t(categoryLabel(batch.aggregatedCategory))}</b>
                  <Status status={batch.status} />
                </div>
                <p className="muted small">
                  {weight(batch.totalWeight)}
                  {batch.sourcedFrom.length > 0 &&
                    ` · ${batch.sourcedFrom.length} ${batch.sourcedFrom.length === 1 ? t('source lot') : t('source lots')}`}
                  {' · '}
                  {shortDate(batch.createdAt)}
                </p>
                <div className="lot-price">
                  <span className="muted small">{t('Asking price')}</span>
                  <b>{inr(batch.askingPrice)}</b>
                </div>
                {batch.status === 'holding' && (
                  <Button size="sm" onClick={() => setListing(batch)}>
                    <Store size={16} aria-hidden /> {t('List to recyclers')}
                  </Button>
                )}
                {batch.status === 'listed_to_recycler' && (
                  <Button size="sm" variant="secondary" onClick={() => setListing(batch)}>
                    {t('Change price')}
                  </Button>
                )}
                {batch.status === 'assigned' && (
                  <ButtonLink href="/middleman/orders" size="sm" variant="secondary">
                    {t('See the order')}
                  </ButtonLink>
                )}
              </Card>
            ))}
          </div>
        )}
      </Loadable>
      <ListBatch batch={listing} onClose={() => setListing(null)} onDone={() => void reload()} />
    </div>
  );
}

function ListBatch({ batch, onClose, onDone }: { batch: Batch | null; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [price, setPrice] = useState('');
  const { busy, error, run, setError } = useAction();
  const close = () => {
    setPrice('');
    setError(null);
    onClose();
  };
  return (
    <Modal open={!!batch} title={t('List to recyclers')} onClose={close}>
      {batch && (
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const done = await run(() => api.listBatch(batch.id, price === '' ? undefined : Number(price)));
            if (done) {
              close();
              onDone();
            }
          }}
        >
          <Field label={t('Asking price for the whole lot (₹)')}>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              placeholder={String(batch.askingPrice)}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" busy={busy} full>
            {batch.status === 'holding' ? t('Put in the Aggregator Shop') : t('Update price')}
          </Button>
        </form>
      )}
    </Modal>
  );
}

export function CreateBatch() {
  const t = useT();
  const router = useRouter();
  const { data, error, loading, reload } = useData(() => loadHoldings().then((h) => h.lots.filter(isBatchReady)));
  const categories = useMemo(() => [...new Set(data?.map((l) => l.category) ?? [])], [data]);
  const [category, setCategory] = useState<string | null>(null);
  // null means every lot of the chosen material, the usual choice.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [price, setPrice] = useState('');
  const [listNow, setListNow] = useState(true);
  const { busy, error: actionError, run } = useAction();
  const chosen = category ?? categories[0] ?? null;
  const lots = data?.filter((l) => l.category === chosen) ?? [];
  const selected = picked ? lots.filter((l) => picked.includes(l.id)) : lots;
  const suggested = Math.round(selected.reduce((sum, l) => sum + recyclerValue(l), 0));
  const totalWeight = selected.reduce((sum, l) => sum + l.weight, 0);

  async function submit() {
    if (!chosen) return;
    const asking = price === '' ? suggested : Number(price);
    const ok = await run(async () => {
      const batch = await api.createBatch(selected.map((l) => l.id), chosen, asking);
      if (listNow) await api.listBatch(batch.id);
      return batch;
    });
    if (ok) router.push('/middleman/batches');
  }

  return (
    <div className="page narrow">
      <PageHeader
        title={t('Create category lot')}
        subtitle={t('Combine lots of one material into a batch for recyclers.')}
        back="/middleman/batches"
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {categories.length === 0 ? (
          <EmptyState
            title={t('Nothing ready to batch')}
            copy={t('Lots appear here after you confirm their handover, and after sorting for mixed or e-waste lots.')}
            action={<ButtonLink href="/middleman/inventory">{t('Inventory')}</ButtonLink>}
          />
        ) : (
          <Card>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <Field label={t('Material')}>
                <select
                  value={chosen ?? ''}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setPicked(null);
                  }}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {t(categoryLabel(c))} ({data?.filter((l) => l.category === c).length})
                    </option>
                  ))}
                </select>
              </Field>
              <fieldset className="stack-sm">
                <legend className="field-label">{t('Lots to include')}</legend>
                {lots.map((lot) => (
                  <label key={lot.id} className="check-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(lot)}
                      onChange={(e) => {
                        const current = selected.map((l) => l.id);
                        setPicked(e.target.checked ? [...current, lot.id] : current.filter((id) => id !== lot.id));
                      }}
                    />
                    <span className="grow">
                      <b>{lot.name}</b>
                      <span className="muted small"> · {weight(lot.weight)}</span>
                    </span>
                    <span className="muted small">{inr(recyclerValue(lot))}</span>
                  </label>
                ))}
                {lots.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPicked(selected.length === lots.length ? [] : null)}
                  >
                    {selected.length === lots.length ? t('Clear all') : t('Select all')}
                  </Button>
                )}
              </fieldset>
              <Field
                label={t('Asking price for the whole lot (₹)')}
                hint={selected.length ? `${weight(totalWeight)} · ${t('suggested')} ${inr(suggested)}` : undefined}
              >
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  placeholder={selected.length ? String(suggested) : ''}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </Field>
              <label className="check">
                <input type="checkbox" checked={listNow} onChange={(e) => setListNow(e.target.checked)} />
                {t('List it in the Aggregator Shop now')}
              </label>
              {actionError && <Notice tone="error">{actionError}</Notice>}
              <Button type="submit" busy={busy} full disabled={selected.length === 0}>
                {t('Create category lot')}
              </Button>
            </form>
          </Card>
        )}
      </Loadable>
    </div>
  );
}
