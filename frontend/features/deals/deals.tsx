'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Handshake, Send, X } from 'lucide-react';
import { Button, EmptyState, Loadable, Modal, Notice, PageHeader, Segmented, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { inr, newestFirst, timeAgo, weight } from '@/lib/format';
import { categoryLabel } from '@/lib/materials';
import { useT } from '@/lib/language';
import { useProfile } from '@/lib/session';
import type { ChatMessage, Deal } from '@/lib/types';
import { useAction, useData } from '@/lib/use-data';

type Tab = 'todo' | 'active' | 'closed';

/** What the signed-in user can do on a deal next. */
function nextStep(deal: Deal): { mine: boolean; text: string } {
  if (deal.status === 'offered') {
    if (deal.side === 'seller' && !deal.sellerApproved) return { mine: true, text: 'Accept or decline this offer' };
    if (deal.side === 'buyer' && deal.sellerApproved) return { mine: true, text: 'Reserved for you. Accept to lock it in' };
    return {
      mine: false,
      text: deal.side === 'buyer' ? 'Waiting for the seller to answer' : 'Waiting for the buyer to accept',
    };
  }
  if (deal.status === 'locked')
    return deal.confirmedByMe
      ? { mine: false, text: 'Waiting for the other side to confirm the handover' }
      : deal.side === 'buyer'
        ? { mine: true, text: 'Collect the material, then confirm you received it' }
        : { mine: true, text: 'Hand over the material, then confirm' };
  if (deal.status === 'completed') return { mine: false, text: 'Completed and recorded in the ledger' };
  return { mine: false, text: 'Cancelled' };
}

const tabOf = (deal: Deal): Tab =>
  deal.status === 'completed' || deal.status === 'cancelled' ? 'closed' : nextStep(deal).mine ? 'todo' : 'active';

export function Deals() {
  const t = useT();
  const seller = useProfile().role === 'kabadiwala';
  const { data, error, loading, reload, setData } = useData(() => api.deals().then((p) => newestFirst(p.items)));
  const [tab, setTab] = useState<Tab | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const count = (which: Tab) => data?.filter((d) => tabOf(d) === which).length ?? 0;
  const current: Tab = tab ?? (data && count('todo') === 0 ? 'active' : 'todo');
  const deals = data?.filter((d) => tabOf(d) === current) ?? [];
  const open = data?.find((d) => d.id === openId) ?? null;

  return (
    <div className="page">
      <PageHeader title={seller ? t('Deals') : t('Orders')} subtitle={t('Offers, reservations and handovers with your buyers and sellers.')} />
      <Segmented
        label={t('Deals')}
        value={current}
        onChange={setTab}
        options={[
          { value: 'todo', label: t('Needs you'), count: count('todo') },
          { value: 'active', label: t('In progress'), count: count('active') },
          { value: 'closed', label: t('Closed'), count: count('closed') },
        ]}
      />
      <Loadable loading={loading} error={error} reload={reload} hasData={!!data}>
        {deals.length === 0 ? (
          <EmptyState icon={<Handshake size={28} />} title={current === 'todo' ? t('Nothing needs you right now') : t('No deals here')} />
        ) : (
          <ul className="list card">
            {deals.map((deal) => (
              <li key={deal.id}>
                <button type="button" className="list-row list-button" onClick={() => setOpenId(deal.id)}>
                  <div className="grow">
                    <b>{deal.summary?.name ?? t('Lot')}</b>
                    <span className="muted small">
                      {deal.side === 'seller' ? t('Buyer') : t('Seller')}: {deal.counterpartyName ?? '—'} · {timeAgo(deal.createdAt)}
                    </span>
                    <span className="small">{t(nextStep(deal).text)}</span>
                  </div>
                  <div className="end">
                    <Status status={deal.status} />
                    <b>{inr(deal.agreedPrice)}</b>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Loadable>
      <DealDetail
        deal={open}
        onClose={() => setOpenId(null)}
        onChange={(next) => setData((items) => items?.map((d) => (d.id === next.id ? next : d)) ?? null)}
      />
    </div>
  );
}

function DealDetail({ deal, onClose, onChange }: { deal: Deal | null; onClose: () => void; onChange: (deal: Deal) => void }) {
  const t = useT();
  const { busy, error, run, setError } = useAction();
  useEffect(() => {
    setError(null);
  }, [deal?.id, setError]);
  if (!deal) return null;
  const step = nextStep(deal);
  const act = async (action: (id: string) => Promise<Deal>) => {
    const next = await run(() => action(deal.id));
    // The API returns the raw deal; re-read it for names and my side.
    if (next) onChange(await api.deal(deal.id).catch(() => ({ ...deal, ...next })));
  };
  const canAccept = deal.status === 'offered' && step.mine;
  const canDecline = deal.status === 'offered';

  return (
    <Modal open title={deal.summary?.name ?? t('Deal')} onClose={onClose} wide>
      <div className="deal">
        <div className="stack">
          <div className="row between">
            <Status status={deal.status} />
            <b className="deal-price">{inr(deal.agreedPrice)}</b>
          </div>
          {deal.askingPrice !== undefined && deal.askingPrice !== deal.agreedPrice && (
            <p className="muted small">
              {t('Asking price')}: {inr(deal.askingPrice)}
            </p>
          )}
          <dl className="facts">
            <div>
              <dt>{t('Seller')}</dt>
              <dd>{deal.sellerName}</dd>
            </div>
            <div>
              <dt>{t('Buyer')}</dt>
              <dd>{deal.buyerName}</dd>
            </div>
            {deal.summary && (
              <>
                <div>
                  <dt>{t('Material')}</dt>
                  <dd>{t(categoryLabel(deal.summary.category))}</dd>
                </div>
                <div>
                  <dt>{t('Weight')}</dt>
                  <dd>{weight(deal.summary.weight)}</dd>
                </div>
              </>
            )}
          </dl>
          <Notice tone={step.mine ? 'warning' : 'info'}>{t(step.text)}</Notice>
          {deal.status === 'locked' && (
            <p className="muted small">
              {t('Both sides confirm the handover. Payment is settled between you; the ledger records it.')} (
              {deal.confirmations.length}/2)
            </p>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="row">
            {canAccept && (
              <Button busy={busy} onClick={() => void act(api.acceptDeal)}>
                <Handshake size={16} aria-hidden /> {t('Accept')}
              </Button>
            )}
            {canDecline && (
              <Button variant="secondary" busy={busy} onClick={() => void act(api.declineDeal)}>
                <X size={16} aria-hidden /> {deal.side === 'buyer' && !deal.sellerApproved ? t('Withdraw offer') : t('Decline')}
              </Button>
            )}
            {deal.status === 'locked' && !deal.confirmedByMe && (
              <Button busy={busy} onClick={() => void act(api.confirmHandover)}>
                <CheckCircle2 size={16} aria-hidden /> {deal.side === 'buyer' ? t('I received it') : t('I handed it over')}
              </Button>
            )}
          </div>
        </div>
        {deal.status !== 'cancelled' && <Chat dealId={deal.id} />}
      </div>
    </Modal>
  );
}

function Chat({ dealId }: { dealId: string }) {
  const t = useT();
  const profile = useProfile();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const { data, error, setData, reload } = useData(() => api.chat(dealId).then((p) => p.items), [dealId]);
  const send = useAction();
  const messages = [...(data ?? [])].sort((a, b) => a.ts.localeCompare(b.ts));

  useEffect(() => {
    const timer = window.setInterval(() => void reload(), 10000);
    return () => window.clearInterval(timer);
  }, [reload]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length]);

  return (
    <section className="chat" aria-label={t('Chat')}>
      <h3>{t('Chat')}</h3>
      <div className="chat-log">
        {error && <p className="field-error">{error}</p>}
        {messages.length === 0 && !error && <p className="muted small">{t('Agree on a time and place for the handover.')}</p>}
        {messages.map((m: ChatMessage) => (
          <div key={m.id} className={`bubble${m.senderId === profile.id ? ' mine' : ''}`}>
            <span>{m.text}</span>
            <time className="muted">{timeAgo(m.ts)}</time>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="chat-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const body = text.trim();
          if (!body) return;
          const sent = await send.run(() => api.sendChat(dealId, body));
          if (sent) {
            setText('');
            setData((items) => [...(items ?? []), sent]);
          }
        }}
      >
        <input
          aria-label={t('Message')}
          placeholder={t('Write a message')}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="icon-btn" aria-label={t('Send')} disabled={send.busy || !text.trim()}>
          <Send size={18} />
        </button>
      </form>
      {send.error && <p className="field-error">{send.error}</p>}
    </section>
  );
}
