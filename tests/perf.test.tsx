// @vitest-environment jsdom
import { describe, it, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { render, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { parseCsv } from '../src/lib/csv.ts';
import { claudeInsights, clearAiCache } from '../src/lib/claude.ts';
import DataPage from '../src/pages/DataPage.tsx';
import { StoreProvider } from '../src/store/store.tsx';
import { ToastCtx } from '../src/components/ui.tsx';
import type { YearRecord } from '../src/lib/types.ts';

describe('performance & virtualization', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAiCache();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
    cleanup();
  });

  it('parses 5,000 CSV rows in under 2000ms', () => {
    const lines = ['row_id,date,source,category,description,direction,amount_inr,private'];
    for (let i = 1; i <= 5000; i++) {
      const m = String(((i - 1) % 12) + 1).padStart(2, '0');
      const d = String(((i - 1) % 28) + 1).padStart(2, '0');
      lines.push(`R${i},2026-${m}-${d},bank,groceries,Item ${i},expense,250,no`);
    }
    const csv = lines.join('\n');
    const t0 = performance.now();
    const parsed = parseCsv(csv, 'perf_5000.csv');
    const elapsed = performance.now() - t0;

    assert.equal(parsed.error, undefined);
    assert.equal(parsed.records.length, 5000);
    assert.ok(elapsed < 2000, `Expected <2000ms, got ${elapsed.toFixed(1)}ms`);
  });

  it('returns cached AI result without a second fetch', async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ summary: 'Ok.', insights: [], thin_evidence: [] }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const recs: YearRecord[] = [
      {
        id: 'E1',
        date: '2026-01-01',
        source: 'journal',
        category: 'mood',
        description: 'Good day',
        private: false,
        file: 't.csv',
      },
    ];
    await claudeInsights({ key: 'k', model: 'gemini-2.5-flash' }, recs, []);
    await claudeInsights({ key: 'k', model: 'gemini-2.5-flash' }, recs, []);
    assert.equal(calls, 1);
  });

  it('virtualizes Data Ledger table to render fewer DOM rows than data rows', async () => {
    const recs: YearRecord[] = Array.from({ length: 200 }, (_, i) => ({
      id: `E${i + 1}`,
      csvRow: i + 2,
      date: '2026-01-15',
      source: 'bank',
      category: 'groceries',
      description: `Row ${i + 1}`,
      private: false,
      file: 'yearwise_master_2026.csv',
    }));

    const hash = 'testuserhash';
    localStorage.setItem(
      'yearlin:session',
      JSON.stringify({ email: 'a@b.com', name: 'A', userHash: hash, token: 'tok', loginAt: Date.now() })
    );
    localStorage.setItem(
      `yearlin:${hash}:customDatasets`,
      JSON.stringify([
        {
          id: 'virtual.csv',
          filename: 'virtual.csv',
          title: 'Virtual',
          kind: 'ledger',
          description: '200 rows',
          bundled: false,
          records: recs,
          added: 200,
          skipped: 0,
          badDates: 0,
        },
      ])
    );
    localStorage.setItem(`yearlin:${hash}:activeCsvId`, JSON.stringify('virtual.csv'));

    globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;

    const { container } = render(
      <MemoryRouter>
        <ToastCtx.Provider value={{ push: () => {} }}>
          <StoreProvider>
            <DataPage />
          </StoreProvider>
        </ToastCtx.Provider>
      </MemoryRouter>
    );

    // Wait briefly for StoreProvider effect to settle
    await new Promise((r) => setTimeout(r, 50));
    const renderedRows = container.querySelectorAll('tbody tr').length;
    assert.ok(renderedRows < 200, `Expected < 200 DOM rows, got ${renderedRows}`);
  });
});
