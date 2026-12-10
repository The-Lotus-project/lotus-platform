'use client';

import Link from 'next/link';
import { useT } from '@/components/app/Preferences';
import { PageHeader } from '@/components/ui/States';
import ui from '@/components/ui/ui.module.css';
import { useTerms } from '@/components/TermsProvider';
import {
  ABOUT_AFTER,
  ABOUT_BEFORE,
  ABOUT_COMMITMENT,
  ABOUT_COMMITMENT_TITLE,
  ABOUT_MOTTO,
  ABOUT_NAME,
  ABOUT_NOTE,
  ABOUT_PHILOSOPHY,
  ABOUT_PHILOSOPHY_CLOSING,
  ABOUT_PHILOSOPHY_FLOW,
  ABOUT_PILLARS_LINE,
  ABOUT_TAGLINE,
  type AboutBlock,
  type AboutSection,
} from './aboutContent';
import settings from './settings.module.css';
import styles from './about.module.css';

/** "Term: description" shows the term in bold; anything else is shown as written. */
function Item({ text }: { text: string }) {
  const at = text.indexOf(': ');
  if (at < 0) return <li>{text}</li>;
  return (
    <li>
      <b>{text.slice(0, at)}:</b> {text.slice(at + 2)}
    </li>
  );
}

function Blocks({ blocks }: { blocks: AboutBlock[] }) {
  return (
    <>
      {blocks.map((b, i) =>
        'p' in b ? (
          <p key={i}>{b.p}</p>
        ) : (
          <ul key={i} className={styles.list}>
            {b.list.map((x) => (
              <Item key={x} text={x} />
            ))}
          </ul>
        ),
      )}
    </>
  );
}

function Section({ n, id, title, children }: { n: number; id: string; title: string; children: React.ReactNode }) {
  return (
    <section className={`${ui.card} ${styles.section}`} aria-labelledby={`about-${id}`}>
      <h2 id={`about-${id}`} className={styles.heading}>
        <span className={styles.num} aria-hidden>
          {n}
        </span>
        <span>{title}</span>
      </h2>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

const plain = (s: AboutSection, n: number) => (
  <Section key={s.id} n={n} id={s.id} title={s.title}>
    <Blocks blocks={s.blocks} />
  </Section>
);

/** About LOTUS: the full introduction and philosophy, in the LOTUS team's own words (aboutContent.ts). */
export default function AboutView() {
  const t = useT();
  const { openTerms } = useTerms();
  const afterStart = ABOUT_BEFORE.length + 2;
  return (
    <div className={`${ui.page} ${styles.about}`}>
      <Link href="/settings" className={settings.back}>
        ← {t('Settings')}
      </Link>
      <PageHeader eyebrow="Settings" title="About LOTUS" />

      <section className={`${ui.card} ${styles.hero}`} aria-label={`${ABOUT_NAME} – ${ABOUT_TAGLINE}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/lotus-combo-mark.png" alt={ABOUT_NAME} className={styles.logo} width={600} height={774} />
        <p className={styles.tagline}>{ABOUT_TAGLINE}</p>
        <p className={styles.pillarsLine}>{ABOUT_PILLARS_LINE}</p>
        <p className={styles.motto}>“{ABOUT_MOTTO}”</p>
      </section>

      {ABOUT_BEFORE.map((s, i) => plain(s, i + 1))}

      <Section n={ABOUT_BEFORE.length + 1} id="philosophy" title="The Philosophy of LOTUS">
        <p className={styles.flow}>{ABOUT_PHILOSOPHY_FLOW}</p>
        <div className={styles.pillars}>
          {ABOUT_PHILOSOPHY.map((p) => (
            <div key={p.word} className={styles.pillar}>
              <h3>
                <b>{p.word}</b>
                <span>{p.subtitle}</span>
              </h3>
              {p.text.map((x) => (
                <p key={x}>{x}</p>
              ))}
            </div>
          ))}
        </div>
        <p>{ABOUT_PHILOSOPHY_CLOSING}</p>
      </Section>

      {ABOUT_AFTER.map((s, i) => plain(s, afterStart + i))}

      <section className={`${ui.card} ${styles.commitment}`} aria-labelledby="about-commitment">
        <h2 id="about-commitment" className={styles.heading}>
          <span className={styles.num} aria-hidden>
            {afterStart + ABOUT_AFTER.length}
          </span>
          <span>{ABOUT_COMMITMENT_TITLE}</span>
        </h2>
        <blockquote className={styles.quote}>
          {ABOUT_COMMITMENT.map((x, i) => (
            <p key={x}>
              {i === 0 && '“'}
              {x}
              {i === ABOUT_COMMITMENT.length - 1 && '”'}
            </p>
          ))}
        </blockquote>
        <div className={styles.signoff}>
          <p className={styles.signName}>
            {ABOUT_NAME} — {ABOUT_TAGLINE}
          </p>
          <p className={styles.pillarsLine}>{ABOUT_PILLARS_LINE}</p>
          <p className={styles.mottoSmall}>{ABOUT_MOTTO}</p>
        </div>
      </section>

      <p className={styles.note}>
        <b>Note:</b> {ABOUT_NOTE}
      </p>

      <div className={`${ui.row} ${styles.actions}`}>
        <button type="button" className={ui.btnGhost} onClick={() => openTerms('terms')}>
          {t('Terms & User Policy')}
        </button>
        <button type="button" className={ui.btnGhost} onClick={() => openTerms('privacy')}>
          {t('Terms & Privacy of LOTUS')}
        </button>
        <Link href="/feedback" className={ui.btn}>
          {t('Contact us through Feedback')}
        </Link>
      </div>
    </div>
  );
}
