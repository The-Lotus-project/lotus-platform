'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { TermsLink } from '@/components/TermsProvider';
import { CAPTCHA_MESSAGES, isCaptchaError, useCaptcha } from '@/components/Captcha';
import { ArrowRight, Check } from '@/components/Icons';
import { COMMUNITY_RULES as R } from '@/content/communityRules';
import { clearSignup, loadSignup } from '@/components/signupStore';
import { takeSignupPassword } from '@/components/signupSecret';
import { createClient } from '@/utils/supabase/client';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function SignupStep3() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const captcha = useCaptcha();

  const onAgree = async () => {
    if (!agreed || busy) return;
    if (!captcha.ready) return setError(CAPTCHA_MESSAGES.required);
    const data = loadSignup();
    const password = takeSignupPassword();
    if (!data.email || !password) {
      // The password is only kept in memory, so a page reload means step 1 must be filled in again.
      router.push('/signup');
      return;
    }
    const m = MONTHS.indexOf(data.month ?? '');
    const birthDate =
      data.year && m >= 0 && data.day ? `${data.year}-${String(m + 1).padStart(2, '0')}-${String(data.day).padStart(2, '0')}` : null;

    setBusy(true);
    setError('');
    const supabase = createClient();
    const { data: result, error: signUpError } = await supabase.auth.signUp({
      email: data.email,
      password,
      options: {
        captchaToken: captcha.token,
        emailRedirectTo: `${window.location.origin}/auth/confirm?next=/feed`,
        // Copied into public.profiles by the on_auth_user_created_lotus trigger (supabase/feed_profile_schema.sql).
        data: {
          full_name: data.fullName ?? '',
          mobile: data.mobile ?? '',
          birth_date: birthDate,
          gender: data.gender ?? '',
          country: data.country ?? '',
          address: data.address ?? '',
          hometown: data.hometown ?? '',
          accepted_rules_at: new Date().toISOString(),
        },
      },
    });
    // A token works once, so get a fresh one after every attempt.
    captcha.reset();
    if (signUpError) {
      setBusy(false);
      setError(isCaptchaError(signUpError.message) ? CAPTCHA_MESSAGES.failed : signUpError.message === 'Failed to fetch' ? 'Could not reach LOTUS. Check your internet connection and try again.' : signUpError.message);
      return;
    }
    clearSignup();
    // With "Confirm email" on, Supabase sends a link and there is no session yet.
    router.push(result.session ? '/feed' : `/login?check-email=${encodeURIComponent(data.email)}`);
  };

  return (
    <AuthShell
      badge="Step 3 of 3"
      title="Almost done!"
      subtitle="Terms & Conditions for Lotus users"
      progress={<Progress steps={3} current={3} left="Step 3 of 3" right="Terms & conditions" />}
    >
      <div className="rules" tabIndex={0} aria-label="LOTUS Community Rules">
        <p>{R.intro}</p>
        <ol>
          {R.rules.map((r, i) => (
            <li key={r.title}>
              <h3>
                <span>{i + 1}.</span> {r.title}
              </h3>
              <p>{r.body}</p>
            </li>
          ))}
        </ol>
        <p className="rules-outro">
          {R.outroBefore}
          <TermsLink className="orange-link">{R.outroLink}</TermsLink>
          {R.outroAfter}
        </p>
      </div>

      <label className="agree">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span className="box">
          <Check />
        </span>
        I agree to the LOTUS Community Rules
      </label>

      {captcha.widget}

      {(error || captcha.message) && (
        <p className="form-error" role="alert">
          {error || captcha.message}
        </p>
      )}

      <div className="terms-actions">
        <TermsLink className="underline-link">Terms &amp; Privacy Policy</TermsLink>
        <button type="button" className="btn-primary btn-compact" disabled={!agreed || busy || !captcha.ready} onClick={onAgree}>
          {busy ? 'Creating account…' : 'I Agree & Continue'} <ArrowRight />
        </button>
      </div>
    </AuthShell>
  );
}
