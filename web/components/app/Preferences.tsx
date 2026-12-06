'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANGUAGES, translate, type Lang } from '@/lib/i18n';

type Theme = 'light' | 'dark';
type Prefs = {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** Translates fixed interface text (English is the key). Members' own content is never passed here. */
  t: (text: string) => string;
  theme: Theme;
  setTheme: (t: Theme) => void;
};

const THEME_KEY = 'lotus-theme';
const LANG_KEY = 'lotus-lang';

const Ctx = createContext<Prefs>({ lang: 'en', setLang: () => undefined, t: (s) => s, theme: 'light', setTheme: () => undefined });
export const usePrefs = () => useContext(Ctx);
/** Shorthand for components that only need the translator. */
export const useT = () => useContext(Ctx).t;

const read = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
};

/** Dark Mode and Language, saved in this browser (Settings → General Settings). */
export default function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light');
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    setThemeState(read(THEME_KEY, ['light', 'dark'] as const, 'light'));
    setLangState(read(LANG_KEY, LANGUAGES.map((l) => l.code), 'en'));
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* private mode: the choice lasts for this visit */
    }
  }, []);
  const t = useCallback((text: string) => translate(lang, text), [lang]);

  const value = useMemo(() => ({ lang, setLang, t, theme, setTheme }), [lang, setLang, t, theme, setTheme]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
