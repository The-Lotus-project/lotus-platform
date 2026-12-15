'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { canGoBack, parentPath, recordVisit } from '@/lib/backNav';
import { ArrowLeftIcon } from './AppIcons';
import { useT } from './Preferences';

/** Remembers each page visited in this tab so Back can step through them one at a time. */
export function useBackTrail() {
  const pathname = usePathname();
  useEffect(() => {
    recordVisit(`${window.location.pathname}${window.location.search}`);
  }, [pathname]);
}

/**
 * "← Back": one step back to the page you came from. With no earlier LOTUS page in this tab,
 * it opens the parent page (or `fallback`) instead of leaving LOTUS.
 */
export default function BackButton({ className, fallback = '/feed', iconOnly }: { className?: string; fallback?: string; iconOnly?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const back = () => {
    if (canGoBack()) router.back();
    else router.push(parentPath(pathname, fallback));
  };
  return (
    <button type="button" className={className} onClick={back} aria-label={t('Back')} title={t('Back')}>
      <ArrowLeftIcon />
      {!iconOnly && <span>{t('Back')}</span>}
    </button>
  );
}
