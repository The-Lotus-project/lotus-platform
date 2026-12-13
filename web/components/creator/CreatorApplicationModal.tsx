'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import {
  CONTENT_CATEGORIES,
  CONTENT_SOURCES,
  CREATOR_DECLARATIONS,
  CREATOR_MOTIVATION_MAX,
  CREATOR_STATUS_LABELS,
  SPIRITUAL_INTERESTS,
  type CreatorApplication,
} from '@/lib/lotus';
import { ChevronIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from './creator.module.css';

type SectionKey = 'personal' | 'interests' | 'categories' | 'sources' | 'guidelines';
type Errors = Partial<Record<SectionKey | 'accuracy' | 'form', string>>;

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

/** Splits "Mayapur, West Bengal, India" into a State / City part and a Country part. */
function splitLocation(location: string) {
  const parts = location.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { stateCity: parts[0] ?? '', country: '' };
  return { stateCity: parts.slice(0, -1).join(', '), country: parts[parts.length - 1] };
}

export function StatusPill({ status }: { status: CreatorApplication['status'] }) {
  return <span className={`${styles.pill} ${styles[`pill_${status}`]}`}>{CREATOR_STATUS_LABELS[status]}</span>;
}

function Section({
  n,
  title,
  hint,
  open,
  complete,
  error,
  onToggle,
  children,
}: {
  n: number;
  title: string;
  hint: string;
  open: boolean;
  complete: boolean;
  error?: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = `creator-section-${n}`;
  return (
    <section className={`${styles.section} ${error ? styles.sectionError : ''}`} data-creator-error={error ? '' : undefined}>
      <h4>
        <button type="button" className={styles.sectionHead} aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className={`${styles.num} ${complete ? styles.numDone : ''}`} aria-hidden="true">
            {complete ? '✓' : n}
          </span>
          <span className={styles.sectionTitle}>
            Section {n}: {title}
            <small>{hint}</small>
          </span>
          <ChevronIcon className={`${styles.chev} ${open ? styles.chevOpen : ''}`} />
        </button>
      </h4>
      <div id={id} className={styles.sectionBody} hidden={!open}>
        {children}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function CheckList({ options, value, onToggle, label }: { options: readonly string[]; value: string[]; onToggle: (v: string) => void; label: string }) {
  return (
    <div className={styles.checks} role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <label key={o} className={`${styles.check} ${on ? styles.checkOn : ''}`}>
            <input type="checkbox" checked={on} onChange={() => onToggle(o)} />
            <span>{o}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * Opened from the + button while the member is not yet an approved creator.
 * Shows the application form, or the status of an application already sent.
 */
export default function CreatorApplicationModal({
  application,
  onClose,
  onSubmitted,
}: {
  application: CreatorApplication | null;
  onClose: () => void;
  onSubmitted: (app: CreatorApplication) => void;
}) {
  const { api, me, notify } = useSession();
  const previous = application?.status === 'rejected' ? application : null;
  const [submitted, setSubmitted] = useState<CreatorApplication | null>(null);
  const open = submitted ?? (application && (application.status === 'pending' || application.status === 'under_review') ? application : null);

  const loc = splitLocation(me.location);
  const [country, setCountry] = useState(previous?.country ?? loc.country);
  const [stateCity, setStateCity] = useState(previous?.stateCity ?? loc.stateCity);
  const [interests, setInterests] = useState<string[]>(previous?.spiritualInterests ?? []);
  const [categories, setCategories] = useState<string[]>(previous?.contentCategories ?? []);
  const [sources, setSources] = useState<string[]>(previous?.contentSources ?? []);
  const [declarations, setDeclarations] = useState<boolean[]>(() => CREATOR_DECLARATIONS.map(() => false));
  const [motivation, setMotivation] = useState(previous?.motivation ?? '');
  const [accuracy, setAccuracy] = useState(false);
  const [expanded, setExpanded] = useState<Set<SectionKey>>(new Set());
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const toggleSection = (k: SectionKey) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const toggleIn = (setter: (fn: (cur: string[]) => string[]) => void, key: SectionKey) => (value: string) => {
    setter((cur) => (cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
  };

  const done: Record<SectionKey, boolean> = {
    personal: country.trim().length >= 2 && stateCity.trim().length >= 2,
    interests: interests.length > 0,
    categories: categories.length > 0,
    sources: sources.length > 0,
    guidelines: declarations.every(Boolean),
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (!done.personal) e.personal = 'Please enter your Country and State / City.';
    if (!done.interests) e.interests = 'Choose at least one spiritual interest.';
    if (!done.categories) e.categories = 'Choose at least one content category.';
    if (!done.sources) e.sources = 'Choose at least one content source.';
    if (!done.guidelines) e.guidelines = 'Please accept every declaration to continue.';
    if (!accuracy) e.accuracy = 'Please confirm that the information is accurate.';
    if (motivation.length > CREATOR_MOTIVATION_MAX) e.form = `Please keep your answer under ${CREATOR_MOTIVATION_MAX} characters.`;
    return e;
  };

  const submit = async (ev?: FormEvent) => {
    ev?.preventDefault();
    if (saving) return;
    const e = validate();
    setErrors(e);
    const bad = (Object.keys(e) as (keyof Errors)[]).filter((k): k is SectionKey => k in done);
    if (bad.length) {
      setExpanded((cur) => new Set([...cur, ...bad]));
    }
    if (Object.keys(e).length) {
      // Bring the first problem into view (sections may have just expanded).
      requestAnimationFrame(() => document.querySelector('[data-creator-error]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    setSaving(true);
    try {
      const app = await api.submitCreatorApplication({
        country,
        stateCity,
        spiritualInterests: interests,
        contentCategories: categories,
        contentSources: sources,
        motivation,
        declarationsAccepted: true,
        accuracyConfirmed: true,
      });
      setSubmitted(app);
      onSubmitted(app);
      notify(app.status === 'approved' ? 'You are now a LOTUS Content Creator. Hare Krishna! 🙏' : 'Application submitted. Hare Krishna! 🙏');
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not submit your application. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  /* ---------- already applied: show the status ---------- */
  if (open) {
    const justSent = !!submitted;
    return (
      <Modal
        title="LOTUS Content Creator"
        onClose={onClose}
        wide
        footer={
          <button type="button" className={shell.primaryBtn} onClick={onClose}>
            OK
          </button>
        }
      >
        <div className={styles.status} role="status">
          <div className={styles.statusIcon} aria-hidden="true">
            🪷
          </div>
          {open.status === 'approved' ? (
            <>
              <h3>Welcome! You are now a LOTUS Content Creator.</h3>
              <p>Your application was approved automatically. You can publish posts, reels and stories from the + button, and create communities.</p>
            </>
          ) : (
            <>
              <h3>{justSent ? 'Thank you! Your application has been submitted.' : 'Your application is being reviewed'}</h3>
              <p>
                A LOTUS administrator will review your application. You will get a notification as soon as it is approved, and then
                the + button will let you publish posts.
              </p>
            </>
          )}
          <div className={styles.summary}>
            <div className={styles.summaryRow}>
              <span>Status</span>
              <span>
                <StatusPill status={open.status} />
              </span>
            </div>
            <div className={styles.summaryRow}>
              <span>Submitted on</span>
              <span>{formatDate(open.createdAt)}</span>
            </div>
            <div className={styles.summaryRow}>
              <span>Content categories</span>
              <span className={styles.chips}>
                {open.contentCategories.map((c) => (
                  <span key={c} className={styles.chip}>
                    {c}
                  </span>
                ))}
              </span>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  /* ---------- the form ---------- */
  const sec = (k: SectionKey) => ({
    open: expanded.has(k),
    complete: done[k],
    error: errors[k],
    onToggle: () => toggleSection(k),
  });
  const selectedHint = (n: number) => (n ? `${n} selected` : 'Select all that apply');
  const allAccepted = declarations.every(Boolean);

  return (
    <Modal
      title="Content Creator Application"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className={styles.btnOutline} onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className={shell.primaryBtn} onClick={() => submit()} disabled={saving} aria-busy={saving}>
            {saving ? 'Submitting…' : 'Submit Application'}
          </button>
        </>
      }
    >
      {previous && (
        <div className={styles.rejected}>
          <b>Your previous application was not approved.</b>
          {previous.rejectionReason && <>Reason: {previous.rejectionReason}</>}
          <br />
          Please review your answers and apply again.
        </div>
      )}

      <div className={styles.welcome}>
        <h3>Welcome to the LOTUS Content Creator Section!</h3>
        <p>Please note that:</p>
        <p>
          Engaging in the <b>four major sinful acts</b> (all forms of intoxication, gambling, consumption of non-vegetarian food,
          and illicit sexual relations) is strictly prohibited.
        </p>
        <p>
          Furthermore, posting (including text, images, or videos) or commenting on topics related to <b>politics, business, or
          matters critical of other religions</b> is also strictly forbidden.
        </p>
        <p>
          Create your content, become an active content creator for LOTUS, and earn spiritual pious for yourself while also
          providing others the opportunity to achieve the pious.
        </p>
        <p className={styles.luck}>Good Luck!</p>
      </div>

      <form className={styles.form} onSubmit={submit} noValidate>
        <Section {...sec('personal')} n={1} title="Personal Information" hint="Taken from your LOTUS account where possible">
          <div className={styles.fields}>
            <label className={styles.field}>
              Full Name
              <input value={me.fullName} readOnly aria-readonly="true" />
            </label>
            <label className={styles.field}>
              LOTUS Username
              <input value={`@${me.username}`} readOnly aria-readonly="true" />
            </label>
            <label className={styles.field} style={{ gridColumn: '1 / -1' }}>
              Verified Email Address
              <input value={me.email} readOnly aria-readonly="true" />
              <small>Change your name or username from Edit Profile. Your email must be verified to apply.</small>
            </label>
            <label className={styles.field}>
              Country *
              <input
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setErrors((x) => ({ ...x, personal: undefined }));
                }}
                maxLength={80}
                autoComplete="country-name"
                placeholder="India"
                required
              />
            </label>
            <label className={styles.field}>
              State / City *
              <input
                value={stateCity}
                onChange={(e) => {
                  setStateCity(e.target.value);
                  setErrors((x) => ({ ...x, personal: undefined }));
                }}
                maxLength={120}
                autoComplete="address-level1"
                placeholder="West Bengal / Mayapur"
                required
              />
            </label>
          </div>
        </Section>

        <Section {...sec('interests')} n={2} title="Spiritual Interests" hint={selectedHint(interests.length)}>
          <CheckList label="Spiritual interests" options={SPIRITUAL_INTERESTS} value={interests} onToggle={toggleIn(setInterests, 'interests')} />
        </Section>

        <Section {...sec('categories')} n={3} title="Content Categories" hint={selectedHint(categories.length)}>
          <CheckList label="Content categories" options={CONTENT_CATEGORIES} value={categories} onToggle={toggleIn(setCategories, 'categories')} />
          <p className={styles.note}>
            Government-related content must follow LOTUS&apos;s content policies and must not contain political campaigning or
            misleading information.
          </p>
        </Section>

        <Section {...sec('sources')} n={4} title="Content Sources" hint={selectedHint(sources.length)}>
          <CheckList label="Content sources" options={CONTENT_SOURCES} value={sources} onToggle={toggleIn(setSources, 'sources')} />
        </Section>

        <Section {...sec('guidelines')} n={5}
          title="Community Guidelines"
          hint={allAccepted ? 'All declarations accepted' : 'All declarations are mandatory'}
        >
          <div className={`${styles.checks} ${styles.checksSingle}`} role="group" aria-label="Community guideline declarations">
            {CREATOR_DECLARATIONS.map((d, i) => (
              <label key={d} className={`${styles.check} ${declarations[i] ? styles.checkOn : ''}`}>
                <input
                  type="checkbox"
                  checked={declarations[i]}
                  required
                  onChange={() => {
                    setDeclarations((cur) => cur.map((v, j) => (j === i ? !v : v)));
                    setErrors((x) => ({ ...x, guidelines: undefined }));
                  }}
                />
                <span>{d}</span>
              </label>
            ))}
          </div>
          {!allAccepted && (
            <button
              type="button"
              className={styles.linkBtn}
              onClick={() => {
                setDeclarations(CREATOR_DECLARATIONS.map(() => true));
                setErrors((x) => ({ ...x, guidelines: undefined }));
              }}
            >
              I have read and accept all declarations
            </button>
          )}
        </Section>

        <label className={styles.field}>
          Why do you want to become a LOTUS Content Creator? (optional)
          <textarea
            value={motivation}
            onChange={(e) => setMotivation(e.target.value.slice(0, CREATOR_MOTIVATION_MAX))}
            maxLength={CREATOR_MOTIVATION_MAX}
            rows={3}
            placeholder="Share how you would like to serve the community…"
          />
          <small className={styles.counter}>
            {motivation.length}/{CREATOR_MOTIVATION_MAX}
          </small>
        </label>

        <div className={styles.confirm}>
          <label className={`${styles.check} ${accuracy ? styles.checkOn : ''}`}>
            <input
              type="checkbox"
              checked={accuracy}
              required
              onChange={() => {
                setAccuracy((v) => !v);
                setErrors((x) => ({ ...x, accuracy: undefined }));
              }}
            />
            <span>I confirm that all the information I have submitted is accurate. *</span>
          </label>
          {errors.accuracy && (
            <p className={styles.error} role="alert" data-creator-error="">
              {errors.accuracy}
            </p>
          )}
        </div>

        {errors.form && (
          <p className={styles.formError} role="alert" data-creator-error="">
            {errors.form}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
