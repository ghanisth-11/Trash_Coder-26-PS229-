'use client';

import { useState } from 'react';
import { Plus, Split, Trash2 } from 'lucide-react';
import { Button, ButtonLink, Card, EmptyState, Field, Loadable, Notice, PageHeader, Thumb } from '@/components/ui';
import { api, type ProcessedMaterialInput } from '@/lib/api';
import { humanize, weight } from '@/lib/format';
import { categoryLabel, conditions, segregatedCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import type { Condition, Listing } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';
import { isAwaitingProcessing, loadHoldings } from './holdings';

interface Row {
  name: string;
  category: string;
  condition: Condition;
  weight: string;
  quantity: string;
}
const blankRow = (category = 'plastic'): Row => ({
  name: '',
  category,
  condition: 'intact',
  weight: '',
  quantity: '1',
});

/** Splits a bought mixed or e-waste lot into single-material lots. */
export function Processing() {
  const t = useT();
  const { data, error, loading, reload } = useData(() => loadHoldings().then((h) => h.lots.filter(isAwaitingProcessing)));
  const [active, setActive] = useState<Listing | null>(null);
  const [done, setDone] = useState<number | null>(null);

  return (
    <div className="page">
      <PageHeader
        title={t('Processing')}
        subtitle={t('Sort mixed scrap and e-waste into single materials, then batch them by category.')}
      />
      {done !== null && (
        <Notice
          tone="success"
          action={<ButtonLink href="/middleman/create-batch" size="sm">{t('Create category lot')}</ButtonLink>}
        >
          {done === 1
            ? t('Sorted into 1 lot. It is ready to batch.')
            : `${t('Sorted into')} ${done} ${t('lots. They are ready to batch.')}`}
        </Notice>
      )}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && data.length === 0 ? (
          <EmptyState
            icon={<Split size={28} />}
            title={t('Nothing to sort')}
            copy={t('Mixed and e-waste lots you receive appear here.')}
          />
        ) : active ? (
          <SplitForm
            lot={active}
            onCancel={() => setActive(null)}
            onDone={(count) => {
              setActive(null);
              setDone(count);
              void reload();
            }}
          />
        ) : (
          <div className="cards">
            {data?.map((lot) => (
              <Card key={lot.id}>
                <div className="lot-top">
                  <Thumb src={lot.photoUrl[0]} alt={lot.name} size={64} />
                  <div className="grow">
                    <b>{lot.name}</b>
                    <span className="muted small">
                      {t(categoryLabel(lot.category))} · {weight(lot.weight)}
                    </span>
                  </div>
                </div>
                {lot.aiDescription && <p className="small">{lot.aiDescription}</p>}
                {lot.keyComponents.length > 0 && (
                  <p className="muted small">
                    {t('Components')}: {lot.keyComponents.join(', ')}
                  </p>
                )}
                <Button size="sm" onClick={() => setActive(lot)}>
                  <Split size={16} aria-hidden /> {t('Sort this lot')}
                </Button>
              </Card>
            ))}
          </div>
        )}
      </Loadable>
    </div>
  );
}

function SplitForm({ lot, onCancel, onDone }: { lot: Listing; onCancel: () => void; onDone: (count: number) => void }) {
  const t = useT();
  const mixed = lot.category === 'mixed';
  const [rows, setRows] = useState<Row[]>(
    mixed ? [blankRow('plastic'), blankRow('paper')] : [{ ...blankRow('other'), name: lot.name, weight: lot.weight ? String(lot.weight) : '' }],
  );
  const { busy, error, run } = useAction();
  const total = rows.reduce((sum, r) => sum + (Number(r.weight) || 0), 0);
  const weightOk = lot.weight === 0 ? total > 0 : Math.abs(total - lot.weight) <= 0.05;
  const update = (index: number, patch: Partial<Row>) =>
    setRows((current) => current.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  async function submit() {
    const materials: ProcessedMaterialInput[] = rows.map((r) => ({
      name: r.name.trim() || categoryLabel(r.category),
      category: r.category,
      condition: r.condition,
      weight: Number(r.weight),
      quantity: Number(r.quantity) || 1,
    }));
    const result = await run(() => api.processLot(lot.id, materials));
    if (result) onDone(result.outputListingIds.length);
  }

  return (
    <Card title={`${t('Sort')}: ${lot.name}`}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="muted small">
          {lot.weight
            ? `${t('The parts must add up to')} ${weight(lot.weight)}.`
            : t('Enter the weight of each part.')}
          {mixed ? ` ${t('Split a mixed lot into at least two materials.')}` : ''}
        </p>
        {rows.map((row, index) => (
          <fieldset key={index} className="split-row">
            <legend className="sr-only">{`${t('Part')} ${index + 1}`}</legend>
            <Field label={t('Material')}>
              <select value={row.category} onChange={(e) => update(index, { category: e.target.value })}>
                {segregatedCategories.map((c) => (
                  <option key={c} value={c}>
                    {t(categoryLabel(c))}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Name')}>
              <input maxLength={160} placeholder={categoryLabel(row.category)} value={row.name} onChange={(e) => update(index, { name: e.target.value })} />
            </Field>
            <Field label={t('Condition')}>
              <select value={row.condition} onChange={(e) => update(index, { condition: e.target.value as Condition })}>
                {conditions.map((c) => (
                  <option key={c} value={c}>
                    {t(humanize(c))}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('kg')}>
              <input type="number" inputMode="decimal" min={0.01} step="0.01" required value={row.weight} onChange={(e) => update(index, { weight: e.target.value })} />
            </Field>
            <Field label={t('Pieces')}>
              <input type="number" inputMode="numeric" min={1} step={1} required value={row.quantity} onChange={(e) => update(index, { quantity: e.target.value })} />
            </Field>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('Remove part')}
              disabled={rows.length === 1}
              onClick={() => setRows((current) => current.filter((_, i) => i !== index))}
            >
              <Trash2 size={18} />
            </button>
          </fieldset>
        ))}
        <div className="row between">
          <Button variant="secondary" size="sm" onClick={() => setRows((current) => [...current, blankRow()])}>
            <Plus size={16} aria-hidden /> {t('Add part')}
          </Button>
          <span className={weightOk ? 'muted small' : 'field-error'}>
            {t('Total')}: {weight(total)}
            {lot.weight ? ` / ${weight(lot.weight)}` : ''}
          </span>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="row end">
          <Button variant="ghost" onClick={onCancel}>
            {t('Cancel')}
          </Button>
          <Button type="submit" busy={busy} disabled={!weightOk || (mixed && rows.length < 2)}>
            {t('Save sorted lots')}
          </Button>
        </div>
      </form>
    </Card>
  );
}
