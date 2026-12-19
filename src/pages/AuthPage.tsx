import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Sparkles, Mail, KeyRound } from 'lucide-react';
import { Card, Button, Badge } from '../components/ui';
import { createOtp, verifyOtp, resendIn, otpErrorText, clearOtp, RESEND_COOLDOWN_S } from '../lib/otp';
import { sendOtpEmail, emailConfigured } from '../lib/email';
import { findAccount, createAccount, normalizeEmail } from '../lib/auth';
import { setSession as persistSession } from '../lib/storage';
import { useStore } from '../store/store';

export default function AuthPage({ mode }: { mode: 'signup' | 'login' }) {
  const { setSession, onDataChanged } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [generated, setGenerated] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const sendCode = async (isNew: boolean) => {
    setError('');
    setNotice('');
    const norm = normalizeEmail(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm)) {
      setError('Enter a valid email address.');
      return;
    }
    if (isNew && name.trim().length === 0) {
      setError('Enter your name.');
      return;
    }
    const existing = findAccount(norm);
    if (isNew && existing) {
      setError('Account exists, log in instead.');
      return;
    }
    if (!isNew && !existing) {
      setError('No account found, sign up first.');
      return;
    }
    setBusy(true);
    const otp = await createOtp(norm);
    const { sent } = await sendOtpEmail(norm, isNew ? name : existing!.name, otp);
    setBusy(false);
    if (sent) {
      setEmailSent(true);
      setGenerated(null);
    } else {
      setEmailSent(false);
      setGenerated(otp);
    }
    setCooldown(RESEND_COOLDOWN_S);
    setCode('');
    setStep('otp');
  };

  const verify = async () => {
    setError('');
    setBusy(true);
    const result = await verifyOtp(email, code);
    setBusy(false);
    if (result !== 'ok') {
      setError(otpErrorText(result));
      return;
    }
    if (mode === 'signup') {
      const acc = createAccount(email, name);
      persistSession({ email: acc.email, name: acc.name, userHash: acc.userHash, loginAt: Date.now() });
      setSession({ email: acc.email, name: acc.name, userHash: acc.userHash, loginAt: Date.now() });
    } else {
      const acc = findAccount(email)!;
      persistSession({ email: acc.email, name: acc.name, userHash: acc.userHash, loginAt: Date.now() });
      setSession({ email: acc.email, name: acc.name, userHash: acc.userHash, loginAt: Date.now() });
    }
    onDataChanged();
    navigate('/');
  };

  const resend = async () => {
    if (resendIn(email) > 0) return;
    clearOtp(email);
    await sendCode(mode === 'signup');
  };

  const isSignup = mode === 'signup';

  return (
    <div className="flex min-h-screen items-center justify-center bg-stone-50 px-4 dark:bg-stone-900">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2">
          <Sparkles size={26} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h1 className="font-display text-3xl font-bold text-stone-900 dark:text-stone-50">YearWise</h1>
        </div>
        <Card>
          <p className="mb-1 font-display text-lg font-semibold text-stone-800 dark:text-stone-100">
            {isSignup ? 'Create your account' : 'Welcome back'}
          </p>
          <p className="mb-4 text-sm text-stone-500 dark:text-stone-400">
            {isSignup ? 'Reflect on your year with honest, evidence-backed analysis.' : 'Log in with a one-time code, no password needed.'}
          </p>

          {step === 'form' ? (
            <form
              onSubmit={(e) => { e.preventDefault(); sendCode(isSignup); }}
              className="flex flex-col gap-4"
            >
              {isSignup && (
                <div>
                  <label htmlFor="name" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-300">Name</label>
                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700"
                    placeholder="Your name"
                  />
                </div>
              )}
              <div>
                <label htmlFor="email" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-300">Email</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700"
                  placeholder="you@example.com"
                />
              </div>
              {error && <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
              <Button type="submit" disabled={busy}>
                <Mail size={16} aria-hidden="true" />
                {busy ? 'Sending…' : 'Send code'}
              </Button>
            </form>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="flex flex-col gap-4">
              {!emailSent && generated && (
                <div className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" role="alert">
                  Demo mode: email not configured. Your code is <strong>{generated}</strong>
                </div>
              )}
              {emailSent && (
                <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
                  Code sent to {email}. It expires in 5 minutes.
                </div>
              )}
              <div>
                <label htmlFor="otp" className="mb-1 flex items-center gap-1.5 text-sm font-medium text-stone-700 dark:text-stone-300">
                  <KeyRound size={14} aria-hidden="true" /> 6-digit code
                </label>
                <input
                  id="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  required
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-center font-mono text-lg tracking-[0.4em] outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/30 dark:border-stone-600 dark:bg-stone-700"
                  placeholder="000000"
                />
              </div>
              {error && <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">{error}</p>}
              <Button type="submit" disabled={busy || code.length !== 6}>Verify and {isSignup ? 'create account' : 'log in'}</Button>
              <Button variant="outline" onClick={resend} disabled={cooldown > 0}>
                {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Resend code'}
              </Button>
              <button type="button" onClick={() => { setStep('form'); setGenerated(null); clearOtp(email); }} className="text-sm text-stone-500 underline hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200">
                Use a different email
              </button>
            </form>
          )}

          <div className="mt-5 border-t border-stone-200 pt-4 text-center text-sm dark:border-stone-700">
            {isSignup ? (
              <>Already have an account? <Link to="/login" className="font-medium text-primary-700 hover:underline dark:text-primary-400">Log in</Link></>
            ) : (
              <>New here? <Link to="/signup" className="font-medium text-primary-700 hover:underline dark:text-primary-400">Sign up</Link></>
            )}
          </div>
          <div className="mt-3 flex justify-center">
            <Badge tone={emailConfigured() ? 'green' : 'amber'}>
              {emailConfigured() ? 'Email OTP active' : 'Demo mode (no OTP email configured)'}
            </Badge>
          </div>
          {notice && <p className="mt-2 text-center text-sm text-stone-500">{notice}</p>}
        </Card>
      </div>
    </div>
  );
}
