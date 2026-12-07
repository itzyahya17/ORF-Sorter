<script lang="ts" module>
  export type PairRow = { aStart: number; aEnd: number; bStart: number; bEnd: number; a: string; m: string; b: string };

  /** Cut a pairwise alignment into rows of `width` columns with positions at both ends. */
  export function pairRows(a: string, m: string, b: string, aFrom: number, bFrom: number, width: number): PairRow[] {
    const rows: PairRow[] = [];
    let ap = aFrom;
    let bp = bFrom;
    for (let i = 0; i < a.length; i += width) {
      const x = a.slice(i, i + width);
      const y = b.slice(i, i + width);
      const xn = x.replace(/-/g, "").length;
      const yn = y.replace(/-/g, "").length;
      rows.push({ aStart: ap, aEnd: ap + xn - 1, bStart: bp, bEnd: bp + yn - 1, a: x, m: m.slice(i, i + width), b: y });
      ap += xn;
      bp += yn;
    }
    return rows;
  }
</script>

<script lang="ts">
  let {
    rows,
    aName,
    bName,
    maxHeight = 520,
  }: { rows: PairRow[]; aName: string; bName: string; maxHeight?: number } = $props();

  const nameW = $derived(Math.min(14, Math.max(aName.length, bName.length, 5)));
  const numW = $derived(Math.max(...rows.map((r) => Math.max(String(r.aStart).length, String(r.bStart).length)), 1));
  const short = (s: string) => (s.length > nameW ? s.slice(0, nameW - 1) + "…" : s.padEnd(nameW));
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (scroll area must take keyboard focus) -->
<div class="pairblocks" style:max-height={`${maxHeight}px`} role="region" aria-label="Alignment" tabindex="0">
  {#each rows as r}
    <div class="blk">
      <div>{short(aName)} {String(r.aStart).padStart(numW)} <span class="s">{r.a}</span> {r.aEnd}</div>
      <div>{"".padEnd(nameW)} {"".padStart(numW)} <span class="m">{r.m}</span></div>
      <div>{short(bName)} {String(r.bStart).padStart(numW)} <span class="s">{r.b}</span> {r.bEnd}</div>
    </div>
  {/each}
</div>

<style>
  .pairblocks {
    overflow: auto;
    font: 13px/1.45 ui-monospace, "Cascadia Mono", Consolas, monospace;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 10px 12px;
    color: var(--ink2);
  }
  .blk {
    margin-bottom: 10px;
  }
  .blk div {
    white-space: pre;
  }
  .s {
    color: var(--ink);
  }
  .m {
    color: var(--std);
  }
</style>
