'use client';

import { useEffect, useRef, useState } from 'react';
import { PenIcon, ReelsIcon, StoryIcon } from '@/components/app/AppIcons';
import { useT } from '@/components/app/Preferences';
import type { CreateChoice } from './CreateGate';
import styles from './createMenu.module.css';

/** The create menu: exactly these three, in this order. */
const ITEMS: { id: CreateChoice; label: string; Icon: typeof PenIcon }[] = [
  { id: 'story', label: 'Story', Icon: StoryIcon },
  { id: 'reel', label: 'Reels', Icon: ReelsIcon },
  { id: 'image', label: 'Post', Icon: PenIcon },
];

type TriggerProps = {
  onClick: () => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string;
};

/**
 * The slim Story / Reels / Post menu, shared by the header + button and the empty Feed's "Create a post" button.
 * Closes on a pick, Esc or a click outside; the arrow keys move between items.
 * The pick is handed to CreateGate, which still checks Content Creator approval first.
 */
export default function CreateMenu({
  id,
  align = 'end',
  onPick,
  children,
}: {
  id: string;
  /** end = right edges line up (header); center = centered under the trigger. */
  align?: 'end' | 'center';
  onPick: (choice: CreateChoice) => void;
  children: (trigger: TriggerProps) => React.ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
  };

  return (
    <div className={styles.wrap} ref={wrap}>
      {children({ onClick: () => setOpen((o) => !o), 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': id })}
      {open && (
        <div id={id} role="menu" aria-label={t('Create')} className={`${styles.menu} ${align === 'center' ? styles.center : ''}`} ref={menu} onKeyDown={onMenuKey}>
          {ITEMS.map(({ id: choice, label, Icon }) => (
            <button
              key={choice}
              type="button"
              role="menuitem"
              className={styles.item}
              onClick={() => {
                setOpen(false);
                onPick(choice);
              }}
            >
              <Icon />
              <span>{t(label)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
