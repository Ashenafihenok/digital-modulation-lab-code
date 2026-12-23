import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SimulationParams,
  SimulationResult,
  ValidationRow,
} from '../lib/simulation';
import type { ModulationId } from '../lib/modulations';
import type { WorkerRequest, WorkerResponse } from '../workers/simWorker';

export function useSimulationWorker() {
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const pendingRef = useRef(
    new Map<
      number,
      {
        resolve: (value: unknown) => void;
        reject: (err: Error) => void;
        onProgress?: (fraction: number, label?: string) => void;
        onValidationStep?: (done: number, total: number, row: ValidationRow) => void;
      }
    >()
  );
  const [workerReady, setWorkerReady] = useState(false);

  useEffect(() => {
    const worker = new Worker(
      new URL('../workers/simWorker.ts', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;
    setWorkerReady(true);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const entry = pendingRef.current.get(msg.requestId);
      if (!entry) return;

      if (msg.type === 'PROGRESS') {
        entry.onProgress?.(msg.fraction, msg.label);
        return;
      }
      if (msg.type === 'VALIDATION_STEP') {
        entry.onValidationStep?.(msg.done, msg.total, msg.row);
        return;
      }
      if (msg.type === 'SINGLE_DONE') {
        pendingRef.current.delete(msg.requestId);
        entry.resolve(msg.result);
        return;
      }
      if (msg.type === 'COMPARISON_DONE') {
        pendingRef.current.delete(msg.requestId);
        entry.resolve(msg.results);
        return;
      }
      if (msg.type === 'VALIDATION_DONE') {
        pendingRef.current.delete(msg.requestId);
        entry.resolve(msg.rows);
        return;
      }
      if (msg.type === 'ERROR') {
        pendingRef.current.delete(msg.requestId);
        entry.reject(new Error(msg.message));
      }
    };

    worker.onerror = (err) => {
      for (const [, entry] of pendingRef.current.entries()) {
        entry.reject(new Error(err.message || 'Simulation worker error'));
      }
      pendingRef.current.clear();
    };

    return () => {
      worker.terminate();
      workerRef.current = null;
      pendingRef.current.clear();
    };
  }, []);

  const runSingle = useCallback(
    (
      params: SimulationParams,
      onProgress?: (fraction: number, label?: string) => void
    ): Promise<SimulationResult> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.reject(new Error('Simulation worker is initializing.'));
      }
      const requestId = ++reqIdRef.current;
      return new Promise((resolve, reject) => {
        pendingRef.current.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
          onProgress,
        });
        const msg: WorkerRequest = { type: 'RUN_SINGLE', requestId, params };
        worker.postMessage(msg);
      });
    },
    []
  );

  const runComparison = useCallback(
    (
      args: {
        modIds: ModulationId[];
        ebN0Db: number;
        numBitsRequested: number;
        bitRateKbps: number;
        alpha: number;
        seed: string;
      },
      onProgress?: (fraction: number, label?: string) => void
    ): Promise<SimulationResult[]> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.reject(new Error('Simulation worker is initializing.'));
      }
      const requestId = ++reqIdRef.current;
      return new Promise((resolve, reject) => {
        pendingRef.current.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
          onProgress,
        });
        const msg: WorkerRequest = {
          type: 'RUN_COMPARISON',
          requestId,
          ...args,
        };
        worker.postMessage(msg);
      });
    },
    []
  );

  const runValidation = useCallback(
    (
      args: {
        modId: ModulationId;
        ebN0ListDb: number[];
        baseSeed: string;
        targetErrors: number;
        maxBits: number;
      },
      onValidationStep?: (done: number, total: number, row: ValidationRow) => void
    ): Promise<ValidationRow[]> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.reject(new Error('Simulation worker is initializing.'));
      }
      const requestId = ++reqIdRef.current;
      return new Promise((resolve, reject) => {
        pendingRef.current.set(requestId, {
          resolve: resolve as (v: unknown) => void,
          reject,
          onValidationStep,
        });
        const msg: WorkerRequest = {
          type: 'RUN_VALIDATION',
          requestId,
          ...args,
        };
        worker.postMessage(msg);
      });
    },
    []
  );

  return { workerReady, runSingle, runComparison, runValidation };
}
