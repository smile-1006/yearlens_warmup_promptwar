import { parseCsv, type ParsedFiles } from './csv';
import type { CategoryMappingRule } from './types';

/** Parse a CSV file off the main thread in a Web Worker when available. */
export async function parseCsvInWorker(
  text: string,
  fileName: string,
  mappingRules: CategoryMappingRule[] = [],
  onProgress?: (msg: string) => void
): Promise<ParsedFiles> {
  if (typeof Worker === 'undefined') {
    return parseCsv(text, fileName, mappingRules);
  }

  return new Promise((resolve) => {
    try {
      const worker = new Worker(new URL('../workers/csvWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (e: MessageEvent<{ type: string; message?: string; parsed?: ParsedFiles }>) => {
        if (e.data.type === 'progress' && e.data.message) {
          onProgress?.(e.data.message);
        } else if (e.data.type === 'done' && e.data.parsed) {
          worker.terminate();
          resolve(e.data.parsed);
        }
      };
      worker.onerror = () => {
        worker.terminate();
        resolve(parseCsv(text, fileName, mappingRules));
      };
      worker.postMessage({ text, fileName, mappingRules });
    } catch {
      resolve(parseCsv(text, fileName, mappingRules));
    }
  });
}
