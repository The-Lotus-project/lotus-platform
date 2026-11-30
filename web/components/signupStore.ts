'use client';

/**
 * Keeps the sign-up answers between the three steps (in this browser tab only).
 * Replace with your own state/API when you connect a backend.
 */
export type SignupData = {
  fullName?: string;
  email?: string;
  mobile?: string;
  password?: string;
  day?: string;
  month?: string;
  year?: string;
  gender?: string;
  country?: string;
  address?: string;
  hometown?: string;
};

const KEY = 'lotus-signup';

export function loadSignup(): SignupData {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export function saveSignup(patch: SignupData) {
  try {
    // Never keep the password in storage; send it to your API in step 1 or 3 instead.
    const { password: _omit, ...safe } = { ...loadSignup(), ...patch };
    sessionStorage.setItem(KEY, JSON.stringify(safe));
  } catch {
    /* storage unavailable: ignore */
  }
}

export function clearSignup() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
