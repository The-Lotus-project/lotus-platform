/**
 * Admin Panel sign-out (15 Dec): signing out of the Admin Panel only closes the panel.
 * The member stays signed in to LOTUS, and the panel asks for the password again next time.
 *
 * This cookie is only that "ask again" marker. It is not the protection: admin rights are
 * still checked on the server and in the database on every request.
 */
export const ADMIN_LOCK_COOKIE = 'lotus-admin-locked';

/** Closes the Admin Panel in this browser (it will ask for the password again). */
export function lockAdminPanel() {
  document.cookie = `${ADMIN_LOCK_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/** Opens the Admin Panel again after a successful admin sign-in. */
export function unlockAdminPanel() {
  document.cookie = `${ADMIN_LOCK_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
