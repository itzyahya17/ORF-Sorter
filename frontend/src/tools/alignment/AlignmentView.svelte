<script lang="ts" module>
  export type Colouring = "residue" | "conserved" | "none";

  const PROTEIN_GROUP: Record<string, string> = {};
  for (const c of "AILMFWVC") PROTEIN_GROUP[c] = "hyd";
  for (const c of "KR") PROTEIN_GROUP[c] = "pos";
  for (const c of "DE") PROTEIN_GROUP[c] = "neg";
  for (const c of "NQST") PROTEIN_GROUP[c] = "pol";
  PROTEIN_GROUP.G = "gly";
  PROTEIN_GROUP.P = "pro";
  for (const c of "HY") PROTEIN_GROUP[c] = "aro";
  const DNA_GROUP: Record<string, string> = { A: "na", C: "nc", G: "ng", T: "nt", U: "nt" };
</script>

<script lang="ts">
  import { onDestroy } from "svelte";
  import { conservationLine, type AlignRecord } from "./align";

  let {
    records,
    kind,
    conservation,
    colouring = "residue",
    height = 480,
  }: {
    records: AlignRecord[];
    kind: "dna" | "protein";
    conservation: number[];
    colouring?: Colouring;
    height?: number;
  } = $props();

  const LINE = 18;
  let box: HTMLDivElement | undefined = $state();
  let probe: HTMLSpanElement | undefined = $state();
  let width = $state(600);
  let charW = $state(8);
  let scrollTop = $state(0);

  const nameChars = $derived(Math.min(18, Math.max(4, ...records.map((r) => r.id.length))));
  const L = $derived(records[0]?.seq.length || 0);
  const numChars = $derived(String(L).length + 1);
  // Letters per line: what fits, rounded down to tens.
  const perLine = $derived(
    Math.max(10, Math.floor((width - 24 - (nameChars + numChars + 3) * charW) / charW / 10) * 10),
  );
  const blocks = $derived(Math.ceil(L / perLine));
  const blockH = $derived((records.length + 3) * LINE);
  const first = $derived(Math.max(0, Math.floor(scrollTop / blockH) - 1));
  const last = $derived(Math.min(blocks - 1, Math.ceil((scrollTop + height) / blockH) + 1));
  const visible = $derived(Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i));
  const marks = $derived(conservationLine(records.map((r) => r.seq), kind));

  // Residue counts before each block, so each line can show its end position.
  const offsets = $derived.by(() => {
    const out: Int32Array[] = [];
    for (const r of records) {
      const a = new Int32Array(blocks + 1);
      let n = 0;
      for (let b = 0; b < blocks; b++) {
        a[b] = n;
        const part = r.seq.slice(b * perLine, (b + 1) * perLine);
        for (let i = 0; i < part.length; i++) if (part[i] !== "-") n++;
      }
      a[blocks] = n;
      out.push(a);
    }
    return out;
  });

  let ro: ResizeObserver | undefined;
  $effect(() => {
    if (!box) return;
    ro = new ResizeObserver(() => {
      width = box!.clientWidth;
      if (probe) charW = probe.getBoundingClientRect().width / 10 || 8;
    });
    ro.observe(box);
    return () => ro?.disconnect();
  });
  onDestroy(() => ro?.disconnect());

  function cls(ch: string, col: number): string {
    if (ch === "-" || colouring === "none") return "";
    if (colouring === "conserved" && conservation[col] < 0.5) return "";
    return (kind === "dna" ? DNA_GROUP : PROTEIN_GROUP)[ch] || "";
  }

  /** Runs of letters with the same colour become one span, so a block stays light. */
  function runs(seq: string, start: number): { c: string; t: string }[] {
    const out: { c: string; t: string }[] = [];
    let cur = "";
    let buf = "";
    for (let i = 0; i < seq.length; i++) {
      const c = cls(seq[i], start + i);
      if (c !== cur && buf) {
        out.push({ c: cur, t: buf });
        buf = "";
      }
      cur = c;
      buf += seq[i];
    }
    if (buf) out.push({ c: cur, t: buf });
    return out;
  }

  function ruler(start: number, len: number): string {
    let s = "";
    for (let i = 0; i < len; i += 10) {
      const label = String(start + i + 1);
      s += label.padEnd(10, " ");
    }
    return s.slice(0, len + 6);
  }

  function bar(start: number, len: number): string {
    // Eight steps of height, from the conservation of each column.
    const steps = " ▁▂▃▄▅▆▇█";
    let s = "";
    for (let i = start; i < start + len && i < L; i++) s += steps[Math.round(conservation[i] * 8)];
    return s;
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (scroll area must take keyboard focus) -->
<div
  class="aview"
  bind:this={box}
  style:height={`${Math.min(height, blocks * blockH + 8)}px`}
  onscroll={(e) => (scrollTop = (e.currentTarget as HTMLDivElement).scrollTop)}
  role="region"
  aria-label="Alignment"
  tabindex="0"
>
  <span class="probe" bind:this={probe} aria-hidden="true">MMMMMMMMMM</span>
  <div class="spacer" style:height={`${blocks * blockH}px`}>
    {#each visible as b (b)}
      {@const start = b * perLine}
      <div class="block" style:top={`${b * blockH}px`}>
        <div class="line ruler"><span class="name" style:width={`${nameChars}ch`}></span><span class="seq">{ruler(start, Math.min(perLine, L - start))}</span></div>
        {#each records as r, k}
          <div class="line">
            <span class="name" style:width={`${nameChars}ch`} title={r.id}>{r.id}</span>
            <span class="seq">{#each runs(r.seq.slice(start, start + perLine), start) as run}<span class={run.c}>{run.t}</span>{/each}</span>
            <span class="end">{offsets[k][b + 1]}</span>
          </div>
        {/each}
        <div class="line marks"><span class="name" style:width={`${nameChars}ch`}></span><span class="seq">{marks.slice(start, start + perLine)}</span></div>
        <div class="line cons" title="Conservation"><span class="name" style:width={`${nameChars}ch`}></span><span class="seq">{bar(start, perLine)}</span></div>
      </div>
    {/each}
  </div>
</div>

<style>
  .aview {
    position: relative;
    overflow: auto;
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    background: var(--panel);
    font: 13px/18px ui-monospace, "Cascadia Mono", Consolas, monospace;
    contain: content;
    min-height: 120px;
  }
  .aview:focus-visible {
    outline: 2px solid var(--std);
  }
  .probe {
    position: absolute;
    visibility: hidden;
    white-space: pre;
  }
  .spacer {
    position: relative;
  }
  .block {
    position: absolute;
    left: 0;
    right: 0;
    padding: 0 12px;
  }
  .line {
    display: flex;
    gap: 1ch;
    white-space: pre;
    height: 18px;
  }
  .name {
    display: inline-block;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--ink2);
    flex-shrink: 0;
  }
  .ruler .seq,
  .end {
    color: var(--ink3);
  }
  .marks .seq {
    color: var(--ink2);
  }
  .cons .seq {
    color: var(--std);
  }
  .seq span {
    border-radius: 1px;
  }
  /* Colours close to Clustal X groups, softened so text stays readable in both themes. */
  .hyd { background: color-mix(in srgb, #3b82f6 28%, transparent); }
  .pos { background: color-mix(in srgb, #ef4444 28%, transparent); }
  .neg { background: color-mix(in srgb, #c026d3 26%, transparent); }
  .pol { background: color-mix(in srgb, #16a34a 26%, transparent); }
  .gly { background: color-mix(in srgb, #f59e0b 32%, transparent); }
  .pro { background: color-mix(in srgb, #eab308 34%, transparent); }
  .aro { background: color-mix(in srgb, #06b6d4 30%, transparent); }
  .na { background: color-mix(in srgb, #16a34a 30%, transparent); }
  .nc { background: color-mix(in srgb, #3b82f6 30%, transparent); }
  .ng { background: color-mix(in srgb, #f59e0b 34%, transparent); }
  .nt { background: color-mix(in srgb, #ef4444 28%, transparent); }
</style>
