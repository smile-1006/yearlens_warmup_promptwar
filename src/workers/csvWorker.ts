import { parseCsv } from '../lib/csv';
import { monthlyStats, computeDrainScores } from '../lib/stats';
import type { CategoryMappingRule } from '../lib/types';

self.onmessage = (
  e: MessageEvent<{ text: string; fileName: string; mappingRules: CategoryMappingRule[] }>
) => {
  const { text, fileName, mappingRules } = e.data;
  self.postMessage({ type: 'progress', message: 'Parsing CSV rows…' });
  const parsed = parseCsv(text, fileName, mappingRules);
  if (!parsed.error && parsed.records.length > 0) {
    self.postMessage({ type: 'progress', message: 'Computing monthly stats…' });
    const stats = monthlyStats(parsed.records);
    computeDrainScores(stats);
  }
  self.postMessage({ type: 'done', parsed });
};
