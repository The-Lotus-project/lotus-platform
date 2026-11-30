'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import TermsModal, { type TermsSection } from './TermsModal';

type Ctx = { openTerms: (section?: TermsSection) => void };

const TermsContext = createContext<Ctx>({ openTerms: () => {} });

export function useTerms() {
  return useContext(TermsContext);
}

export default function TermsProvider({ children }: { children: ReactNode }) {
  const [section, setSection] = useState<TermsSection | null>(null);
  const openTerms = useCallback((s: TermsSection = 'terms') => setSection(s), []);

  return (
    <TermsContext.Provider value={{ openTerms }}>
      {children}
      {section && <TermsModal initialSection={section} onClose={() => setSection(null)} />}
    </TermsContext.Provider>
  );
}

/** A text button that opens the Terms & Privacy Policy window. */
export function TermsLink({
  children,
  section = 'terms',
  className = 'text-link',
}: {
  children: ReactNode;
  section?: TermsSection;
  className?: string;
}) {
  const { openTerms } = useTerms();
  return (
    <button type="button" className={className} onClick={() => openTerms(section)}>
      {children}
    </button>
  );
}
