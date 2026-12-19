import { useState, useCallback, createContext, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastMsg {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

let nextId = 1;

export function useToasts() {
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: ToastMsg['kind'], text: string) => {
    const id = nextId++;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4500);
  }, [dismiss]);
  return { toasts, push, dismiss };
}

export function ToastViewport({ toasts, dismiss }: { toasts: ToastMsg[]; dismiss: (id: number) => void }) {
  const icon = { success: CheckCircle2, error: AlertCircle, info: Info };
  const color = {
    success: 'text-emerald-600 dark:text-emerald-400',
    error: 'text-rose-600 dark:text-rose-400',
    info: 'text-sky-600 dark:text-sky-400',
  };
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = icon[t.kind];
        return (
          <div key={t.id} className="flex items-start gap-2 rounded-xl border border-stone-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur dark:border-stone-700 dark:bg-stone-800/95">
            <Icon size={18} className={`mt-0.5 shrink-0 ${color[t.kind]}`} />
            <p className="text-sm text-stone-700 dark:text-stone-200">{t.text}</p>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="ml-2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300">
              <X size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export const ToastCtx = createContext<{ push: (k: ToastMsg['kind'], t: string) => void } | null>(null);

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-700 dark:bg-stone-800 ${className}`}>
      {children}
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }) {
  const tones = {
    neutral: 'bg-stone-100 text-stone-600 dark:bg-stone-700 dark:text-stone-300',
    green: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    amber: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
    red: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    blue: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Button({
  children, onClick, variant = 'primary', disabled, type = 'button', className = '', 'aria-label': ariaLabel,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'outline';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  'aria-label'?: string;
}) {
  const variants = {
    primary: 'bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50',
    ghost: 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700 disabled:opacity-50',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50',
    outline: 'border border-stone-300 text-stone-700 hover:bg-stone-50 dark:border-stone-600 dark:text-stone-200 dark:hover:bg-stone-700 disabled:opacity-50',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${variants[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-10 text-center dark:border-stone-600 dark:bg-stone-800/50">
      <h3 className="font-display text-lg font-semibold text-stone-800 dark:text-stone-100">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-stone-500 dark:text-stone-400">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-sm text-stone-500 dark:text-stone-400" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-300 border-t-primary-600" aria-hidden="true" />
      {label}…
    </div>
  );
}
