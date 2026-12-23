'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Boxes, ChevronRight, Cpu, Package } from 'lucide-react';
import { Button, Card, Field, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { categoryLabel, ewasteKinds, knownCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { PriceUnit } from '@/lib/types';
import { useAction } from '@/lib/use-data';
import { PhotoInput } from './photo-input';

const kinds = [
  {
    href: '/kabadiwala/create-lot/single',
    title: 'One material',
    copy: 'Paper, cardboard, plastic, metal or glass, already sorted.',
    icon: <Package size={24} />,
  },
  {
    href: '/kabadiwala/create-lot/mixed',
    title: 'Mixed scrap',
    copy: 'Unsorted material. An aggregator buys and sorts it.',
    icon: <Boxes size={24} />,
  },
  {
    href: '/kabadiwala/create-lot/e-waste',
    title: 'E-waste',
    copy: 'Phones, boards, cables, batteries. Checked from a photo.',
    icon: <Cpu size={24} />,
  },
];

export function Sell() {
  const t = useT();
  return (
    <div className="page narrow">
      <PageHeader title={t('Sell scrap')} subtitle={t('What are you selling?')} back="/kabadiwala/home" />
      <div className="choice-list">
        {kinds.map((kind) => (
          <Link key={kind.href} href={kind.href} className="choice">
            <span className="choice-icon" aria-hidden>
              {kind.icon}
            </span>
            <span className="grow">
              <b>{t(kind.title)}</b>
              <span className="muted">{t(kind.copy)}</span>
            </span>
            <ChevronRight size={20} aria-hidden />
          </Link>
        ))}
      </div>
    </div>
  );
}

type Kind = 'single' | 'mixed' | 'e-waste';

export function SellForm() {
  const t = useT();
  const router = useRouter();
  const profile = useProfile();
  const kind = (usePathname().replace(/\/$/, '').split('/').pop() ?? 'single') as Kind;
  const [category, setCategory] = useState<string>('paper');
  const [hint, setHint] = useState(ewasteKinds[0]!.label);
  const [name, setName] = useState(kind === 'mixed' ? 'Mixed scrap' : '');
  const [weightKg, setWeightKg] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [photo, setPhoto] = useState<File | null>(null);
  const [ownPrice, setOwnPrice] = useState(false);
  const [buyPrice, setBuyPrice] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [priceUnit, setPriceUnit] = useState<PriceUnit>('per_kg');
  const { busy, error, run } = useAction();

  const title = kind === 'single' ? 'One material' : kind === 'mixed' ? 'Mixed scrap' : 'E-waste';

  async function submit() {
    const body = new FormData();
    if (photo) body.set('photo', photo);
    if (profile.geo) body.set('geo', JSON.stringify(profile.geo));
    body.set('quantity', quantity || '1');
    if (kind === 'e-waste') {
      const chosen = ewasteKinds.find((k) => k.label === hint);
      body.set('category', chosen?.category ?? 'other');
      if (weightKg) body.set('weight', weightKg);
      const result = await run(() => api.createEwasteListing(body));
      if (result) router.push(`/kabadiwala/lots/success?id=${result.listingId}`);
      return;
    }
    body.set('category', kind === 'mixed' ? 'mixed' : category);
    body.set('name', name.trim() || (kind === 'mixed' ? 'Mixed scrap' : categoryLabel(category)));
    body.set('weight', weightKg);
    if (ownPrice) {
      body.set('buyPrice', buyPrice);
      body.set('sellPrice', sellPrice);
      body.set('priceUnit', priceUnit);
    }
    const listing = await run(() => api.createKnownListing(body));
    if (listing) router.push(`/kabadiwala/lots/success?id=${listing.id}`);
  }

  return (
    <div className="page narrow">
      <PageHeader title={t(title)} back="/kabadiwala/create-lot" />
      <Card>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {kind === 'single' && (
            <Field label={t('Material')}>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {knownCategories.map((c) => (
                  <option key={c} value={c}>
                    {t(categoryLabel(c))}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {kind === 'e-waste' ? (
            <Field label={t('What is it?')} hint={t('The photo check decides the final category.')}>
              <div className="chips">
                {ewasteKinds.map((k) => (
                  <button
                    key={k.label}
                    type="button"
                    className={`chip${hint === k.label ? ' active' : ''}`}
                    aria-pressed={hint === k.label}
                    onClick={() => setHint(k.label)}
                  >
                    {t(k.label)}
                  </button>
                ))}
              </div>
            </Field>
          ) : (
            <Field label={t('Description')} hint={t('e.g. Old newspapers, bundled')}>
              <input maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <div className="grid-2">
            <Field label={kind === 'e-waste' ? t('Weight in kg (optional)') : t('Weight in kg')}>
              <input
                type="number"
                inputMode="decimal"
                min={kind === 'e-waste' ? 0 : 0.1}
                step="0.1"
                required={kind !== 'e-waste'}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
              />
            </Field>
            <Field label={t('Pieces')}>
              <input
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
          </div>
          <PhotoInput file={photo} onChange={setPhoto} required={kind === 'e-waste'} />
          {kind === 'e-waste' ? (
            <Notice>
              {t('We identify the item from the photo and a QC operator confirms the price before it goes on sale.')}
            </Notice>
          ) : (
            <>
              <label className="check">
                <input type="checkbox" checked={ownPrice} onChange={(e) => setOwnPrice(e.target.checked)} />
                {t('Set my own price instead of today’s market rate')}
              </label>
              {ownPrice && <PriceFields {...{ buyPrice, setBuyPrice, sellPrice, setSellPrice, priceUnit, setPriceUnit }} />}
            </>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <Button
            type="submit"
            busy={busy}
            full
            disabled={kind === 'e-waste' ? !photo : !weightKg || (ownPrice && (!buyPrice || !sellPrice))}
          >
            {busy && kind === 'e-waste' ? t('Checking photo…') : t('List lot')}
          </Button>
        </form>
      </Card>
    </div>
  );
}

/** Rate fields: aggregators pay the buy rate, recyclers the sell rate. */
export function PriceFields({
  buyPrice,
  setBuyPrice,
  sellPrice,
  setSellPrice,
  priceUnit,
  setPriceUnit,
}: {
  buyPrice: string;
  setBuyPrice: (v: string) => void;
  sellPrice: string;
  setSellPrice: (v: string) => void;
  priceUnit: PriceUnit;
  setPriceUnit: (v: PriceUnit) => void;
}) {
  const t = useT();
  return (
    <div className="grid-3">
      <Field label={t('Rate for aggregators (₹)')}>
        <input type="number" inputMode="decimal" min={0} step="0.5" required value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} />
      </Field>
      <Field label={t('Rate for recyclers (₹)')}>
        <input type="number" inputMode="decimal" min={0} step="0.5" required value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} />
      </Field>
      <Field label={t('Per')}>
        <select value={priceUnit} onChange={(e) => setPriceUnit(e.target.value as PriceUnit)}>
          <option value="per_kg">{t('kg')}</option>
          <option value="per_piece">{t('piece')}</option>
          <option value="per_lot">{t('whole lot')}</option>
        </select>
      </Field>
    </div>
  );
}
