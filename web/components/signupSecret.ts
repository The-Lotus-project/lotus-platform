'use client';

/**
 * Holds the password typed in sign-up step 1 until the account is created in step 3.
 * Kept in memory only (never in sessionStorage/localStorage). If the page is reloaded the
 * password is gone and the member is sent back to step 1 to type it again.
 */
let password: string | null = null;

export const keepSignupPassword = (value: string) => {
  password = value;
};

export const takeSignupPassword = (): string | null => {
  const value = password;
  password = null;
  return value;
};

export const hasSignupPassword = () => password !== null;
