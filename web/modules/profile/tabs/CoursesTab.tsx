'use client';

import { useEffect, useState } from 'react';
import type { Course, Profile } from '@/lib/lotus';
import { useSession } from '@/components/app/SessionProvider';
import styles from '../profile.module.css';

/** Courses tab: courses the member is taking, with progress. */
export default function CoursesTab({ profile, isMe }: { profile: Profile; isMe: boolean }) {
  const { api } = useSession();
  const [courses, setCourses] = useState<Course[] | null>(null);

  useEffect(() => {
    api.listCourses(profile.id).then(setCourses).catch(() => setCourses([]));
  }, [api, profile.id]);

  return (
    <section className={styles.panel} aria-label="Courses">
      <h2 className={styles.panelTitle}>Courses</h2>
      {!courses && <p className={styles.emptySmall}>Loading…</p>}
      {courses?.length === 0 && <p className={styles.emptySmall}>{isMe ? 'You have not started a course yet.' : 'No courses yet.'}</p>}
      {courses?.map((c) => (
        <div key={c.id} className={styles.course}>
          <div>
            <b>{c.title}</b>
            <small>{c.provider}</small>
          </div>
          <div className={styles.bar} role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title} progress`}>
            <span style={{ width: `${c.progress}%` }} />
          </div>
          <em>{c.progress}%</em>
        </div>
      ))}
    </section>
  );
}
