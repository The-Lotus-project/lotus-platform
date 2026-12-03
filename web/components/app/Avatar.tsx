import Link from 'next/link';
import type { ProfileSummary } from '@/lib/lotus';
import styles from './shell.module.css';

/** Round profile photo; falls back to the member's initials. Links to their profile unless `link={false}`. */
export default function Avatar({
  user,
  size = 48,
  link = true,
  ring = false,
}: {
  user: Pick<ProfileSummary, 'username' | 'fullName' | 'avatarUrl'>;
  size?: number;
  link?: boolean;
  ring?: boolean;
}) {
  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  const body = user.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.avatarUrl} alt={user.fullName} className={styles.avatarImg} />
  ) : (
    <span className={styles.avatarInitials} style={{ fontSize: size * 0.38 }}>
      {initials || '?'}
    </span>
  );
  const style = { width: size, height: size };
  const cls = `${styles.avatar} ${ring ? styles.avatarRing : ''}`;
  return link ? (
    <Link href={`/profile/${user.username}`} className={cls} style={style} aria-label={`${user.fullName}'s profile`}>
      {body}
    </Link>
  ) : (
    <span className={cls} style={style}>
      {body}
    </span>
  );
}
