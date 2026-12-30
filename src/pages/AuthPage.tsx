import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Sparkles, Mail, KeyRound, ShieldCheck, Copy } from 'lucide-react';
import { Card, Button, Badge } from '../components/ui';
import {
  createOtp,
  verifyOtp,
  resendIn,
  otpErrorText,
  clearOtp,
  sendRateLimitSeconds,
  RESEND_COOLDOWN_S,
} from '../lib/otp';
import { sendOtpEmail, emailConfigured } from '../lib/email';
import {
  findAccount,
  createAccount,
  normalizeEmail,
  isValidEmail,
  sanitizeName,
} from '../lib/auth';
import { randomHex } from '../lib/crypto';
import { setSession as persistSession } from '../lib/storage';
import { useStore } from '../store/store';

export default function AuthPage({ mode }: { mode: 'signup' | 'login' }) {
  const { setSession, onDataChanged } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setError('');
    setStep('form');
    setDemoCode(null);
    setCode('');
  }, [mode]);

  useEffect(() => {
    if (step === 'otp') {
      otpInputRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async (isNew: boolean) => {
    setError('');
    const norm = normalizeEmail(email);
    if (!isValidEmail(norm)) {
      setError('Enter a valid email address.');
      return;
    }
    const cleanName = sanitizeName(name);
    if (isNew && !cleanName) {
      setError('Enter your name.');
      return;
    }
    const rateWait = sendRateLimitSeconds(norm);
    if (rateWait > 0) {
      setError(`Too many OTP requests. Please wait ${rateWait}s before trying again.`);
      return;
    }
    const existing = findAccount(norm);
    if (isNew && existing) {
      setError('An account with this email already exists. Please sign in instead.');
      return;
    }
    if (!isNew && !existing) {
      setError('No account found for this email. Create an account first.');
      return;
    }
    setBusy(true);
    try {
      const demoAuth =
        import.meta.env.VITE_DEMO_AUTH === 'true' ||
        (typeof process !== 'undefined' && process.env?.VITE_DEMO_AUTH === 'true');
      const otp = await createOtp(norm);
      const { sent } = await sendOtpEmail(norm, isNew ? cleanName : existing!.name, otp);
      if (sent) {
        setEmailSent(true);
        setDemoCode(null);
      } else if (demoAuth) {
        setEmailSent(false);
        setDemoCode(otp);
      } else {
        clearOtp(norm);
        setError('Email service not configured');
        return;
      }
      setCooldown(RESEND_COOLDOWN_S);
      setCode('');
      setStep('otp');
    } catch {
      setError('Could not generate a one-time code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError('');
    const norm = normalizeEmail(email);
    setBusy(true);
    try {
      const result = await verifyOtp(norm, code);
      if (result !== 'ok') {
        setError(otpErrorText(result));
        return;
      }
      const acc =
        mode === 'signup'
          ? await createAccount(norm, name)
          : findAccount(norm);
      if (!acc) {
        setError('Account not found. Please sign up first.');
        return;
      }
      const nextSession = {
        email: acc.email,
        name: acc.name,
        userHash: acc.userHash,
        token: randomHex(32),
        loginAt: Date.now(),
      };
      persistSession(nextSession);
      setSession(nextSession);
      onDataChanged();
      navigate('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verification failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    const norm = normalizeEmail(email);
    if (resendIn(norm) > 0) return;
    clearOtp(norm);
    await sendCode(mode === 'signup');
  };

  const isSignup = mode === 'signup';

  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 px-4 py-8 dark:bg-stone-900">
      <main className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <Sparkles size={26} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h1 className="font-display text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
            yearlin
          </h1>
        </div>
        <Card>
          <h2 className="mb-1 font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            {isSignup ? 'Create your yearlin account' : 'Sign in to yearlin'}
          </h2>
          <p className="mb-4 text-sm text-stone-600 dark:text-stone-300">
            {isSignup
              ? 'Sign up with a salted one-time code — your 2026 sample ledger loads automatically.'
              : 'Passwordless sign-in using a 6-digit one-time verification code.'}
          </p>

          {step === 'form' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendCode(isSignup);
              }}
              className="flex flex-col gap-4"
              noValidate
            >
              {isSignup && (
                <div>
                  <label htmlFor="name" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-200">
                    Name
                  </label>
                  <input
                    id="name"
                    type="text"
                    autoComplete="name"
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    aria-invalid={Boolean(error && isSignup && !name.trim())}
                    required
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700 dark:text-stone-100"
                    placeholder="Your name"
                  />
                </div>
              )}
              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-200">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'auth-error' : undefined}
                  required
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700 dark:text-stone-100"
                  placeholder="you@example.com"
                />
              </div>
              {error && (
                <p id="auth-error" className="text-sm font-medium text-rose-700 dark:text-rose-400" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                <Mail size={16} aria-hidden="true" />
                {busy ? 'Generating code…' : 'Send 6-digit code'}
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                verify();
              }}
              className="flex flex-col gap-4"
            >
              {!emailSent && demoCode && (
                <div
                  className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-100"
                  role="status"
                  aria-live="polite"
                >
                  <p>
                    <strong>Demo OTP:</strong> email delivery isn&apos;t connected. Your one-time code is{' '}
                    <span className="font-mono text-base font-bold tracking-widest">{demoCode}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setCode(demoCode)}
                    className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-amber-200/80 px-2.5 py-1 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-300 dark:bg-amber-800 dark:text-amber-50 dark:hover:bg-amber-700"
                  >
                    <Copy size={12} aria-hidden="true" />
                    Fill demo code
                  </button>
                </div>
              )}
              {emailSent && (
                <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200" role="status">
                  Code sent to <strong>{normalizeEmail(email)}</strong>. It expires in 5 minutes.
                </div>
              )}
              <div>
                <label
                  htmlFor="otp"
                  className="mb-1 flex items-center gap-1.5 text-sm font-medium text-stone-700 dark:text-stone-200"
                >
                  <KeyRound size={14} aria-hidden="true" /> 6-digit verification code
                </label>
                <input
                  ref={otpInputRef}
                  id="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'otp-error' : undefined}
                  required
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-center font-mono text-xl tracking-[0.45em] text-stone-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700 dark:text-stone-100"
                  placeholder="000000"
                />
              </div>
              {error && (
                <p id="otp-error" className="text-sm font-medium text-rose-700 dark:text-rose-400" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={busy || code.length !== 6}>
                {busy ? 'Verifying…' : isSignup ? 'Verify & create account' : 'Verify & sign in'}
              </Button>
              <Button variant="outline" onClick={resend} disabled={cooldown > 0 || busy}>
                {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend code'}
              </Button>
              <button
                type="button"
                onClick={() => {
                  setStep('form');
                  setDemoCode(null);
                  setError('');
                  clearOtp(email);
                }}
                className="text-sm text-stone-600 underline hover:text-stone-900 dark:text-stone-300 dark:hover:text-stone-100"
              >
                Use a different email
              </button>
            </form>
          )}

          <div className="mt-5 border-t border-stone-200 pt-4 text-center text-sm text-stone-700 dark:border-stone-700 dark:text-stone-300">
            {isSignup ? (
              <>
                Already have an account?{' '}
                <Link to="/login" className="font-semibold text-primary-700 hover:underline dark:text-primary-300">
                  Sign in
                </Link>
              </>
            ) : (
              <>
                New to yearlin?{' '}
                <Link to="/signup" className="font-semibold text-primary-700 hover:underline dark:text-primary-300">
                  Create account
                </Link>
              </>
            )}
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Badge tone={emailConfigured() ? 'green' : 'amber'}>
              {emailConfigured() ? 'Email OTP active' : 'Demo mode OTP'}
            </Badge>
            <Badge tone="blue">
              <ShieldCheck size={12} aria-hidden="true" />
              Salted SHA-256 · 5-min TTL
            </Badge>
          </div>
        </Card>
      </main>
    </div>
  );
}
