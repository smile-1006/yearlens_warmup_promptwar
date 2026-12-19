import { useState } from 'react';
import { KeyRound, Trash2, MailCheck, HelpCircle, ShieldCheck } from 'lucide-react';
import { useStore } from '../store/store';
import { Card, Button, Badge } from '../components/ui';
import { useToast } from '../components/toast';
import {
  getClaudeKey,
  setClaudeKey,
  getClaudeModel,
  setClaudeModel,
} from '../lib/storage';
import { callClaude } from '../lib/claude';

const STEPS = [
  'Create a free account at emailjs.com.',
  'Add an Email Service (Gmail, Outlook, etc.) and connect your inbox.',
  'Create an email template using {{to_email}}, {{to_name}}, and {{otp_code}}. Subject: "Your yearlin verification code". Body: "Your code is {{otp_code}}. It expires in 5 minutes."',
  'Copy the Service ID, Template ID, and Public Key from the EmailJS dashboard.',
  'Put them in a .env file as VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_TEMPLATE_ID, and VITE_EMAILJS_PUBLIC_KEY, then rebuild yearlin.',
];

export default function SettingsPage() {
  const { session, clearAllData } = useStore();
  const { push } = useToast();
  const [key, setKey] = useState(() => getClaudeKey());
  const [model, setModel] = useState(() => getClaudeModel());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState('');

  const saveKey = (v: string) => {
    setKey(v);
    setClaudeKey(v);
  };

  const saveModel = (v: string) => {
    setModel(v);
    setClaudeModel(v);
  };

  const test = async () => {
    if (!key.trim()) {
      setTestResult('Enter a key first.');
      return;
    }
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
    if (confirmDelete.trim() !== 'DELETE') {
      push('error', 'Type DELETE in the box to confirm.');
      return;
    }
    clearAllData();
    setConfirmDelete('');
    push('success', 'All saved data for this account was deleted.');
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">Settings</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-300">
          Signed in as <strong>{session?.name}</strong> ({session?.email}).
        </p>
      </div>

      <Card>
        <div className="mb-3 flex items-center gap-2">
          <KeyRound size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">AI engine (optional)</h2>
        </div>
        <p className="mb-4 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Your optional API key is kept in <strong>sessionStorage</strong> only and clears automatically when you close this tab.
        </p>
        <div className="flex flex-col gap-4">
          <div>
            <label htmlFor="apikey" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-200">
              Anthropic API key
            </label>
            <input
              id="apikey"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => saveKey(e.target.value)}
              placeholder="sk-ant-…"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <div>
            <label htmlFor="model" className="mb-1 block text-sm font-medium text-stone-700 dark:text-stone-200">
              Model name
            </label>
            <input
              id="model"
              type="text"
              value={model}
              onChange={(e) => saveModel(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-700"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={test} disabled={testing || !key.trim()}>
              {testing ? 'Testing…' : 'Test connection'}
            </Button>
            {testResult && (
              <Badge tone={testResult.includes('works') ? 'green' : 'red'}>{testResult}</Badge>
            )}
          </div>
          <p className="text-xs text-stone-600 dark:text-stone-400">
            Without a key, every feature uses the built-in Local engine offline with zero external calls.
          </p>
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MailCheck size={18} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-50">
              Enable real email OTP
            </h2>
          </div>
          <Button
            variant="ghost"
            onClick={() => setShowSteps((s) => !s)}
            aria-expanded={showSteps}
            aria-controls="emailjs-steps"
          >
            <HelpCircle size={16} aria-hidden="true" /> {showSteps ? 'Hide' : 'Show'} 5 steps
          </Button>
        </div>
        {showSteps && (
          <ol id="emailjs-steps" className="list-decimal space-y-2 pl-5 text-sm text-stone-700 dark:text-stone-300">
            {STEPS.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        )}
      </Card>

      <Card className="border-rose-200 dark:border-rose-800">
        <div className="mb-3 flex items-center gap-2">
          <Trash2 size={18} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <h2 className="font-display text-lg font-semibold text-rose-700 dark:text-rose-400">
            Delete all my data
          </h2>
        </div>
        <p className="mb-3 text-sm text-stone-600 dark:text-stone-300">
          Removes every record, insight, plan, chat, and story saved for {session?.email}. This cannot be undone.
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
    </div>
  );
}
