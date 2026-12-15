import type { ReactNode } from 'react';
import { Book, Sprout, Target, Users } from './Icons';

const FEATURES = [
  { Icon: Users, title: 'Connect', text: 'Connect with like-minded people' },
  { Icon: Book, title: 'Learn', text: 'Learn new knowledge from experts' },
  { Icon: Target, title: 'Practice', text: 'Practise daily with guided habits' },
  { Icon: Sprout, title: 'Grow', text: 'Grow and track your progress' },
];

/**
 * Shared two-column layout used by every screen:
 * brand hero on the left, the page's card on the right.
 */
export default function AuthShell({
  badge,
  title,
  subtitle,
  progress,
  children,
}: {
  badge: string;
  title: string;
  subtitle: string;
  progress: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="stage">
      <section className="hero" aria-label="About LOTUS">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/lotus-combo-mark.png" alt="LOTUS" className="hero-logo" width={600} height={774} />
        <p className="hero-brand-tagline">A Spiritual Social Media Platform</p>
        <p className="hero-tagline">
          A calm place to meet people, gain knowledge,
          <br />
          practise every day and grow into your best self.
        </p>
        <ul className="features">
          {FEATURES.map(({ Icon, title, text }) => (
            <li key={title} className="feature">
              <span className="feature-icon">
                <Icon />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{text}</small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="divider" aria-hidden />

      <div className="card-col">
      <div className="mobile-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/lotus-combo-mark.png" alt="LOTUS" width={600} height={774} />
        <p className="hero-brand-tagline">A Spiritual Social Media Platform</p>
      </div>
      <section className="card">
        <span className="badge">
          <i />
          {badge}
        </span>
        <h1 className="card-title">{title}</h1>
        <p className="card-subtitle">{subtitle}</p>
        {progress}
        {children}
      </section>
      </div>
    </main>
  );
}

/** Orange progress bar with labels. `steps` = 1 draws one full bar. */
export function Progress({
  steps = 1,
  current = 1,
  left,
  right,
}: {
  steps?: number;
  current?: number;
  left: string;
  right: string;
}) {
  return (
    <div className="progress">
      <div className="progress-bars">
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={i < current ? 'on' : ''} />
        ))}
      </div>
      <div className="progress-labels">
        <span>{left}</span>
        <b>{right}</b>
      </div>
    </div>
  );
}
