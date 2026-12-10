/**
 * The designated LOTUS icon (orange circle with the white lotus pictorial mark),
 * supplied by SPS on 10 Dec 2026. Used for the Admin Panel logo and the
 * Website OFF / Maintenance screen. Source file: public/brand/lotus-admin-icon-*.png
 */
export default function LotusAdminIcon({ className, size = 512 }: { className?: string; size?: 192 | 512 }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/brand/lotus-admin-icon-${size}.png`} alt="LOTUS" className={className} width={size} height={size} decoding="async" />
  );
}
