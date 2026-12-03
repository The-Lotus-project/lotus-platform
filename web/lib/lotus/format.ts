/** "2 hours ago", "just now", "3 days ago", or a date for older items. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const units: [number, string][] = [
    [60, 'minute'],
    [3600, 'hour'],
    [86400, 'day'],
    [604800, 'week'],
  ];
  if (s < 60 * 60) return plural(Math.round(s / units[0][0]), units[0][1]);
  if (s < 86400) return plural(Math.round(s / units[1][0]), units[1][1]);
  if (s < 604800) return plural(Math.round(s / units[2][0]), units[2][1]);
  if (s < 2_592_000) return plural(Math.round(s / units[3][0]), units[3][1]);
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;

/** 1200 → "1.2K", 25300 → "25.3K". */
export function compactNumber(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 1).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}
