import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import type { StoryResult } from '../lib/types';

export default function SharePage({ shared, invalid }: { shared?: StoryResult | null; invalid?: boolean }) {
  return (
    <div className="min-h-screen bg-stone-50 px-4 py-12 dark:bg-stone-900">
      <main className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center justify-center gap-2">
          <Sparkles size={22} className="text-primary-600 dark:text-primary-400" aria-hidden="true" />
          <span className="font-display text-xl font-bold text-stone-900 dark:text-stone-50">yearlin</span>
        </div>

        {invalid || !shared ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center dark:border-stone-700 dark:bg-stone-800">
            <p className="text-stone-700 dark:text-stone-200">This share link is broken or incomplete.</p>
            <Link to="/login" className="mt-4 inline-block text-sm font-medium text-primary-700 hover:underline dark:text-primary-300">
              Go to yearlin
            </Link>
          </div>
        ) : (
          <article className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm dark:border-stone-700 dark:bg-stone-800">
            <h1 className="font-display text-2xl font-bold text-stone-900 dark:text-stone-50">{shared.title}</h1>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {new Date(shared.createdAt).toLocaleDateString()} · shared via yearlin
            </p>
            <div className="mt-6 space-y-4">
              {shared.body.split(/\n\n+/).map((para, i) => (
                <p key={i} className="whitespace-pre-wrap text-[15px] leading-relaxed text-stone-700 dark:text-stone-200">
                  {para}
                </p>
              ))}
            </div>
          </article>
        )}
        <p className="mt-8 text-center text-xs text-stone-500 dark:text-stone-400">
          Shared stories are read-only and contain no private data.
        </p>
      </main>
    </div>
  );
}
