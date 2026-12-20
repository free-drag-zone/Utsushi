import { buildPlan, buildPlanFromUnits } from '../planner/planner';
import type { PlannerSettings, PlanUnit, TypingPlan } from '../planner/schema';
import { loadBrowserTokenizer } from './loader.browser';
import type { TokenizerAdapter } from './types';

export type WorkerRequest =
  | { id: string; type: 'init'; dictBaseUrl: string }
  | {
      id: string;
      type: 'buildPlan';
      dictBaseUrl: string;
      text: string;
      settings: Partial<PlannerSettings>;
      readingOverrides?: Record<number, string>;
    }
  | {
      id: string;
      type: 'rebuildFromUnits';
      text: string;
      units: PlanUnit[];
      settings: Partial<PlannerSettings>;
    };

export type WorkerResponse =
  | { id: string; ok: true; type: 'init' }
  | { id: string; ok: true; type: 'plan'; plan: TypingPlan }
  | { id: string; ok: false; error: string };

let cachedTokenizer: TokenizerAdapter | null = null;
let loadingPromise: Promise<TokenizerAdapter> | null = null;

async function ensureTokenizer(dictBaseUrl: string): Promise<TokenizerAdapter> {
  if (cachedTokenizer) return cachedTokenizer;
  if (!loadingPromise) {
    loadingPromise = loadBrowserTokenizer(dictBaseUrl).then((tok) => {
      cachedTokenizer = tok;
      return tok;
    });
  }
  return loadingPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'init') {
      await ensureTokenizer(req.dictBaseUrl);
      const res: WorkerResponse = { id: req.id, ok: true, type: 'init' };
      self.postMessage(res);
      return;
    }

    if (req.type === 'buildPlan') {
      const tokenizer = await ensureTokenizer(req.dictBaseUrl);
      const plan = buildPlan(req.text, tokenizer, req.settings, req.readingOverrides);
      const res: WorkerResponse = { id: req.id, ok: true, type: 'plan', plan };
      self.postMessage(res);
      return;
    }

    if (req.type === 'rebuildFromUnits') {
      const plan = buildPlanFromUnits(req.text, req.units, req.settings);
      const res: WorkerResponse = { id: req.id, ok: true, type: 'plan', plan };
      self.postMessage(res);
      return;
    }
  } catch (err) {
    const res: WorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(res);
  }
};
