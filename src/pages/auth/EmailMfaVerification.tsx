import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { useGoogleReCaptcha } from 'react-google-recaptcha-v3';
import type ReCAPTCHA from 'react-google-recaptcha';
import OtpInput from '../../components/ui/OtpInput';
import RecaptchaV2 from '../../components/ui/RecaptchaV2';
import { ApiError } from '../../lib/axios';
import { resendMfa, verifyMfa, type AdminSession, type MfaChallenge } from '../../services/authService';

interface Props {
  challenge: MfaChallenge;
  onChallengeChange: (challenge: MfaChallenge) => void;
  onVerified: (session: AdminSession) => Promise<void>;
  onUseAnotherAccount: () => void;
}

interface RetryData {
  retryAfterSeconds?: number;
  attemptsLeft?: number;
}

const CAPTCHA_V2_REQUIRED = 'captcha_v2_required';

function formatTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function EmailMfaVerification({
  challenge,
  onChallengeChange,
  onVerified,
  onUseAnotherAccount,
}: Props): JSX.Element {
  const { executeRecaptcha } = useGoogleReCaptcha();
  const [digits, setDigits] = useState('');
  const [expiresIn, setExpiresIn] = useState(challenge.codeExpiresInSeconds);
  const [resendIn, setResendIn] = useState(challenge.resendAfterSeconds);
  const [error, setError] = useState<string | null>(null);
  const [invalidChallenge, setInvalidChallenge] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [needsCaptchaV2, setNeedsCaptchaV2] = useState(false);
  const [captchaV2Token, setCaptchaV2Token] = useState<string | null>(null);
  const recaptchaV2Ref = useRef<ReCAPTCHA>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setExpiresIn(previous => Math.max(0, previous - 1));
      setResendIn(previous => Math.max(0, previous - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  function retryData(err: ApiError): RetryData {
    return err.data && typeof err.data === 'object' ? err.data as RetryData : {};
  }

  function applyServerError(err: unknown): void {
    if (!(err instanceof ApiError)) {
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.');
      return;
    }

    const data = retryData(err);
    const hasCode = (code: string): boolean => Boolean(err.errors?.includes(code));

    if (hasCode('mfa_challenge_invalid')) {
      setInvalidChallenge(true);
      setError(err.message);
      return;
    }

    if (hasCode('mfa_code_expired')) {
      setExpiresIn(0);
      setDigits('');
      setError(err.message);
      return;
    }

    if (hasCode('mfa_locked')) {
      setExpiresIn(0);
      setDigits('');
      if (data.retryAfterSeconds !== undefined) setResendIn(data.retryAfterSeconds);
      setError(err.message);
      return;
    }

    if (hasCode('mfa_code_invalid')) {
      setDigits('');
      setError(err.message);
      return;
    }

    if (hasCode('mfa_resend_limited')) {
      if (data.retryAfterSeconds !== undefined) setResendIn(data.retryAfterSeconds);
      setError(err.message);
      return;
    }

    if (hasCode('mfa_rate_limited') && data.retryAfterSeconds !== undefined) {
      setResendIn(data.retryAfterSeconds);
    }

    setError(err.message);
  }

  async function handleVerify(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (digits.length !== 6 || isVerifying || invalidChallenge) {
      if (digits.length !== 6) setError('Enter the 6-digit verification code.');
      return;
    }

    setIsVerifying(true);
    setError(null);
    try {
      const session = await verifyMfa(challenge.challengeToken, digits);
      await onVerified(session);
    } catch (err: unknown) {
      applyServerError(err);
      setIsVerifying(false);
    }
  }

  async function handleResend(): Promise<void> {
    if (isResending || isVerifying || resendIn > 0 || invalidChallenge) return;
    if (needsCaptchaV2 && !captchaV2Token) {
      setError('Please complete the verification below to request a new code.');
      return;
    }

    setIsResending(true);
    setError(null);

    try {
      let captchaToken: string | undefined;
      if (needsCaptchaV2) {
        captchaToken = captchaV2Token as string;
      } else {
        try {
          captchaToken = await executeRecaptcha?.('admin_mfa_resend');
        } catch {
          captchaToken = undefined;
        }
      }

      const nextChallenge = await resendMfa(
        challenge.challengeToken,
        captchaToken,
        needsCaptchaV2 ? 'v2' : 'v3',
      );
      setIsResending(false);
      onChallengeChange(nextChallenge);
    } catch (err: unknown) {
      setIsResending(false);
      if (err instanceof ApiError && err.errors?.includes(CAPTCHA_V2_REQUIRED)) {
        setNeedsCaptchaV2(true);
        setCaptchaV2Token(null);
        recaptchaV2Ref.current?.reset();
        setError('We could not verify you automatically. Please complete the challenge below.');
      } else {
        applyServerError(err);
      }
    }
  }

  const codeExpired = expiresIn === 0;
  const verifyDisabled = isVerifying || digits.length !== 6 || codeExpired || invalidChallenge;

  return (
    <div>
      <p className="text-sm text-gray-500 text-center mb-6">
        We sent a 6-digit code to <strong className="text-gray-800">{challenge.maskedEmail}</strong>
      </p>

      {error && (
        <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {!invalidChallenge && (
        <form onSubmit={handleVerify} noValidate className="space-y-4">
          <OtpInput
            value={digits}
            onChange={(value) => { setDigits(value); setError(null); }}
            invalid={Boolean(error)}
            disabled={isVerifying || codeExpired}
            autoFocus
            ariaLabel="Verification code"
          />

          <div className="text-center text-xs">
            {codeExpired ? (
              <span className="text-red-600">Code expired</span>
            ) : (
              <span className="text-gray-400">Code expires in {formatTime(expiresIn)}</span>
            )}
          </div>

          <button
            type="submit"
            disabled={verifyDisabled}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {isVerifying && <Loader2 className="w-4 h-4 animate-spin" />}
            {isVerifying ? 'Verifying...' : 'Verify and sign in'}
          </button>
        </form>
      )}

      {!invalidChallenge && (
        <div className="mt-4 text-center">
          {resendIn > 0 ? (
            <span className="text-xs text-gray-400">Resend code in {formatTime(resendIn)}</span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending || isVerifying}
              className="text-xs text-indigo-600 hover:text-indigo-700 hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isResending ? 'Sending...' : codeExpired ? 'Send a new code' : 'Resend code'}
            </button>
          )}
        </div>
      )}

      {needsCaptchaV2 && !invalidChallenge && (
        <div className="mt-4">
          <RecaptchaV2 ref={recaptchaV2Ref} onChange={setCaptchaV2Token} />
        </div>
      )}

      <div className="mt-6 text-center">
        <button
          type="button"
          onClick={onUseAnotherAccount}
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
        >
          <ArrowLeft className="w-4 h-4" /> Use another account
        </button>
      </div>
    </div>
  );
}
