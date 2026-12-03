'use client';

import { useRef, useState } from 'react';
import { SKILL_LEVELS, type Certificate, type SkillLevel } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import styles from '../profile.module.css';

/** Add, edit or delete a certificate (course name, issuer, level, status and an optional image). */
export default function CertificateModal({
  cert,
  onClose,
  onSaved,
  onDeleted,
}: {
  cert?: Certificate;
  onClose: () => void;
  onSaved: (c: Certificate) => void;
  onDeleted: (id: string) => void;
}) {
  const { api, notify } = useSession();
  const [title, setTitle] = useState(cert?.title ?? '');
  const [issuer, setIssuer] = useState(cert?.issuer ?? '');
  const [level, setLevel] = useState<SkillLevel>(cert?.level ?? 'Beginner');
  const [status, setStatus] = useState<Certificate['status']>(cert?.status ?? 'Completed');
  const [imageUrl, setImageUrl] = useState<string | null>(cert?.imageUrl ?? null);
  const [saving, setSaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const pickImage = async (f: File | undefined) => {
    if (!f) return;
    try {
      setImageUrl(await api.uploadImage('certificates', f));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Upload failed.', 'error');
    }
  };

  const save = async () => {
    if (!title.trim()) return notify('Please enter the certificate name.', 'error');
    setSaving(true);
    try {
      onSaved(await api.saveCertificate({ id: cert?.id, title: title.trim(), issuer: issuer.trim(), level, status, imageUrl }));
      notify(cert ? 'Certificate updated.' : 'Certificate added.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save the certificate.', 'error');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!cert || !window.confirm(`Delete “${cert.title}”?`)) return;
    try {
      await api.deleteCertificate(cert.id);
      onDeleted(cert.id);
      notify('Certificate deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the certificate.', 'error');
    }
  };

  return (
    <Modal
      title={cert ? 'Edit certificate' : 'Add certificate'}
      onClose={onClose}
      footer={
        <>
          {cert && (
            <button type="button" className={styles.btnDanger} onClick={remove}>
              Delete
            </button>
          )}
          <button type="button" className={styles.btnOutline} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={shell.primaryBtn} onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form className={styles.form} onSubmit={(e) => (e.preventDefault(), save())}>
        <label>
          Certificate / course
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="e.g. Bhakti Shastri" required />
        </label>
        <label>
          Issued by
          <input value={issuer} onChange={(e) => setIssuer(e.target.value)} maxLength={60} placeholder="e.g. ISKCON Mayapur" />
        </label>
        <div className={styles.formRow}>
          <label>
            Level
            <select value={level} onChange={(e) => setLevel(e.target.value as SkillLevel)}>
              {SKILL_LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as Certificate['status'])}>
              <option>Completed</option>
              <option>In progress</option>
            </select>
          </label>
        </div>
        <div className={styles.certImageRow}>
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="" />
          ) : (
            <span className={styles.certImageEmpty}>🪷</span>
          )}
          <button type="button" className={styles.btnOutline} onClick={() => file.current?.click()}>
            {imageUrl ? 'Change image' : 'Add image'}
          </button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickImage(e.target.files?.[0])} />
        </div>
      </form>
    </Modal>
  );
}
