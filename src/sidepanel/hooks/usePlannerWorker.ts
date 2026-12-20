import { useCallback, useEffect, useRef, useState } from 'react';
import type { WorkerRequest, WorkerResponse } from '../../dict/tokenizer.worker';
import type { PlannerSettings, PlanUnit, TypingPlan } from '../../planner/schema';

export type DictStatus = 'idle' | 'loading' | 'ready' | 'error';

interface PendingCall {
  resolve: (res: WorkerResponse) => void;
  reject: (err: Error) => void;
}

type WorkerPayload = WorkerRequest extends infer T
  ? T extends WorkerRequest
    ? Omit<T, 'id'>
    : never
  : never;

export function usePlannerWorker() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, PendingCall>>(new Map());
  const reqSeqRef = useRef(0);

  const [dictStatus, setDictStatus] = useState<DictStatus>('idle');
  const [workerError, setWorkerError] = useState<string | null>(null);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;

    const worker = new Worker(
      new URL('../../dict/tokenizer.worker.ts', import.meta.url),
      { type: 'module' },
    );

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const res = event.data;
      const pending = pendingRef.current.get(res.id);
      if (!pending) return;
      pendingRef.current.delete(res.id);
      if (res.ok) {
        pending.resolve(res);
      } else {
        pending.reject(new Error(res.error));
      }
    };

    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Planner worker error');
      setDictStatus('error');
      setWorkerError(err.message);
      for (const [, p] of pendingRef.current) {
        p.reject(err);
      }
      pendingRef.current.clear();
    };

    workerRef.current = worker;
    return worker;
  }, []);

  const callWorker = useCallback(
    (payload: WorkerPayload): Promise<WorkerResponse> => {
      const worker = ensureWorker();
      const id = `req_${++reqSeqRef.current}`;
      return new Promise((resolve, reject) => {
        pendingRef.current.set(id, { resolve, reject });
        worker.postMessage({ ...payload, id });
      });
    },
    [ensureWorker],
  );

  const getDictBaseUrl = useCallback((): string => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL('dict/');
    }
    return new URL('./dict/', window.location.href).href;
  }, []);

  const buildPlanAsync = useCallback(
    async (
      text: string,
      settings: Partial<PlannerSettings>,
      readingOverrides?: Record<number, string>,
    ): Promise<TypingPlan> => {
      setWorkerError(null);
      if (dictStatus === 'idle' || dictStatus === 'error') {
        setDictStatus('loading');
      }
      try {
        const res = await callWorker({
          type: 'buildPlan',
          dictBaseUrl: getDictBaseUrl(),
          text,
          settings,
          readingOverrides,
        });
        setDictStatus('ready');
        if (res.ok && res.type === 'plan') {
          return res.plan;
        }
        throw new Error('Unexpected worker response');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setDictStatus('error');
        setWorkerError(msg);
        throw err;
      }
    },
    [callWorker, dictStatus, getDictBaseUrl],
  );

  const rebuildFromUnitsAsync = useCallback(
    async (
      text: string,
      units: PlanUnit[],
      settings: Partial<PlannerSettings>,
    ): Promise<TypingPlan> => {
      setWorkerError(null);
      const res = await callWorker({
        type: 'rebuildFromUnits',
        text,
        units,
        settings,
      });
      if (res.ok && res.type === 'plan') {
        return res.plan;
      }
      throw new Error('Unexpected worker response');
    },
    [callWorker],
  );

  /** Terminates the worker to free IPADIC heap (~100MB+) when planning is done. */
  const releaseDictionaryMemory = useCallback(() => {
    const err = new Error('辞書メモリを解放したため計画作成を中断しました。');
    for (const [, pending] of pendingRef.current) {
      pending.reject(err);
    }
    pendingRef.current.clear();
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setDictStatus('idle');
  }, []);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  return {
    dictStatus,
    workerError,
    buildPlanAsync,
    rebuildFromUnitsAsync,
    releaseDictionaryMemory,
  };
}
