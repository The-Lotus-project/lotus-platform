import type { Metadata } from 'next';
import { Suspense } from 'react';
import CalendarView from '@/modules/calendar/CalendarView';

export const metadata: Metadata = { title: 'Vedic Calendar – LOTUS' };

export default function VedicCalendarPage() {
  return (
    <Suspense>
      <CalendarView />
    </Suspense>
  );
}
