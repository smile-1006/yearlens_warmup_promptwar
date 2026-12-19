import { useState } from 'react';
import { KeyRound, Trash2, MailCheck, HelpCircle } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge } from '../components/ui';
import { useToasts, ToastViewport } from '../components/toast';
import { clearAllForUser } from '../lib/storage';
import { callClaude } from '../lib/claude';

const STEPS = [
  'Create a free account at emailjs.com.',
  'Add an Email Service (Gmail, Outlook, etc.) and connect your inbox.',
  'Create an email template using the variables {{to_email}}, {{to_name}} and {{otp_code}}. Subject: "Your YearWise verification code". Body: "Your code is {{otp_code}}. It expires in 5 minutes."',
  'Copy the Service ID, Template ID and Public Key from the EmailJS dashboard.',
  'Put them in a .env file as VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_TEMPLATE_ID, VITE_EMAILJS_PUBLIC_KEY, then rebuild the app.',
];

export default function SettingsPage() {
  const { session } = useStore();
  const { toasts, push, dismiss } = useToasts();
  const [key, setKey] = useState(() => localStorage.getItem('yw:anthropic_key') ?? '');
  const [model, setModel] = useState(() => localStorage.getItem('yw:anthropic_model') ?? 'claude-sonnet-5-5');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState('');

  const saveKey = (v: string) => {
    setKey(v);
    if (v) localStorage.setItem('yw:anthropic_key', v);
    else localStorage.removeItem('yw:anthropic_key');
  };
  const saveModel = (v: string) => {
    setModel(v);
    localStorage.setItem('yw:anthropic_model', v);
  };

  const test = async () => {
    if (!key) { setTestResult('Enter a key first.'); return; }
    setTesting(true);
    setTestResult(null);
    try {
      await callClaude({ key, model }, 'Reply with exactly: ok', 'Test', 16);
      setTestResult('Connection works. Claude is ready.');
    } catch (e) {
      setTestResult(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      setTesting(false);
    }
  };

  const wipe = () => {
    if (!session) return;
    if (confirmDelete !== 'DELETE') {
      setConfirmDelete('');
      push('error', 'Type DELETE in the box to confirm.');
      return;
    }
    clearAllForUser(session.userHash);
    window.location.reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-display text-2xl font-bold">Settings</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">Signed in as {session?.name} ({session?.email}).</p>
      </div>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <KeyRound size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h3 className="font-display text-lg font-semibold">AI engine (optional)</h3>
        </div>
        <p className="mb-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-200">
          Your key is stored only in this browser and used for direct calls. Use it for personal demos only.
        </p>
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="apikey" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-300">Anthropic API key</label>
            <input
              id="apikey"
              type="password"
              value={key}
              onChange={(e) => saveKey(e.target.value)}
              placeholder="sk-ant-…"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <div>
            <label htmlFor="model" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-300">Model name</label>
            <input
              id="model"
              type="text"
              value={model}
              onChange={(e) => saveModel(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={test} disabled={testing || !key}>{testing ? 'Testing…' : 'Test connection'}</Button>
            {testResult && <Badge tone={testResult.includes('works') ? 'green' : 'red'}>{testResult}</Badge>}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Without a key, every AI feature uses the built-in Local engine and the app still works fully offline.
          </p>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MailCheck size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <h3 className="font-display text-lg font-semibold">How to enable real email</h3>
          </div>
          <Button variant="ghost" onClick={() => setShowSteps((s) => !s)} aria-expanded={showSteps}>
            <HelpCircle size={16} aria-hidden="true" /> {showSteps ? 'Hide' : 'Show'} 5 steps
          </Button>
        </div>
        {showSteps && (
          <ol className="list-decimal space-y-2 pl-5 text-sm text-stone-600 dark:text-stone-300">
            {STEPS.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        )}
      </Card>

      <Card className="border-rose-200 dark:border-rose-800">
        <div className="mb-3 flex items-center gap-2">
          <Trash2 size={18} className="text-rose-600" aria-hidden="true" />
          <h3 className="font-display text-lg font-semibold text-rose-700 dark:text-rose-400">Delete all my data</h3>
        </div>
        <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">
          Removes every record, insight, plan, chat and story saved for {session?.email}. This cannot be undone.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={confirmDelete}
            onChange={(e) => setConfirmDelete(e.target.value)}
            placeholder='Type "DELETE" to confirm'
            aria-label="Type DELETE to confirm"
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
          />
          <Button variant="danger" onClick={wipe}>Delete everything</Button>
        </div>
      </Card>
      <ToastViewport toasts={toasts} dismiss={dismiss} />
    </div>
  );
}
