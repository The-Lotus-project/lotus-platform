'use client';

import { useEffect, useState } from 'react';
import type { Certificate, Profile, Skill, SkillLevel } from '@/lib/lotus';
import { CheckCircleIcon, ChevronIcon, ClockIcon, DotsIcon, PlusCircleIcon } from '@/components/app/AppIcons';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import CertificateModal from '../modals/CertificateModal';
import SkillModal from '../modals/SkillModal';
import { SKILL_ICONS } from '../skillIcons';
import styles from '../profile.module.css';

const SHOWN_SKILLS = 7;
const SHOWN_CERTS = 4;

const levelClass: Record<SkillLevel, string> = {
  Learning: styles.lvLearning,
  Beginner: styles.lvBeginner,
  Intermediate: styles.lvIntermediate,
  Advanced: styles.lvAdvanced,
};

export function LevelPill({ level }: { level: SkillLevel }) {
  return <span className={`${styles.level} ${levelClass[level]}`}>{level}</span>;
}

/** Skills list (left) and certificates (right). The owner can add, edit and delete both. */
export default function SkillsCertificates({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api } = useSession();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [editSkill, setEditSkill] = useState<Skill | 'new' | null>(null);
  const [editCert, setEditCert] = useState<Certificate | 'new' | null>(null);
  const [viewAll, setViewAll] = useState(false);

  useEffect(() => {
    api.listSkills(profile.id).then(setSkills).catch(() => setSkills([]));
    api.listCertificates(profile.id).then(setCerts).catch(() => setCerts([]));
  }, [api, profile.id]);

  const upsert = <T extends { id: string }>(list: T[], item: T) =>
    list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

  const skillRow = (s: Skill) => {
    const Icon = SKILL_ICONS[s.icon] ?? DotsIcon;
    const body = (
      <>
        <Icon className={styles.skillIcon} />
        <span className={styles.skillName}>{s.name}</span>
        <LevelPill level={s.level} />
        {isMe && <ChevronIcon className={styles.chev} />}
      </>
    );
    return isMe ? (
      <button key={s.id} type="button" className={styles.skill} onClick={() => setEditSkill(s)} title="Edit skill">
        {body}
      </button>
    ) : (
      <div key={s.id} className={styles.skill}>
        {body}
      </div>
    );
  };

  const certRow = (c: Certificate) => {
    const body = (
      <>
        {c.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.imageUrl} alt="" />
        ) : (
          <span className={styles.certIconEmpty}>🪷</span>
        )}
        <span className={styles.certText}>
          <b>{c.title}</b>
          <small>{c.issuer}</small>
          <em className={c.status === 'Completed' ? styles.done : styles.progress}>
            {c.status === 'Completed' ? <CheckCircleIcon /> : <ClockIcon />} {c.status}
          </em>
        </span>
        <LevelPill level={c.level} />
      </>
    );
    return isMe ? (
      <button key={c.id} type="button" className={styles.cert} onClick={() => setEditCert(c)} title="Edit certificate">
        {body}
      </button>
    ) : (
      <div key={c.id} className={styles.cert}>
        {body}
      </div>
    );
  };

  const hiddenSkills = Math.max(0, skills.length - SHOWN_SKILLS);

  return (
    <section className={styles.skills} aria-labelledby="skills-title">
      <div className={styles.cardHead}>
        <h2 id="skills-title">Skills &amp; Certificates</h2>
        <button type="button" onClick={() => setViewAll(true)}>
          View All
        </button>
      </div>
      <div className={styles.skillGrid}>
        <div className={styles.list}>
          {skills.slice(0, SHOWN_SKILLS).map(skillRow)}
          <button type="button" className={styles.skill} onClick={() => setViewAll(true)}>
            <DotsIcon className={styles.skillIcon} />
            <span className={styles.skillName}>Other Skills{hiddenSkills > 0 ? ` (${hiddenSkills})` : ''}</span>
            <ChevronIcon className={styles.chev} />
          </button>
        </div>
        <div className={styles.list}>
          {certs.slice(0, SHOWN_CERTS).map(certRow)}
          {certs.length === 0 && <p className={styles.emptySmall}>No certificates yet.</p>}
          {isMe && certs.length < SHOWN_CERTS && (
            <button type="button" className={styles.addRow} onClick={() => setEditCert('new')}>
              <PlusCircleIcon /> Add certificate
            </button>
          )}
        </div>
      </div>

      {viewAll && (
        <Modal title="Skills & Certificates" wide onClose={() => setViewAll(false)}>
          <h3 className={styles.modalSub}>Skills ({skills.length})</h3>
          <div className={styles.list}>{skills.length ? skills.map(skillRow) : <p className={styles.emptySmall}>No skills yet.</p>}</div>
          <h3 className={styles.modalSub}>Certificates ({certs.length})</h3>
          <div className={styles.list}>{certs.length ? certs.map(certRow) : <p className={styles.emptySmall}>No certificates yet.</p>}</div>
          {isMe && (
            <div className={styles.modalActions}>
              <button type="button" className={styles.btnOutline} onClick={() => setEditSkill('new')}>
                <PlusCircleIcon /> Add skill
              </button>
              <button type="button" className={styles.btnOutline} onClick={() => setEditCert('new')}>
                <PlusCircleIcon /> Add certificate
              </button>
            </div>
          )}
        </Modal>
      )}

      {editSkill && (
        <SkillModal
          skill={editSkill === 'new' ? undefined : editSkill}
          onClose={() => setEditSkill(null)}
          onSaved={(s) => (setSkills((l) => upsert(l, s)), setEditSkill(null))}
          onDeleted={(id) => (setSkills((l) => l.filter((x) => x.id !== id)), setEditSkill(null))}
        />
      )}
      {editCert && (
        <CertificateModal
          cert={editCert === 'new' ? undefined : editCert}
          onClose={() => setEditCert(null)}
          onSaved={(c) => (setCerts((l) => upsert(l, c)), setEditCert(null))}
          onDeleted={(id) => (setCerts((l) => l.filter((x) => x.id !== id)), setEditCert(null))}
        />
      )}
    </section>
  );
}
