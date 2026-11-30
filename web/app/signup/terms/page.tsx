'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthShell, { Progress } from '@/components/AuthShell';
import { TermsLink } from '@/components/TermsProvider';
import { ArrowRight, Check } from '@/components/Icons';
import { COMMUNITY_RULES as R } from '@/content/communityRules';
import { clearSignup, loadSignup } from '@/components/signupStore';

export default function SignupStep3() {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);

  const onAgree = async () => {
    if (!agreed) return;
    const data = loadSignup();
    // TODO: send `data` (plus the password from step 1) to your registration API here.
    void data;
    clearSignup();
    router.push('/login');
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

      <div className="terms-actions">
        <TermsLink className="underline-link">Terms &amp; Privacy Policy</TermsLink>
        <button type="button" className="btn-primary btn-compact" disabled={!agreed} onClick={onAgree}>
          I Agree &amp; Continue <ArrowRight />
        </button>
      </div>
    </AuthShell>
  );
}
