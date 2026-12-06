import { bn } from './bn';
import { hi } from './hi';

export type Lang = 'en' | 'hi' | 'bn';

export const LANGUAGES: { code: Lang; label: string; native: string }[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', label: 'Bengali', native: 'বাংলা' },
];

const DICTS: Record<Exclude<Lang, 'en'>, Record<string, string>> = { hi, bn };

/** English text is the key; anything without a translation stays in English. */
export function translate(lang: Lang, text: string): string {
  if (lang === 'en' || !text) return text;
  return DICTS[lang][text] ?? text;
}
