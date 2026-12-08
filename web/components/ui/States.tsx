'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useT } from '@/components/app/Preferences';
import styles from './ui.module.css';

/** Title block at the top of a section page. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  const t = useT();
  return (
    <header className={`${styles.card} ${styles.pageHead}`}>
      <div className={styles.pageHeadText}>
        {eyebrow && <span className={styles.eyebrow}>{t(eyebrow)}</span>}
        <h1 className={styles.title}>{t(title)}</h1>
        {subtitle && <p className={styles.subtitle}>{typeof subtitle === 'string' ? t(subtitle) : subtitle}</p>}
      </div>
      {actions && <div className={styles.row}>{actions}</div>}
    </header>
  );
}

export function Loading({ label = 'Loading', lines = 6 }: { label?: string; lines?: number }) {
  return (
    <div className={styles.skeleton} aria-busy="true" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: ReactNode;
  action?: { label: string; href?: string; onClick?: () => void };
}) {
  return (
    <div className={styles.state}>
      {icon && (
        <span className={styles.stateIcon} aria-hidden>
          {icon}
        </span>
      )}
      <p className={styles.stateTitle}>{title}</p>
      {text && <p>{text}</p>}
      {action &&
        (action.href ? (
          <Link href={action.href} className={styles.btn}>
            {action.label}
          </Link>
        ) : (
          <button type="button" className={styles.btn} onClick={action.onClick}>
            {action.label}
          </button>
        ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={styles.state} role="alert">
      <p className={styles.stateTitle}>Something went wrong</p>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className={styles.btnGhost} onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | 'error' | 'ok'; icon?: ReactNode; children: ReactNode }) {
  const cls = tone === 'error' ? styles.noticeError : tone === 'ok' ? styles.noticeOk : '';
  return (
    <div className={`${styles.notice} ${cls}`} role={tone === 'error' ? 'alert' : 'status'}>
      {icon}
      <div>{children}</div>
    </div>
  );
}
