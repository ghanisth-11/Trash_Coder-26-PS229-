'use client';

import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button, ButtonLink, Card, Notice, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { humanize, inr, unitLabel } from '@/lib/format';
import { categoryLabel } from '@/lib/materials';
import { useT } from '@/lib/language';
import type { ScanResult } from '@/lib/types';
import { useAction } from '@/lib/use-data';
import { PhotoInput } from './photo-input';

export function Scan() {
  const t = useT();
  const [photo, setPhoto] = useState<File | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const { busy, error, run } = useAction();

  return (
    <div className="page narrow">
      <PageHeader
        title={t('Scan material')}
        subtitle={t('Take a photo to identify the material and see an estimated rate. Nothing is listed.')}
        back="/kabadiwala/home"
      />
      <Card>
        <div className="stack">
          <PhotoInput
            file={photo}
            onChange={(file) => {
              setPhoto(file);
              setResult(null);
            }}
            required
          />
          {error && <Notice tone="error">{error}</Notice>}
          <Button
            full
            busy={busy}
            disabled={!photo}
            onClick={async () => {
              if (!photo) return;
              const next = await run(() => api.scanMaterial(photo));
              if (next) setResult(next);
            }}
          >
            <ScanLine size={17} aria-hidden /> {busy ? t('Checking photo…') : t('Identify')}
          </Button>
        </div>
      </Card>
      {result && (
        <Card title={result.detection.name}>
          <dl className="facts">
            <div>
              <dt>{t('Category')}</dt>
              <dd>{t(categoryLabel(result.detection.category))}</dd>
            </div>
            <div>
              <dt>{t('Type')}</dt>
              <dd>{humanize(result.detection.subType || '—')}</dd>
            </div>
            <div>
              <dt>{t('Condition')}</dt>
              <dd>{t(humanize(result.detection.condition))}</dd>
            </div>
            <div>
              <dt>{t('Confidence')}</dt>
              <dd>{t(humanize(result.detection.confidence))}</dd>
            </div>
          </dl>
          <p>{result.description}</p>
          <div className="lot-price">
            <span className="muted small">{t('Estimated rate an aggregator pays')}</span>
            <b>
              {inr(result.price.buyPrice)} / {t(unitLabel(result.price.priceUnit))}
            </b>
          </div>
          {result.price.priceNote && <p className="muted small">{result.price.priceNote}</p>}
          {result.detection.needsOperatorQC && (
            <Notice>{t('This material needs a QC check before sale. The final price may differ.')}</Notice>
          )}
          <ButtonLink
            href={result.detection.isEwaste ? '/kabadiwala/create-lot/e-waste' : '/kabadiwala/create-lot/single'}
          >
            {t('Sell this')}
          </ButtonLink>
        </Card>
      )}
    </div>
  );
}
