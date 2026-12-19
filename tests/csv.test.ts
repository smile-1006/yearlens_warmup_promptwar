import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseCsv,
  exportRecordsCsv,
  detectMapping,
  num,
  SAMPLE_CSV_FILENAME,
  SAMPLE_CSV_PUBLIC_PATH,
} from '../src/lib/csv.ts';

const samplePath = path.resolve(SAMPLE_CSV_PUBLIC_PATH);
const sampleText = fs.readFileSync(samplePath, 'utf8');

describe('csv parser & formula-safe exporter', () => {
  it('parses the bundled sample CSV into exactly 318 rows with 8 private rows and exact csvRow numbers', () => {
    const parsed = parseCsv(sampleText, SAMPLE_CSV_FILENAME);
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.records.length, 318);
    assert.equal(parsed.added, 318);
    assert.equal(parsed.skipped, 0);
    assert.equal(parsed.badDates, 0);

    const priv = parsed.records.filter((r) => r.private);
    assert.equal(priv.length, 8);
    assert.deepEqual(
      priv.map((r) => r.csvRow),
      [34, 65, 170, 241, 247, 253, 294, 300]
    );
  });

  it('skips duplicate rows and counts bad dates', () => {
    const csv = [
      'date,description,mood',
      '2026-01-01,Calm walk,4',
      '2026-01-01,Calm walk,4',
      'not-a-date,Broken row,3',
      '2026-01-02,Deep work,5',
    ].join('\n');
    const parsed = parseCsv(csv, 'test.csv');
    assert.equal(parsed.records.length, 2);
    assert.equal(parsed.skipped, 1);
    assert.equal(parsed.badDates, 1);
  });

  it('detects headers flexibly and rejects missing date column', () => {
    const map = detectMapping(['\uFEFFDay', 'Memo', 'Amount', 'Sleep_hours', 'Mood', 'Private']);
    assert.equal(map.date, 'day');
    assert.equal(map.text, 'memo');
    assert.equal(map.amount, 'amount');
    assert.equal(map.sleep, 'sleep_hours');

    const bad = parseCsv('note,value\nhello,42', 'bad.csv');
    assert.equal(bad.error, 'no-date-column');
  });

  it('parses currency strings cleanly and treats blank as undefined', () => {
    assert.equal(num('₹1,500'), 1500);
    assert.equal(num(''), undefined);
    assert.equal(num(null), undefined);
    assert.equal(num('abc'), undefined);
  });

  it('exports CSV with spreadsheet formula injection neutralized', () => {
    const parsed = parseCsv('date,description,spend_inr\n2026-01-01,"=HYPERLINK(""http://evil"")",100', 'evil.csv');
    const exported = exportRecordsCsv(parsed.records);
    assert.ok(exported.includes("'=HYPERLINK("));
    assert.ok(!exported.includes(',"=HYPERLINK('));
  });
});
