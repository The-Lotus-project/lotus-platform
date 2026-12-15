'use client';

import { useEffect, useRef, useState } from 'react';
import { TERMS, TERMS_META, type TermsBlock } from '@/content/terms';
import { Close } from './Icons';

export type TermsSection = 'terms' | 'privacy' | 'general';

const TABS: { id: TermsSection; label: string; part: string }[] = [
  { id: 'terms', label: 'Terms of Service', part: 'PART 1: TERMS OF SERVICE' },
  { id: 'privacy', label: 'Privacy Policy', part: 'PART 2: PRIVACY POLICY' },
  { id: 'general', label: 'General Provisions', part: 'PART 3: GENERAL PROVISIONS' },
];

const partId = (text: string) => `terms-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

function Block({ block }: { block: TermsBlock }) {
  switch (block.type) {
    case 'part':
      return (
        <h2 className="terms-part" id={partId(block.text)}>
          {block.text}
        </h2>
      );
    case 'section':
      return <h3 className="terms-section">{block.text}</h3>;
    case 'sub':
      return <h4 className="terms-sub">{block.text}</h4>;
    case 'motto':
      return <p className="terms-motto">{block.text}</p>;
    case 'signoff':
      return <p className="terms-signoff">{block.text}</p>;
    case 'list':
      return (
        <ul className="terms-list">
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );
    default:
      return <p className="terms-p">{block.text}</p>;
  }
}

export default function TermsModal({
  initialSection,
  onClose,
}: {
  initialSection: TermsSection;
  onClose: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState<TermsSection>(initialSection);

  const jump = (id: TermsSection, smooth = true) => {
    const tab = TABS.find((t) => t.id === id)!;
    const el = document.getElementById(partId(tab.part));
    const body = bodyRef.current;
    if (el && body) {
      body.scrollTo({ top: el.offsetTop - body.offsetTop - 8, behavior: smooth ? 'smooth' : 'auto' });
    }
    setActive(id);
  };

  useEffect(() => {
    closeRef.current?.focus();
    if (initialSection !== 'terms') jump(initialSection, false);
    else bodyRef.current?.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Highlight the tab for the part currently being read.
  const onScroll = () => {
    const body = bodyRef.current;
    if (!body) return;
    let current: TermsSection = 'terms';
    for (const t of TABS) {
      const el = document.getElementById(partId(t.part));
      if (el && el.offsetTop - body.offsetTop - 40 <= body.scrollTop) current = t.id;
    }
    setActive(current);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="terms-title">
        <header className="modal-head">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/lotus-logo-mark.png" alt="LOTUS logo" className="modal-logo" width={256} height={256} />
          <div className="modal-titles">
            <p className="modal-brand">LOTUS</p>
            <h1 id="terms-title">{TERMS_META.title}</h1>
            <p className="modal-meta">
              {TERMS_META.tagline} · Effective Date: {TERMS_META.effectiveDate} · Last Updated:{' '}
              {TERMS_META.lastUpdated}
            </p>
          </div>
          <button ref={closeRef} type="button" className="modal-close" onClick={onClose} aria-label="Close">
            <Close />
          </button>
        </header>

        <nav className="modal-tabs" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={active === t.id ? 'tab active' : 'tab'}
              onClick={() => jump(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="modal-body" ref={bodyRef} onScroll={onScroll}>
          {TERMS.map((b, i) => (
            <Block key={i} block={b} />
          ))}
        </div>

        <footer className="modal-foot">
          <button type="button" className="btn-primary btn-small" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
