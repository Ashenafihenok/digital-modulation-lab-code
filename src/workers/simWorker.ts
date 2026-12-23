/// <reference lib="webworker" />

import {
  type SimulationParams,
  runMonteCarlo,
  runValidationSweep,
} from '../lib/simulation';
import type { ModulationId } from '../lib/modulations';

export type WorkerRequest =
  | {
      type: 'RUN_SINGLE';
      requestId: number;
      params: SimulationParams;
    }
  | {
      type: 'RUN_COMPARISON';
      requestId: number;
      modIds: ModulationId[];
      ebN0Db: number;
      numBitsRequested: number;
      bitRateKbps: number;
      alpha: number;
      seed: string;
    }
  | {
      type: 'RUN_VALIDATION';
      requestId: number;
      modId: ModulationId;
      ebN0ListDb: number[];
      baseSeed: string;
      targetErrors: number;
      maxBits: number;
    };

export type WorkerResponse =
  | {
      type: 'PROGRESS';
      requestId: number;
      fraction: number;
      label?: string;
    }
  | {
      type: 'SINGLE_DONE';
      requestId: number;
      result: ReturnType<typeof runMonteCarlo>;
    }
  | {
      type: 'COMPARISON_DONE';
      requestId: number;
      results: Array<ReturnType<typeof runMonteCarlo>>;
    }
  | {
      type: 'VALIDATION_STEP';
      requestId: number;
      done: number;
      total: number;
      row: ReturnType<typeof runValidationSweep>[number];
    }
  | {
      type: 'VALIDATION_DONE';
      requestId: number;
      rows: ReturnType<typeof runValidationSweep>;
    }
  | {
      type: 'ERROR';
      requestId: number;
      message: string;
    };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'RUN_SINGLE') {
      const result = runMonteCarlo(msg.params, (fraction) => {
        ctx.postMessage({
          type: 'PROGRESS',
          requestId: msg.requestId,
          fraction,
          label: `Simulating ${msg.params.modId}…`,
        } satisfies WorkerResponse);
      });
      // Transfer scatter buffers for zero-copy performance
      const transfer: Transferable[] = [
        result.scatter.rxI.buffer,
        result.scatter.rxQ.buffer,
        result.scatter.isError.buffer,
        result.scatter.txIndex.buffer,
      ];
      ctx.postMessage(
        {
          type: 'SINGLE_DONE',
          requestId: msg.requestId,
          result,
        } satisfies WorkerResponse,
        transfer
      );
      return;
    }

    if (msg.type === 'RUN_COMPARISON') {
      const results: Array<ReturnType<typeof runMonteCarlo>> = [];
      const transfer: Transferable[] = [];
      for (let i = 0; i < msg.modIds.length; i++) {
        const modId = msg.modIds[i];
        ctx.postMessage({
          type: 'PROGRESS',
          requestId: msg.requestId,
          fraction: i / msg.modIds.length,
          label: `Simulating ${modId} (${i + 1}/${msg.modIds.length})…`,
        } satisfies WorkerResponse);
        const res = runMonteCarlo({
          modId,
          ebN0Db: msg.ebN0Db,
          numBitsRequested: msg.numBitsRequested,
          bitRateKbps: msg.bitRateKbps,
          alpha: msg.alpha,
          seed: `${msg.seed}-${modId}`,
        });
        results.push(res);
        transfer.push(
          res.scatter.rxI.buffer,
          res.scatter.rxQ.buffer,
          res.scatter.isError.buffer,
          res.scatter.txIndex.buffer
        );
      }
      ctx.postMessage(
        {
          type: 'COMPARISON_DONE',
          requestId: msg.requestId,
          results,
        } satisfies WorkerResponse,
        transfer
      );
      return;
    }

    if (msg.type === 'RUN_VALIDATION') {
      const rows = runValidationSweep(
        msg.modId,
        msg.ebN0ListDb,
        msg.baseSeed,
        msg.targetErrors,
        msg.maxBits,
        (done, total, row) => {
          ctx.postMessage({
            type: 'VALIDATION_STEP',
            requestId: msg.requestId,
            done,
            total,
            row,
          } satisfies WorkerResponse);
        }
      );
      ctx.postMessage({
        type: 'VALIDATION_DONE',
        requestId: msg.requestId,
        rows,
      } satisfies WorkerResponse);
    }
  } catch (err) {
    ctx.postMessage({
      type: 'ERROR',
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : String(err),
    } satisfies WorkerResponse);
  }
};
