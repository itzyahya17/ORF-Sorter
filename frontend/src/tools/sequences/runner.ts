/** Runs jobs in a worker. Starting a job on a channel drops the older result on that channel. */

type Pending = { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (f: number, note?: string) => void };

export class Cancelled extends Error {
  constructor() {
    super("Cancelled");
  }
}

export type Runner = {
  run<T>(channel: string, op: string, payload: unknown, onProgress?: (f: number, note?: string) => void): Promise<T>;
  /** Stop whatever is running (the worker restarts on the next job). */
  cancel(): void;
  destroy(): void;
};

const seqWorker = () => new Worker(new URL("./seq.worker.ts", import.meta.url), { type: "module" });

/** `makeWorker` picks the worker file, so other sections can reuse this runner. */
export function createRunner(makeWorker: () => Worker = seqWorker): Runner {
  let worker: Worker | null = null;
  let next = 1;
  const pending = new Map<number, Pending>();
  const latest = new Map<string, number>();

  function boot(): Worker {
    if (worker) return worker;
    worker = makeWorker();
    worker.onmessage = (e: MessageEvent) => {
      const { id, type } = e.data;
      const p = pending.get(id);
      if (!p) return;
      if (type === "progress") return p.onProgress?.(e.data.value, e.data.note);
      pending.delete(id);
      if (type === "done") p.resolve(e.data.result);
      else p.reject(new Error(e.data.message || "The job failed."));
    };
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || "The worker stopped."));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    return worker;
  }

  function cancel() {
    worker?.terminate();
    worker = null;
    for (const p of pending.values()) p.reject(new Cancelled());
    pending.clear();
  }

  return {
    run<T>(channel: string, op: string, payload: unknown, onProgress?: (f: number, note?: string) => void): Promise<T> {
      const id = next++;
      latest.set(channel, id);
      return new Promise<T>((resolve, reject) => {
        pending.set(id, {
          resolve: (v) => (latest.get(channel) === id ? resolve(v) : reject(new Cancelled())),
          reject,
          onProgress,
        });
        boot().postMessage({ id, op, payload });
      });
    },
    cancel,
    destroy: cancel,
  };
}
