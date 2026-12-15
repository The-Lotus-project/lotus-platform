import { redirect } from 'next/navigation';

/** Shop and ad requests now live inside Marketplace settings; old links land there. */
export default function Page() {
  redirect('/settings/marketplace#s-book');
}
