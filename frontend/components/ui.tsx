'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { ArrowLeft, ImageOff, LoaderCircle, Recycle, RotateCw, X } from 'lucide-react';
import { useT } from '@/lib/language';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  busy?: boolean;
  full?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  busy = false,
  full = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`btn btn-${variant} btn-${size}${full ? ' btn-full' : ''} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy && <LoaderCircle className="spin" size={16} aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`btn btn-${variant} btn-${size}`}>
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  back?: string;
}) {
  const t = useT();
  return (
    <header className="page-header">
      <div className="page-header-text">
        {back && (
          <Link href={back} className="back-link">
            <ArrowLeft size={16} aria-hidden /> {t('Back')}
          </Link>
        )}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function Card({
  children,
  className = '',
  title,
  action,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({
  title,
  copy,
  action,
  icon,
}: {
  title: string;
  copy?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon" aria-hidden>
        {icon ?? <Recycle size={28} />}
      </span>
      <h3>{title}</h3>
      {copy && <p>{copy}</p>}
      {action}
    </div>
  );
}

export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

export function Notice({
  tone = 'info',
  children,
  action,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div>{children}</div>
      {action}
    </div>
  );
}

/** Shows a skeleton while loading, an error with retry, or the content. */
export function Loadable({
  loading,
  error,
  reload,
  hasData,
  children,
}: {
  loading: boolean;
  error: string | null;
  reload: () => void;
  hasData: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  if (error && !hasData)
    return (
      <Notice
        tone="error"
        action={
          <Button variant="secondary" size="sm" onClick={reload}>
            <RotateCw size={15} aria-hidden /> {t('Try again')}
          </Button>
        }
      >
        {error}
      </Notice>
    );
  if (loading && !hasData) return <Skeleton />;
  return <>{children}</>;
}

const tones: Record<string, 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'muted'> = {
  draft: 'neutral',
  qc_pending: 'warning',
  priced: 'info',
  listed: 'info',
  assigned: 'warning',
  sold: 'success',
  cancelled: 'muted',
  offered: 'warning',
  locked: 'info',
  completed: 'success',
  holding: 'neutral',
  listed_to_recycler: 'info',
  pending: 'warning',
  in_progress: 'info',
  complete: 'success',
  verified: 'success',
  rejected: 'danger',
};
const statusText: Record<string, string> = {
  qc_pending: 'Awaiting QC',
  priced: 'Pricing',
  listed: 'In shop',
  assigned: 'Reserved',
  offered: 'Offer pending',
  locked: 'Agreed',
  listed_to_recycler: 'In shop',
  in_progress: 'In progress',
  pending: 'Pending',
};

export function Status({ status, label }: { status: string; label?: string }) {
  const t = useT();
  const text = label ?? statusText[status] ?? status.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  return <span className={`pill pill-${tones[status] ?? 'neutral'}`}>{t(text)}</span>;
}

export function Stat({
  label,
  value,
  hint,
  icon,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  href?: string;
}) {
  const body = (
    <>
      {icon && (
        <span className="stat-icon" aria-hidden>
          {icon}
        </span>
      )}
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{hint}</span>}
    </>
  );
  return href ? (
    <Link href={href} className="stat stat-link">
      {body}
    </Link>
  ) : (
    <div className="stat">{body}</div>
  );
}

/** A square photo, or a placeholder. `fluid` lets CSS size it (e.g. shop cards). */
export function Thumb({ src, alt, size = 64, fluid = false }: { src?: string; alt: string; size?: number; fluid?: boolean }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className={`thumb${fluid ? ' thumb-fluid' : ''}`} src={src} alt={alt} width={size} height={size} />
  ) : (
    <span className={`thumb thumb-empty${fluid ? ' thumb-fluid' : ''}`} style={fluid ? undefined : { width: size, height: size }} aria-hidden>
      <ImageOff size={Math.round(size / 3)} />
    </span>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className={options.length > 3 ? 'segmented many' : 'segmented'} role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? 'active' : ''}
          onClick={() => onChange(option.value)}
        >
          <span className="segment-label">{option.label}</span>
          {option.count !== undefined && <span className="count">{option.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** An accessible modal sheet: bottom sheet on phones, centred dialog on desktop. */
export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const t = useT();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
      previous?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal${wide ? ' modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={panel}
      >
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" aria-label={t('Close')} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
