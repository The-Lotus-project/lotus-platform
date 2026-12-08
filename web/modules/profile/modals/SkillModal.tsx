'use client';

import { useState } from 'react';
import { SKILL_LEVELS, type Skill, type SkillIcon, type SkillLevel } from '@/lib/lotus';
import Modal from '@/components/app/Modal';
import { useSession } from '@/components/app/SessionProvider';
import shell from '@/components/app/shell.module.css';
import { SKILL_ICON_LABELS } from '../skillIcons';
import styles from '../profile.module.css';

/** Add a new skill, or change / delete an existing one. */
export default function SkillModal({
  skill,
  onClose,
  onSaved,
  onDeleted,
}: {
  skill?: Skill;
  onClose: () => void;
  onSaved: (s: Skill) => void;
  onDeleted: (id: string) => void;
}) {
  const { api, notify } = useSession();
  const [name, setName] = useState(skill?.name ?? '');
  const [level, setLevel] = useState<SkillLevel>(skill?.level ?? 'Beginner');
  const [icon, setIcon] = useState<SkillIcon>(skill?.icon ?? 'other');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return notify('Please enter a skill name.', 'error');
    setSaving(true);
    try {
      onSaved(await api.saveSkill({ id: skill?.id, name: name.trim(), level, icon }));
      notify(skill ? 'Skill updated.' : 'Skill added.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save the skill.', 'error');
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!skill || !window.confirm(`Delete “${skill.name}”?`)) return;
    try {
      await api.deleteSkill(skill.id);
      onDeleted(skill.id);
      notify('Skill deleted.');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not delete the skill.', 'error');
    }
  };

  return (
    <Modal
      title={skill ? 'Edit skill' : 'Add skill'}
      onClose={onClose}
      footer={
        <>
          {skill && (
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
          Skill
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Kirtan, Public speaking" required />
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
            Icon
            <select value={icon} onChange={(e) => setIcon(e.target.value as SkillIcon)}>
              {Object.entries(SKILL_ICON_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>
    </Modal>
  );
}
