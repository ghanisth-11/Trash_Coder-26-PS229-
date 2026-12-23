'use client';

import { useState } from 'react';
import { ClipboardCheck, ScanLine } from 'lucide-react';
import { Button, Card, EmptyState, Field, Loadable, Modal, Notice, PageHeader, Status, Thumb } from '@/components/ui';
import { api } from '@/lib/api';
import { humanize, inr, lotTotal, newestFirst, timeAgo, unitLabel, weight } from '@/lib/format';
import { categoryLabel, conditions, shopCategories } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { Condition, Ticket } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

/** The QC queue for operators (and admins): claim a ticket, inspect, set the final lot price. */
export function QualityControl() {
  const t = useT();
  const profile = useProfile();
  const { data, error, loading, reload, setData } = useData(() => api.tickets().then((p) => newestFirst(p.items)));
  const [active, setActive] = useState<Ticket | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const claim = useAction();

  return (
    <div className="page">
      <PageHeader
        title={t('QC queue')}
        subtitle={t('E-waste and high-value lots wait here for a check and a final price before they reach the shop.')}
      />
      {done && <Notice tone="success">{`${done} ${t('is priced and listed.')}`}</Notice>}
      {claim.error && <Notice tone="error">{claim.error}</Notice>}
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {data && data.length === 0 ? (
          <EmptyState icon={<ClipboardCheck size={28} />} title={t('The queue is empty')} copy={t('New e-waste lots appear here.')} />
        ) : (
          <div className="cards">
            {data?.map((ticket) => {
              const lot = ticket.listing;
              const mine = ticket.operatorId === profile.id;
              return (
                <Card key={ticket.id}>
                  <div className="lot-top">
                    <Thumb src={lot?.photoUrl[0]} alt={lot?.name ?? ''} size={72} />
                    <div className="grow">
                      <b>{lot?.name ?? t('Lot')}</b>
                      <span className="muted small">
                        {t(categoryLabel(ticket.aiCategory))} · {lot ? weight(lot.weight) : ''} · {timeAgo(ticket.createdAt)}
                      </span>
                      <span className="muted small">
                        {lot?.aiFailed ? t('Photo check failed: review by hand') : `${t('AI confidence')}: ${t(humanize(ticket.aiConfidence || 'low'))}`}
                      </span>
                    </div>
                    <Status status={ticket.qcStatus} label={ticket.qcStatus === 'in_progress' ? (mine ? 'Claimed by you' : 'Claimed') : undefined} />
                  </div>
                  {lot?.aiDescription && <p className="small">{lot.aiDescription}</p>}
                  <div className="row end">
                    {ticket.qcStatus === 'pending' && !ticket.operatorId ? (
                      <Button
                        size="sm"
                        busy={claim.busy}
                        onClick={async () => {
                          const next = await claim.run(() => api.claimTicket(ticket.id));
                          if (next) {
                            const merged = { ...ticket, ...next, listing: ticket.listing };
                            setData((items) => items?.map((x) => (x.id === ticket.id ? merged : x)) ?? null);
                            setActive(merged);
                          }
                        }}
                      >
                        {t('Claim and review')}
                      </Button>
                    ) : (
                      (mine || profile.role === 'admin') && (
                        <Button size="sm" onClick={() => setActive(ticket)}>
                          <ScanLine size={16} aria-hidden /> {t('Review')}
                        </Button>
                      )
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </Loadable>
      <Review
        ticket={active}
        onClose={() => setActive(null)}
        onDone={(name) => {
          setActive(null);
          setDone(name);
          void reload();
        }}
      />
    </div>
  );
}

function Review({ ticket, onClose, onDone }: { ticket: Ticket | null; onClose: () => void; onDone: (name: string) => void }) {
  if (!ticket) return null;
  return <ReviewForm key={ticket.id} ticket={ticket} onClose={onClose} onDone={onDone} />;
}

function ReviewForm({ ticket, onClose, onDone }: { ticket: Ticket; onClose: () => void; onDone: (name: string) => void }) {
  const t = useT();
  const lot = ticket.listing;
  const suggested = lot ? lotTotal({ ...lot, finalPrice: null }) : 0;
  // A failed photo check leaves the placeholder name; the operator names the lot.
  const [name, setName] = useState(lot && !lot.aiFailed ? lot.name : '');
  const [category, setCategory] = useState(lot?.category || ticket.aiCategory || 'other');
  const [condition, setCondition] = useState<Condition>((lot?.condition as Condition) || 'unknown');
  const [finalPrice, setFinalPrice] = useState(suggested ? String(suggested) : '');
  const [qcNotes, setQcNotes] = useState('');
  const [useCase, setUseCase] = useState('');
  const { busy, error, run } = useAction();

  return (
    <Modal open title={lot?.name ?? t('Review')} onClose={onClose} wide>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          const done = await run(() =>
            api.completeTicket(ticket.id, {
              ...(name.trim() ? { name: name.trim() } : {}),
              category,
              condition,
              finalPrice: Number(finalPrice),
              qcNotes,
              useCase,
            }),
          );
          if (done) onDone(done.name);
        }}
      >
        {lot && (
          <div className="review-head">
            <Thumb src={lot.photoUrl[0]} alt={lot.name} size={160} />
            <dl className="facts">
              <div>
                <dt>{t('Weight')}</dt>
                <dd>{weight(lot.weight)}</dd>
              </div>
              <div>
                <dt>{t('Pieces')}</dt>
                <dd>{lot.quantity}</dd>
              </div>
              {!lot.aiFailed && (
                <div>
                  <dt>{t('AI rate')}</dt>
                  <dd>
                    {inr(lot.buyPrice)} / {t(unitLabel(lot.priceUnit))}
                  </dd>
                </div>
              )}
              {lot.keyComponents.length > 0 && (
                <div>
                  <dt>{t('Components')}</dt>
                  <dd>{lot.keyComponents.join(', ')}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
        {lot?.priceNote && <p className="muted small">{lot.priceNote}</p>}
        <Field label={t('Name buyers see')} hint={lot?.aiFailed ? t('The photo check could not identify it. Name what you see.') : undefined}>
          <input
            required={!!lot?.aiFailed}
            maxLength={160}
            placeholder={t('e.g. Laptop motherboards')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <div className="grid-2">
          <Field label={t('Category')}>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {[...new Set([category, ...shopCategories])].map((c) => (
                <option key={c} value={c}>
                  {t(categoryLabel(c))}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Condition')}>
            <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              {conditions.map((c) => (
                <option key={c} value={c}>
                  {t(humanize(c))}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t('Final price for the whole lot (₹)')} hint={suggested ? `${t('AI estimate')}: ${inr(suggested)}` : undefined}>
          <input type="number" inputMode="decimal" min={0} step="1" required value={finalPrice} onChange={(e) => setFinalPrice(e.target.value)} />
        </Field>
        <Field label={t('Best use')} hint={t('e.g. Copper recovery, refurbish, component harvest')}>
          <input maxLength={1000} value={useCase} onChange={(e) => setUseCase(e.target.value)} />
        </Field>
        <Field label={t('Notes')}>
          <textarea rows={3} maxLength={4000} value={qcNotes} onChange={(e) => setQcNotes(e.target.value)} />
        </Field>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" busy={busy} full disabled={finalPrice === ''}>
          {t('Approve and list')}
        </Button>
      </form>
    </Modal>
  );
}
