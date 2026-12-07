<script lang="ts" module>
  export type ViewApi = { picture: () => Promise<Blob> };
</script>

<script lang="ts">
  /**
   * The 3D viewer from ORF Sorter, as a component: the same styles, colours, legend and mouse and
   * touch controls (left drag moves, right drag rotates, wheel or pinch zooms at the pointer).
   */
  import { onDestroy } from "svelte";
  import { load3Dmol } from "./mol3d";
  import { PLDDT, plddtColor, type Model } from "./structure";

  let { model, api = $bindable() }: { model: Model; api?: ViewApi } = $props();

  type Style = "cartoon" | "surface" | "sticks";
  type Scheme = "conf" | "rainbow";

  let host: HTMLDivElement | undefined = $state();
  let style = $state<Style>("cartoon");
  let scheme = $state<Scheme>("conf");
  let spinning = $state(false);
  let error = $state("");
  let ready = $state(false);
  let buildingSurface = $state(false);
  let chainColors = $state<Record<string, string>>({});
  let rebuild = $state(0);

  let v: any = null;
  let mol3d: any = null;
  let home: any = null;
  let surf: Record<string, { id: number | null; op: number }> = {};
  let cleanup: (() => void)[] = [];

  const dark = () => document.documentElement.dataset.theme === "dark";
  const bg = () => (dark() ? "#18212A" : "#ffffff");

  function colorFunc() {
    const s = model.scale || 1;
    return (a: { b: number }) => plddtColor(a.b * s);
  }
  function look(sch: Scheme) {
    if (sch === "rainbow") return { color: "spectrum" };
    return model.predicted ? { colorfunc: colorFunc() } : { colorscheme: "chain" };
  }

  function styleModel() {
    const col = look(scheme) as Record<string, unknown>;
    v.setStyle({}, {});
    if (style === "surface") v.setStyle({}, { cartoon: { opacity: 0.35, ...col } });
    else if (style === "sticks")
      v.setStyle({ hetflag: false }, { stick: { radius: 0.18, ...(col.colorfunc ? { colorfunc: col.colorfunc } : col.colorscheme ? { colorscheme: "chain" } : { colorscheme: "Jmol" }) } });
    else v.setStyle({ hetflag: false }, { cartoon: { thickness: 0.4, ...col } });
    if (!model.predicted) v.setStyle({ hetflag: true, not: { resn: ["HOH", "WAT", "DOD"] } }, { stick: { radius: 0.2, colorscheme: "greenCarbon" } });
  }

  /** Fit the protein's own outline to the box, so it fills the view. */
  function fitView(fill = 0.86) {
    const sel = { hetflag: false };
    try {
      v.lookingAt.set(0, 0, 0);
      v.camera.lookAt(v.lookingAt);
    } catch {
      /* older 3Dmol */
    }
    v.zoomTo(sel);
    v.render();
    try {
      const cv = v.getCanvas();
      const W = cv.clientWidth;
      const H = cv.clientHeight;
      if (!W || !H) return;
      let at: { x: number; y: number; z: number }[] = v.selectedAtoms(sel);
      let mx0 = 1e9, my0 = 1e9, mz0 = 1e9, mx1 = -1e9, my1 = -1e9, mz1 = -1e9;
      for (const a of at) {
        mx0 = Math.min(mx0, a.x); mx1 = Math.max(mx1, a.x);
        my0 = Math.min(my0, a.y); my1 = Math.max(my1, a.y);
        mz0 = Math.min(mz0, a.z); mz1 = Math.max(mz1, a.z);
      }
      const c0 = v.modelToScreen({ x: (mx0 + mx1) / 2, y: (my0 + my1) / 2, z: (mz0 + mz1) / 2 });
      const ox = c0.x - W / 2;
      const oy = c0.y - H / 2;
      const step = Math.max(1, Math.floor(at.length / 1500));
      at = at.filter((_, j) => j % step === 0);
      for (let k = 0; k < 3; k++) {
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const a of at) {
          const p = v.modelToScreen(a);
          const px = p.x - ox;
          const py = p.y - oy;
          x0 = Math.min(x0, px); x1 = Math.max(x1, px);
          y0 = Math.min(y0, py); y1 = Math.max(y1, py);
        }
        const bw = Math.max(8, x1 - x0);
        const bh = Math.max(8, y1 - y0);
        v.translate(W / 2 - (x0 + x1) / 2, (y0 + y1) / 2 - H / 2);
        const z = Math.min((W * fill) / bw, (H * fill) / bh);
        if (Math.abs(z - 1) < 0.02 && k) break;
        v.zoom(z);
        v.render();
      }
    } catch {
      v.zoom(1.3);
    }
    v.render();
  }

  function draw() {
    if (!v) return;
    styleModel();
    // Keep each surface once it is built, so switching back is instant.
    for (const k of Object.keys(surf)) {
      const r = surf[k];
      const op = style === "surface" && k === scheme ? 0.92 : 0;
      if (r.id !== null && r.op !== op) {
        r.op = op;
        v.setSurfaceMaterialStyle(r.id, { opacity: op, ...look(k as Scheme) });
      }
    }
    v.render();
    if (style !== "surface" || surf[scheme]) return;
    const k = scheme;
    const rec = (surf[k] = { id: null as number | null, op: 0 });
    buildingSurface = true;
    setTimeout(() => {
      if (!v) return;
      const op = style === "surface" && scheme === k ? 0.92 : 0;
      const pr = v.addSurface(mol3d.SurfaceType.VDW, { opacity: op, ...look(k) }, { hetflag: false });
      rec.id = pr.surfid;
      rec.op = op;
      Promise.resolve(pr)
        .then(() => {
          const now = style === "surface" && scheme === k ? 0.92 : 0;
          if (now !== rec.op) {
            rec.op = now;
            v.setSurfaceMaterialStyle(rec.id, { opacity: now, ...look(k) });
          }
          v.render();
        })
        .finally(() => (buildingSurface = false));
    }, 30);
  }

  function zoomAt(f: number, cx?: number, cy?: number) {
    if (!v || !host) return;
    const r = host.getBoundingClientRect();
    v.zoom(f);
    if (cx !== undefined && cy !== undefined) {
      const dx = cx - r.left - r.width / 2;
      const dy = cy - r.top - r.height / 2;
      v.translate(dx * (1 - f), -dy * (1 - f));
    }
    v.render();
  }

  function reset() {
    if (!v) return;
    spinning = false;
    v.spin(false);
    v.setView(home);
    fitView();
  }

  function toggleSpin() {
    spinning = !spinning;
    v?.spin(spinning ? "y" : false);
  }

  function teardown() {
    for (const f of cleanup) f();
    cleanup = [];
    if (v) {
      try {
        v.spin(false);
        v.clear();
        const gl = v.renderer?.context;
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
      } catch {
        /* already gone */
      }
    }
    v = null;
    surf = {};
    if (host) host.innerHTML = "";
  }

  function listen(el: EventTarget, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions | boolean) {
    el.addEventListener(type, fn, opts);
    cleanup.push(() => el.removeEventListener(type, fn, opts));
  }

  function attachControls(el: HTMLDivElement) {
    listen(el, "wheel", (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.012 : 0.0025)), e.clientX, e.clientY);
    }, { passive: false, capture: true });
    // Left drag moves the protein, right drag rotates it.
    let drag: { b: number; x: number; y: number } | null = null;
    let usedTouch = false;
    listen(el, "contextmenu", (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    }, true);
    listen(el, "mousedown", (e: MouseEvent) => {
      if (usedTouch) {
        usedTouch = false;
        return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      e.preventDefault();
      e.stopPropagation();
      drag = { b: e.button, x: e.clientX, y: e.clientY };
      el.style.cursor = e.button === 0 ? "grabbing" : "move";
    }, true);
    const mv = (e: MouseEvent) => {
      if (!drag || !v) return;
      e.preventDefault();
      e.stopPropagation();
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.b === 0) v.translate(dx, -dy);
      else {
        if (dx) v.rotate(dx * 0.5, "y");
        if (dy) v.rotate(dy * 0.5, "x");
      }
      v.render();
    };
    const up = () => {
      if (!drag) return;
      drag = null;
      el.style.cursor = "grab";
    };
    listen(el, "mousemove", mv, true);
    listen(window, "mousemove", mv);
    listen(window, "mouseup", up);
    el.style.cursor = "grab";
    // One finger rotates, two fingers pinch to zoom and move.
    let touch: { n: number; x: number; y: number; d?: number } | null = null;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (t: TouchList) =>
      t.length >= 2
        ? { n: 2, x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: dist(t) }
        : t.length === 1
          ? { n: 1, x: t[0].clientX, y: t[0].clientY }
          : null;
    listen(el, "touchstart", (e: TouchEvent) => {
      usedTouch = true;
      touch = start(e.touches);
      e.preventDefault();
    }, { passive: false });
    listen(el, "touchmove", (e: TouchEvent) => {
      if (!touch || !v) return;
      e.preventDefault();
      const t = e.touches;
      if (t.length === 1 && touch.n === 1) {
        const dx = t[0].clientX - touch.x;
        const dy = t[0].clientY - touch.y;
        touch.x = t[0].clientX;
        touch.y = t[0].clientY;
        if (dx) v.rotate(dx * 0.5, "y");
        if (dy) v.rotate(dy * 0.5, "x");
        v.render();
      } else if (t.length >= 2) {
        const cx = (t[0].clientX + t[1].clientX) / 2;
        const cy = (t[0].clientY + t[1].clientY) / 2;
        const d = dist(t);
        if (touch.d) zoomAt(d / touch.d, cx, cy);
        v.translate(cx - touch.x, -(cy - touch.y));
        touch = { n: 2, x: cx, y: cy, d };
        v.render();
      }
    }, { passive: false });
    listen(el, "touchend", (e: TouchEvent) => {
      usedTouch = true;
      touch = start(e.touches);
    });
    // Windows can take the graphics away from a window in the background; build the view again.
    listen(el, "webglcontextlost", (e: Event) => {
      e.preventDefault();
      setTimeout(() => rebuild++, 300);
    }, true);
    const ro = new ResizeObserver(() => {
      if (!v) return;
      v.resize();
      v.render();
    });
    ro.observe(el);
    cleanup.push(() => ro.disconnect());
    // Follow light and dark mode.
    const mo = new MutationObserver(() => {
      if (!v) return;
      v.setBackgroundColor(bg());
      v.render();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    cleanup.push(() => mo.disconnect());
  }

  async function build(m: Model) {
    error = "";
    ready = false;
    teardown();
    try {
      mol3d = await load3Dmol();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      return;
    }
    if (!host || m !== model) return;
    try {
      v = mol3d.createViewer(host, { backgroundColor: bg(), antialias: true });
    } catch {
      v = null;
    }
    if (!v) {
      error = "The 3D view could not start. Close other 3D views and try again.";
      return;
    }
    v.addModel(m.text, m.format);
    const cc = mol3d.chains?.atom || {};
    const hex = (c: number | undefined) => "#" + (c ?? 0xc0d0ff).toString(16).padStart(6, "0");
    chainColors = Object.fromEntries(m.chains.slice(0, 12).map((c) => [c, hex(cc[c])]));
    draw();
    fitView();
    v.render();
    home = v.getView();
    attachControls(host);
    ready = true;
  }

  // Build when the model changes or after the graphics were lost.
  $effect(() => {
    const m = model;
    void rebuild;
    style = "cartoon";
    scheme = "conf";
    spinning = false;
    void build(m);
  });
  $effect(() => {
    void style;
    void scheme;
    if (ready) draw();
  });
  onDestroy(teardown);

  // Back from another window: Windows may have dropped the graphics.
  $effect(() => {
    const heal = () =>
      setTimeout(() => {
        try {
          const gl = v?.renderer?.context;
          if (v && (!gl || gl.isContextLost())) rebuild++;
        } catch {
          rebuild++;
        }
      }, 200);
    document.addEventListener("visibilitychange", heal);
    window.addEventListener("focus", heal);
    return () => {
      document.removeEventListener("visibilitychange", heal);
      window.removeEventListener("focus", heal);
    };
  });

  /** A picture of the current view on white, cropped to the protein, with a caption and the colour key. */
  async function picture(): Promise<Blob> {
    if (!v) throw new Error("The 3D view is not ready.");
    v.setBackgroundColor("#ffffff");
    v.render();
    const uri: string = v.pngURI();
    v.setBackgroundColor(bg());
    v.render();
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("Could not make the picture."));
      img.src = uri;
    });
    const W = img.width;
    const H = img.height;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const px = x.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y += 2)
      for (let i = 0; i < W; i += 2) {
        const o = (y * W + i) * 4;
        if (px[o] < 251 || px[o + 1] < 251 || px[o + 2] < 251) {
          x0 = Math.min(x0, i); x1 = Math.max(x1, i);
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
    if (x1 < 0) {
      x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1;
    }
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.06) + 12;
    const sx = Math.max(0, x0 - pad);
    const sy = Math.max(0, y0 - pad);
    const sw = Math.min(W, x1 + pad) - sx;
    const sh = Math.min(H, y1 + pad) - sy;
    // Caption and key under the picture, at a size that reads well whatever the screen.
    const outW = Math.max(sw, 900);
    const scale = outW / sw;
    const font = 22;
    const keys = legendItems();
    const out = document.createElement("canvas");
    const ctx = out.getContext("2d")!;
    ctx.font = `${font}px Segoe UI, Roboto, Helvetica, Arial, sans-serif`;
    // Lay the key out in rows that fit the width.
    const rows: { label: string; color: string; x: number }[][] = [[]];
    let cx = 24;
    for (const k of keys) {
      const w = 22 + 8 + ctx.measureText(k.label).width + 22;
      if (cx + w > outW - 24 && rows[rows.length - 1].length) {
        rows.push([]);
        cx = 24;
      }
      rows[rows.length - 1].push({ ...k, x: cx });
      cx += w;
    }
    const capH = 24 + font * 1.4 + 10 + rows.length * (font * 1.5) + 16;
    out.width = Math.round(outW);
    out.height = Math.round(sh * scale + capH);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(c, sx, sy, sw, sh, (outW - sw * scale) / 2, 0, sw * scale, sh * scale);
    let y = sh * scale + 24 + font;
    ctx.font = `600 ${font}px Segoe UI, Roboto, Helvetica, Arial, sans-serif`;
    ctx.fillStyle = "#111111";
    ctx.fillText(fitText(ctx, caption(), outW - 48), 24, y);
    ctx.font = `${font}px Segoe UI, Roboto, Helvetica, Arial, sans-serif`;
    y += 10;
    for (const row of rows) {
      y += font * 1.5;
      for (const k of row) {
        ctx.fillStyle = k.color;
        ctx.fillRect(k.x, y - font * 0.8, 22, font * 0.8);
        ctx.fillStyle = "#333333";
        ctx.fillText(k.label, k.x + 30, y);
      }
    }
    return await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the PNG."))), "image/png"));
  }

  function fitText(ctx: CanvasRenderingContext2D, t: string, max: number): string {
    if (ctx.measureText(t).width <= max) return t;
    let s = t;
    while (s.length > 4 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  }

  function caption(): string {
    const src = model.source === "pdb" ? `PDB ${model.id}` : model.source === "alphafold" ? model.id : model.source === "esmfold" ? "ESMFold" : model.id;
    return `${model.title} (${src})`;
  }

  function legendItems(): { label: string; color: string }[] {
    if (scheme === "rainbow") return [
      { label: "N-terminus", color: "#0000ff" },
      { label: "C-terminus", color: "#ff0000" },
    ];
    if (model.predicted) return PLDDT.map((p) => ({ label: p[2], color: p[1] }));
    const items = Object.entries(chainColors).map(([c, color]) => ({ label: `Chain ${c}`, color }));
    return [...items, { label: "Ligands", color: "#33cc33" }];
  }

  api = { picture };
</script>

<div class="viewer">
  <div class="bar">
    <div class="seg" role="group" aria-label="Style">
      <button type="button" aria-pressed={style === "cartoon"} onclick={() => (style = "cartoon")}>Cartoon</button>
      <button type="button" aria-pressed={style === "surface"} onclick={() => (style = "surface")}>Surface</button>
      <button type="button" aria-pressed={style === "sticks"} onclick={() => (style = "sticks")}>Atoms</button>
    </div>
    <div class="seg" role="group" aria-label="Colours">
      <button type="button" aria-pressed={scheme === "conf"} onclick={() => (scheme = "conf")}>{model.predicted ? "Confidence" : "Chains"}</button>
      <button type="button" aria-pressed={scheme === "rainbow"} onclick={() => (scheme = "rainbow")}>N to C</button>
    </div>
    <div class="seg" role="group" aria-label="Zoom">
      <button type="button" aria-label="Zoom out" title="Zoom out" onclick={() => zoomAt(1 / 1.3)}>−</button>
      <button type="button" aria-label="Zoom in" title="Zoom in" onclick={() => zoomAt(1.3)}>+</button>
      <button type="button" onclick={reset}>Reset</button>
    </div>
    <button type="button" class="btn small" aria-pressed={spinning} onclick={toggleSpin}>Rotate</button>
  </div>

  <div class="stage">
    <div class="sv" bind:this={host} role="img" aria-label="3D structure of {model.title}"></div>
    {#if !ready && !error}
      <div class="wait"><div class="spin"></div>Drawing the structure…</div>
    {/if}
    {#if buildingSurface}
      <div class="busy"><div class="spin"></div>Building the surface</div>
    {/if}
    {#if error}
      <div class="wait"><b>{error}</b></div>
    {/if}
  </div>

  <div class="legend">
    {#if scheme === "rainbow"}
      <b>Coloured from start to end:</b>
      <span class="ramp" aria-hidden="true"></span><span>N-terminus (blue) to C-terminus (red)</span>
    {:else if model.predicted}
      <b>Model confidence (pLDDT):</b>
      {#each PLDDT as p}<span><i style:background={p[1]}></i>{p[2]}</span>{/each}
    {:else}
      <b>Coloured by protein chain.</b>
      {#each Object.entries(chainColors) as [c, col]}<span><i style:background={col}></i>Chain {c}</span>{/each}
      {#if model.chains.length > 12}<span>and {model.chains.length - 12} more</span>{/if}
      <span><i style:background="#33cc33"></i>Bound ligands or cofactors</span>
    {/if}
  </div>

  <div class="hints">
    <span class="mouse">Drag to move. Right-drag to rotate. Scroll to zoom.</span>
    <span class="touch">Drag to rotate. Pinch to zoom. Two fingers to move.</span>
  </div>
</div>

<style>
  .viewer {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .stage {
    position: relative;
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--panel);
  }
  .sv {
    position: relative;
    width: 100%;
    height: min(62vh, 560px);
    min-height: 300px;
    touch-action: none;
  }
  .wait,
  .busy {
    position: absolute;
    display: flex;
    gap: 10px;
    align-items: center;
    color: var(--ink2);
    font-size: 14px;
  }
  .wait {
    inset: 0;
    justify-content: center;
    padding: 20px;
    text-align: center;
  }
  .busy {
    left: 12px;
    bottom: 12px;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 6px 10px;
  }
  .spin {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid var(--rule);
    border-top-color: var(--std);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 14px;
    align-items: center;
    font-size: 13px;
    color: var(--ink2);
  }
  .legend b {
    color: var(--ink);
    font-weight: 600;
  }
  .legend span {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .legend i {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    display: inline-block;
  }
  .ramp {
    width: 80px;
    height: 10px;
    border-radius: 3px;
    background: linear-gradient(90deg, #0000ff, #00ffff, #00ff00, #ffff00, #ff0000);
  }
  .hints {
    font-size: 12px;
    color: var(--ink3);
  }
  .touch {
    display: none;
  }
  @media (hover: none) and (pointer: coarse) {
    .mouse {
      display: none;
    }
    .touch {
      display: inline;
    }
  }
</style>
