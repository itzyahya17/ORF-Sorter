import { JobError } from "./jobs";

export type Phase = "idle" | "submitting" | "waiting" | "fetching" | "done" | "error";

/** State of one job at EBI or NCBI, with a clock for the page. */
export class RemoteJob {
  phase = $state<Phase>("idle");
  status = $state("");
  jobId = $state("");
  error = $state("");
  startedAt = $state(0);
  now = $state(Date.now());
  nextCheckAt = $state(0);
  private ctrl: AbortController | null = null;
  private clock: ReturnType<typeof setInterval> | undefined;

  get busy(): boolean {
    return this.phase === "submitting" || this.phase === "waiting" || this.phase === "fetching";
  }

  get elapsed(): number {
    return this.startedAt ? Math.max(0, this.now - this.startedAt) : 0;
  }

  get nextIn(): number {
    return this.nextCheckAt ? Math.max(0, Math.round((this.nextCheckAt - this.now) / 1000)) : 0;
  }

  /** Run `work`; it gets a signal that Cancel aborts. */
  async run<T>(work: (signal: AbortSignal) => Promise<T>, startedAt = Date.now()): Promise<T | null> {
    this.cancel();
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.phase = "submitting";
    this.error = "";
    this.status = "";
    this.jobId = "";
    this.startedAt = startedAt;
    this.nextCheckAt = 0;
    this.clock = setInterval(() => (this.now = Date.now()), 1000);
    try {
      const out = await work(ctrl.signal);
      if (this.ctrl !== ctrl) return null;
      this.phase = "done";
      return out;
    } catch (e) {
      if (ctrl.signal.aborted) return null;
      this.phase = "error";
      this.error = e instanceof JobError || e instanceof Error ? e.message : "Something went wrong.";
      return null;
    } finally {
      if (this.ctrl === ctrl) {
        clearInterval(this.clock);
        this.ctrl = null;
      }
    }
  }

  cancel(): void {
    this.ctrl?.abort();
    this.ctrl = null;
    clearInterval(this.clock);
    if (this.busy) this.phase = "idle";
  }
}

export function clock(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
