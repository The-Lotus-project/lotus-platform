'use client';

import Link from 'next/link';
import { useSession } from '@/components/app/SessionProvider';
import { useLoad } from '@/components/ui/useLoad';
import ui from '@/components/ui/ui.module.css';
import { TERMS_DETAILS } from '@/content/termsContact';
import panel from './panel.module.css';

const placeholder = (v: string) => /TO BE UPDATED/i.test(v);

function Row({ label, value, note, warn }: { label: string; value: React.ReactNode; note?: string; warn?: boolean }) {
  return (
    <div className={panel.settingRow}>
      <span>{label}</span>
      <span>
        {warn ? <span className={`${panel.pill} ${panel.pillOff}`}>Needs attention</span> : null} {value}
        {note && <small className={panel.rowNote}>{note}</small>}
      </span>
    </div>
  );
}

/**
 * Website Settings (section 7): what LOTUS is configured to do today, read from the
 * same places the website uses. Nothing here is a mock-up: values that live in the
 * Supabase or Vercel dashboards are named with where to change them.
 */
export default function SettingsView() {
  const { api } = useSession();
  const status = useLoad(() => api.getWebsiteStatus(), [api]);
  const captcha = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const providers = process.env.NEXT_PUBLIC_AUTH_PROVIDERS?.trim();

  return (
    <div className={panel.page}>
      <header className={panel.pageHead}>
        <div>
          <h1>Website Settings</h1>
          <p>General, registration, login, email, CAPTCHA, legal pages and contact details, as LOTUS uses them right now.</p>
        </div>
      </header>

      <section className={panel.card} aria-labelledby="general">
        <h2 id="general" className={panel.cardTitle}>
          General
        </h2>
        <div className={panel.settingRows}>
          <Row label="Website name" value="LOTUS" />
          <Row label="Description" value="A Spiritual Social Media Platform" note="Shown under the LOTUS logo on the Landing, Login and Sign-up pages and in search results." />
          <Row
            label="Main Website Switch"
            value={
              status.data ? (
                <span className={panel.status}>
                  <i className={`${panel.dot} ${status.data.online ? '' : panel.dotOff}`} aria-hidden /> {status.data.online ? 'ON' : 'OFF'}
                </span>
              ) : (
                '…'
              )
            }
            note="Turned on and off in section 14, Main Switch & Maintenance."
          />
        </div>
      </section>

      <section className={panel.card} aria-labelledby="access">
        <h2 id="access" className={panel.cardTitle}>
          Registration and login
        </h2>
        <div className={panel.settingRows}>
          <Row label="Registration" value="Open: anyone can sign up with email and password, then confirms their email address." />
          <Row label="Who can publish posts and reels" value="Approved Content Creators and administrators." note="Managed in Member Management → Creator Applications." />
          <Row label="Social sign-in" value={providers ? providers : 'Off (email and password only)'} note="Vercel environment variable NEXT_PUBLIC_AUTH_PROVIDERS, plus the provider in Supabase → Authentication → Providers." />
          <Row
            label="CAPTCHA (Cloudflare Turnstile)"
            value={captcha ? 'Site key set on the website' : 'Not set on the website'}
            warn={!captcha}
            note="The secret key belongs in Supabase → Authentication → Attack Protection. Turn it on there only after the site key is live, or every login fails."
          />
        </div>
      </section>

      <section className={panel.card} aria-labelledby="email">
        <h2 id="email" className={panel.cardTitle}>
          Email and notifications
        </h2>
        <div className={panel.settingRows}>
          <Row
            label="Sign-up and password emails (SMTP)"
            value="Sent by Supabase Auth"
            note="Custom SMTP is set in Supabase → Authentication → Emails → SMTP Settings. The website cannot read that setting. Without custom SMTP, Supabase's built-in sender has a very low hourly limit and is not meant for real members."
          />
          <Row label="Member notifications" value="In-app notifications are on (bell icon)." note="LOTUS does not send notification emails yet: it would need an email service." />
          <Row label="Member-wide notices" value={<Link href="/admin/support">Support & Communication → Send a notice</Link>} />
        </div>
      </section>

      <section className={panel.card} aria-labelledby="legal">
        <h2 id="legal" className={panel.cardTitle}>
          Terms, privacy and contact
        </h2>
        <div className={panel.settingRows}>
          <Row label="Terms & Conditions" value={<Link href="/terms">/terms</Link>} note={`Effective ${TERMS_DETAILS.effectiveDate} · Last updated ${TERMS_DETAILS.lastUpdated}`} />
          <Row label="Privacy Policy" value={<Link href="/privacy">/privacy</Link>} />
          <Row label="Support email" value={TERMS_DETAILS.supportEmail} warn={placeholder(TERMS_DETAILS.supportEmail)} />
          <Row label="Privacy email" value={TERMS_DETAILS.privacyEmail} warn={placeholder(TERMS_DETAILS.privacyEmail)} />
          <Row label="Website address" value={TERMS_DETAILS.websiteUrl} warn={placeholder(TERMS_DETAILS.websiteUrl)} />
        </div>
        <p className={ui.hint} style={{ marginTop: '1.2rem' }}>
          Contact details and dates are kept in one file, content/termsContact.ts, so every page shows the same values. Send the real addresses and they will be filled in.
        </p>
      </section>
    </div>
  );
}
