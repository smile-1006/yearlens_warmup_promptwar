import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  parseCsv,
  exportRecordsCsv,
  detectMapping,
  num,
  parseCategoryMappingCsv,
  parseDataDictionaryCsv,
  matchNarration,
  isSafeRegexPattern,
  SAMPLE_CSV_FILENAME,
  SAMPLE_CSV_PUBLIC_PATH,
  MASTER_CSV_FILENAME,
  MASTER_CSV_PUBLIC_PATH,
  MAPPING_CSV_PUBLIC_PATH,
  DICTIONARY_CSV_PUBLIC_PATH,
} from '../src/lib/csv.ts';
import { computeFinanceSummary, groupLinkedEvents } from '../src/lib/stats.ts';
import { localInsights, localAnswer } from '../src/lib/localEngine.ts';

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

  it('parses yearwise_master_2026.csv, dedupes on row_id, maps raw_narration, and computes finance insights', () => {
    const mappingText = fs.readFileSync(path.resolve(MAPPING_CSV_PUBLIC_PATH), 'utf8');
    const dictText = fs.readFileSync(path.resolve(DICTIONARY_CSV_PUBLIC_PATH), 'utf8');
    const masterText = fs.readFileSync(path.resolve(MASTER_CSV_PUBLIC_PATH), 'utf8');

    const rules = parseCategoryMappingCsv(mappingText);
    const dict = parseDataDictionaryCsv(dictText);
    assert.ok(rules.length >= 50);
    assert.ok(dict.length >= 20);

    const matched = matchNarration('NEFT-STATE STARTUP CELL-770092013', rules);
    assert.equal(matched?.merchant_clean, 'State Startup Cell');
    assert.equal(matched?.subcategory, 'grant');

    const parsed = parseCsv(masterText, MASTER_CSV_FILENAME, rules);
    assert.equal(parsed.error, undefined);
    assert.equal(parsed.skipped, 3); // R0013, R0360, R0632 intentionally repeat
    assert.equal(parsed.records.length, 686);

    const fin = computeFinanceSummary(parsed.records);
    assert.equal(fin.hasFinanceSchema, true);
    assert.ok(fin.netSpending > 0);
    assert.ok(fin.refundTotal > 0);
    assert.ok(fin.transferTotal > 0);
    assert.ok(fin.investmentTotal > 0);
    assert.equal(fin.oneOffIncome, 100000 + 25000 + 150000); // F&F + prize + grant
    assert.equal(fin.cardInterestTotal, 1380);
    assert.ok(fin.runwayMonths != null && fin.runwayMonths > 0);

    const linked = groupLinkedEvents(parsed.records);
    assert.ok(linked.some((g) => g.linkId === 'EVT-RESIGN' && g.records.length >= 3));
    assert.ok(linked.some((g) => g.linkId === 'EVT-CARDBILL' && g.records.length >= 2));

    const ins = localInsights({ records: parsed.records, corrections: [] });
    assert.ok(ins.insights.some((i) => /savings rate/i.test(i.title)));
    assert.ok(ins.insights.some((i) => /burn rate/i.test(i.title)));
    assert.ok(ins.insights.some((i) => /runway/i.test(i.title)));
    assert.ok(ins.insights.some((i) => /recurring run-rate/i.test(i.title)));
    assert.ok(ins.insights.some((i) => /card interest/i.test(i.title)));

    const qa = localAnswer('What is my savings rate and burn rate?', { records: parsed.records, corrections: [] });
    assert.ok(qa.text.includes('%'));

    assert.equal(isSafeRegexPattern('LANDLORD|SHARMA'), true);
    assert.equal(isSafeRegexPattern('(a+)+'), false);
    assert.equal(isSafeRegexPattern('x'.repeat(201)), false);
  });
});
