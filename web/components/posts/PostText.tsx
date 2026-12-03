import { Fragment } from 'react';
import styles from './posts.module.css';

/**
 * Post body with line breaks kept and #hashtags in orange.
 * A last line made only of hashtags is shown on its own line, as in the design.
 */
export default function PostText({ text, className }: { text: string; className?: string }) {
  if (!text) return null;
  const parts = text.split(/(#[\p{L}\p{N}_]+)/u);
  return (
    <p className={className}>
      {parts.map((part, i) =>
        part.startsWith('#') ? (
          <span key={i} className={styles.tag}>
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </p>
  );
}
