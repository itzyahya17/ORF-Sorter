<script lang="ts" module>
  import type { MapColors } from "./map";

  export function mapScreenColors(): MapColors {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
    return { ink: v("--ink", "#111"), muted: v("--ink2", "#4a5866"), grid: v("--rule", "#dde3ea"), select: v("--ink", "#111") };
  }

  export const MAP_PRINT: MapColors = { ink: "#111", muted: "#4a5866", grid: "#d5dbe2", bg: "#fff", select: "#111" };
</script>

<script lang="ts">
  import type { Feature } from "./features";
  import { bp, genomeMapSvg, type View } from "./map";

  let {
    names,
    lengths,
    features,
    lanes,
    selected = $bindable(null),
    seq = $bindable(""),
    view = $bindable({ from: 1, to: 1 }),
  }: {
    names: string[];
    lengths: Record<string, number>;
    features: Feature[];
    lanes: string[];
    selected?: Feature | null;
    seq?: string;
    view?: View;
  } = $props();

  let width = $state(700);
  let theme = $state(0);
  let box: HTMLDivElement | undefined = $state();

  $effect(() => {
    const mo = new MutationObserver(() => theme++);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => mo.disconnect();
  });

  // A new result (new names) starts on its first sequence, whole.
  $effect(() => {
    if (!names.includes(seq)) {
      seq = names[0] || "";
      whole();
    }
  });

  const length = $derived(lengths[seq] || 1);
  const here = $derived(features.filter((f) => f.seqid === seq));
  const pic = $derived.by(() => {
    void theme;
    return genomeMapSvg({ features: here, view, width, lanes, colors: mapScreenColors(), selected, title: `Map of ${seq}, ${bp(view.from)} to ${bp(view.to)}` });
  });

  function whole() {
    view = { from: 1, to: lengths[seq] || 1 };
  }

  function setView(from: number, to: number) {
    const span = Math.max(Math.min(200, length), Math.min(length, to - from));
    let a = Math.round(from);
    if (a < 1) a = 1;
    if (a + span > length + 1) a = Math.max(1, length + 1 - span);
    view = { from: a, to: Math.min(length, a + span - 1) };
  }

  function zoom(factor: number, at = 0.5) {
    const span = view.to - view.from + 1;
    const next = span * factor;
    const centre = view.from + span * at;
    setView(centre - next * at, centre - next * at + next);
  }

  const frac = (clientX: number) => {
    const r = box!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left - 12) / Math.max(1, r.width - 24)));
  };

  function onWheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8, frac(e.clientX));
    } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
      e.preventDefault();
      const d = e.shiftKey ? e.deltaY : e.deltaX;
      const span = view.to - view.from + 1;
      setView(view.from + (d / width) * span, view.from + (d / width) * span + span);
    }
  }

  // Drag to move, pinch to zoom, tap to pick.
  const pointers = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number; view: View; dist: number; moved: boolean } | null = null;

  function onDown(e: PointerEvent) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pts = [...pointers.values()];
    start = { x: e.clientX, y: e.clientY, view: { ...view }, dist: pts.length === 2 ? Math.abs(pts[0].x - pts[1].x) : 0, moved: false };
  }

  function onMove(e: PointerEvent) {
    if (!start || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.values()];
    const span = start.view.to - start.view.from + 1;
    if (pts.length === 2 && start.dist > 10) {
      const d = Math.abs(pts[0].x - pts[1].x);
      const mid = frac((pts[0].x + pts[1].x) / 2);
      const next = (span * start.dist) / Math.max(10, d);
      const centre = start.view.from + span * mid;
      setView(centre - next * mid, centre - next * mid + next);
      start.moved = true;
      return;
    }
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > 4 || Math.abs(e.clientY - start.y) > 4) start.moved = true;
    if (start.moved && pts.length === 1) {
      const shift = (-dx / Math.max(1, width - 24)) * span;
      setView(start.view.from + shift, start.view.from + shift + span);
    }
  }

  function onUp(e: PointerEvent) {
    const was = start;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) start = null;
    if (!was || was.moved || e.type === "pointercancel") return;
    const r = box!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const hit = pic.hits.find((h) => x >= h.x0 - 2 && x <= h.x1 + 2 && y >= h.y && y <= h.y + h.h);
    selected = hit ? hit.feature : null;
  }

  function onKey(e: KeyboardEvent) {
    const span = view.to - view.from + 1;
    if (e.key === "ArrowLeft") setView(view.from - span * 0.2, view.from - span * 0.2 + span);
    else if (e.key === "ArrowRight") setView(view.from + span * 0.2, view.from + span * 0.2 + span);
    else if (e.key === "+" || e.key === "=") zoom(0.67);
    else if (e.key === "-") zoom(1.5);
    else return;
    e.preventDefault();
  }

  /** Centre the view on a feature, used when a table row is picked. */
  export function show(f: Feature) {
    if (f.seqid !== seq) seq = f.seqid;
    const len = lengths[f.seqid] || 1;
    const span = view.to - view.from + 1;
    const want = Math.max((f.end - f.start + 1) * 8, Math.min(span, 30000));
    const mid = (f.start + f.end) / 2;
    const s = Math.min(len, Math.max(Math.min(200, len), want));
    let a = Math.round(mid - s / 2);
    a = Math.max(1, Math.min(a, len + 1 - s));
    view = { from: a, to: Math.min(len, a + s - 1) };
    selected = f;
  }
</script>

<div class="gmap">
  <div class="bar">
    {#if names.length > 1}
      <label class="seq">
        <span>Sequence</span>
        <select bind:value={seq} onchange={whole}>
          {#each names as n}<option value={n}>{n} ({bp(lengths[n])})</option>{/each}
        </select>
      </label>
    {/if}
    <span class="where">{bp(view.from)} to {bp(view.to)} of {bp(length)}</span>
    <div class="zoom">
      <button type="button" class="btn small" aria-label="Zoom out" onclick={() => zoom(1.5)} disabled={view.from === 1 && view.to === length}>−</button>
      <button type="button" class="btn small" aria-label="Zoom in" onclick={() => zoom(0.67)}>+</button>
      <button type="button" class="btn small" onclick={whole} disabled={view.from === 1 && view.to === length}>Whole</button>
    </div>
  </div>
  <!-- The map is a pan and zoom widget with its own keys, so it takes focus and pointer events. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="canvas"
    bind:this={box}
    bind:clientWidth={null, (w) => (width = Math.max(300, w ?? 0))}
    role="application"
    aria-label="Genome map. Drag to move, Ctrl and scroll or pinch to zoom, arrow keys move, plus and minus zoom."
    tabindex="0"
    onwheel={onWheel}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onUp}
    onkeydown={onKey}
  >
    {@html pic.svg}
  </div>
  <p class="hint">Drag to move. Ctrl and scroll, pinch, or the buttons to zoom. Tap a feature for details.</p>
</div>

<style>
  .gmap {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .bar {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .seq {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
  }
  .seq select {
    max-width: 260px;
  }
  .where {
    font-size: 13px;
    color: var(--ink2);
    font-variant-numeric: tabular-nums;
  }
  .zoom {
    margin-left: auto;
    display: flex;
    gap: 6px;
  }
  .canvas {
    touch-action: pan-y;
    user-select: none;
    cursor: grab;
    border-radius: 8px;
    outline-offset: 2px;
  }
  .canvas:active {
    cursor: grabbing;
  }
  .canvas :global(svg) {
    display: block;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--ink2);
  }
</style>
