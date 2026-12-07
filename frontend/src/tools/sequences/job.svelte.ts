import { Cancelled, type Runner } from "./runner";

/** One kind of result on a page: runs in the worker a moment after the input stops changing. */
export class Job<T> {
  busy = $state(false);
  progress = $state(0);
  error = $state("");
  result = $state.raw<T | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private token = 0;

  constructor(
    private runner: Runner,
    private channel: string,
  ) {}

  schedule(op: string, payload: unknown, delay = 250): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.run(op, payload), delay);
  }

  async run(op: string, payload: unknown): Promise<void> {
    clearTimeout(this.timer);
    const token = ++this.token;
    this.busy = true;
    this.progress = 0;
    this.error = "";
    try {
      const r = await this.runner.run<T>(this.channel, op, payload, (f) => {
        if (token === this.token) this.progress = f;
      });
      if (token !== this.token) return;
      this.result = r;
    } catch (e) {
      if (token !== this.token || e instanceof Cancelled) return;
      this.error = e instanceof Error ? e.message : "Something went wrong.";
    } finally {
      if (token === this.token) this.busy = false;
    }
  }

  clear(): void {
    clearTimeout(this.timer);
    this.token++;
    this.busy = false;
    this.result = null;
    this.error = "";
  }

  cancel(): void {
    clearTimeout(this.timer);
    this.token++;
    this.runner.cancel();
    this.busy = false;
  }
}
