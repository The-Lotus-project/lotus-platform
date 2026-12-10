// Runs in the browser on every page before React starts (Next.js 15.3+).
// Installable LOTUS: service worker + remembering the browser's install offer (lib/pwa.ts).
import { startPwa } from '@/lib/pwa';

startPwa();
