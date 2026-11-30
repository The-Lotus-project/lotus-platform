import Link from 'next/link';
import AuthShell, { Progress } from '@/components/AuthShell';
import { TermsLink } from '@/components/TermsProvider';
import { ArrowRight } from '@/components/Icons';

export default function LandingPage() {
  return (
    <AuthShell
      badge="Free to join"
      title="Get Started"
      subtitle="Start with Login or Sign up"
      progress={<Progress left="Welcome to LOTUS" right="Choose an option" />}
    >
      <p className="label">Already have an account?</p>
      <Link href="/login" className="btn-outline">
        Login <ArrowRight />
      </Link>

      <div className="or">
        <span>or</span>
      </div>

      <p className="label">Create an account</p>
      <Link href="/signup" className="btn-primary">
        Sign up <ArrowRight />
      </Link>

      <p className="fineprint">
        By continuing you agree to Lotus <TermsLink section="terms">Terms of Service</TermsLink>
        <br />
        and <TermsLink section="privacy">Privacy Policy</TermsLink>.
      </p>
    </AuthShell>
  );
}
