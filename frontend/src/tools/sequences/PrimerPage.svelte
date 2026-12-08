<script lang="ts">
  import { onDestroy } from "svelte";
  import { REGION_3K } from "./examples";
  import { Job } from "./job.svelte";
  import {
    bestDuplex,
    checkPrimer,
    DEFAULT_CONDITIONS,
    DEFAULT_DESIGN,
    LIMITS,
    type Conditions,
    type DesignResult,
    type Duplex,
    type Primer,
  } from "./primers";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, csv, fmt } from "./util";

  const runner = createRunner();
  const job = new Job<DesignResult>(runner, "main");
  onDestroy(() => runner.destroy());

  let mode = $state<"design" | "check">("design");
  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let from = $state(0);
  let to = $state(0);
  let sizeMin = $state(DEFAULT_DESIGN.sizeMin);
  let sizeMax = $state(DEFAULT_DESIGN.sizeMax);
  let tmMin = $state(DEFAULT_DESIGN.tmMin);
  let tmOpt = $state(DEFAULT_DESIGN.tmOpt);
  let tmMax = $state(DEFAULT_DESIGN.tmMax);
  let lenMin = $state(DEFAULT_DESIGN.lenMin);
  let lenMax = $state(DEFAULT_DESIGN.lenMax);
  let cond = $state<Conditions>({ ...DEFAULT_CONDITIONS });
  let chosen = $state(0);
  let checkText = $state("");
  let PW = $state(800);

  const length = $derived(summary?.records[Math.min(record, (summary?.records.length || 1) - 1)]?.length || 0);
  let lastLength = 0;
  // A new sequence gets a region in its middle that fits the product size.
  $effect(() => {
    if (!length || length === lastLength) return;
    lastLength = length;
    const span = Math.min(Math.round(length * 0.2), Math.max(20, sizeMax - 2 * lenMax - 40));
    from = Math.max(1, Math.round(length / 2 - span / 2));
    to = Math.min(length, from + span);
  });

  $effect(() => {
    if (mode !== "design" || !text.trim() || !from || !to) return job.clear();
    const payload = {
      text,
      record,
      options: {
        ...DEFAULT_DESIGN,
        targetStart: Math.min(from, to),
        targetEnd: Math.max(from, to),
        sizeMin,
        sizeMax,
        tmMin,
        tmOpt,
        tmMax,
        lenMin,
        lenMax,
        conditions: { ...cond },
      },
    };
    job.schedule("design", payload, 400);
  });

  const res = $derived(job.result);
  $effect(() => {
    void res;
    chosen = 0;
  });
  const stem = $derived(baseName(name, summary));
  const pair = $derived(res?.pairs[chosen]);

  function dg(d: Duplex) {
    return d.length ? `${d.dg.toFixed(1)} kcal/mol` : "None";
  }

  // Check mode: one primer per line, with an optional name before it.
  const checks = $derived.by(() => {
    const c = { ...cond };
    return checkText
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/[\s,;:]+/);
        const seq = parts.length > 1 && !/^[ACGTNacgtn]+$/.test(parts[0]) ? parts.slice(1).join("") : parts.join("");
        const label = parts.length > 1 && seq !== parts.join("") ? parts[0] : `Primer ${i + 1}`;
        return { label, ...checkPrimer(seq, c) };
      })
      .filter((p) => p.length > 0)
      .slice(0, 20);
  });
  const crosses = $derived.by(() => {
    const out: { a: string; b: string; d: { any: Duplex; end3: Duplex } }[] = [];
    for (let i = 0; i < checks.length; i++)
      for (let j = i + 1; j < checks.length; j++) out.push({ a: checks[i].label, b: checks[j].label, d: bestDuplex(checks[i].seq, checks[j].seq) });
    return out.slice(0, 30);
  });

  const pairsCsv = () =>
    csv([
      ["pair", "forward", "forward_start", "forward_tm", "forward_gc", "reverse", "reverse_start", "reverse_tm", "reverse_gc", "product_bp", "tm_difference"],
      ...res!.pairs.map((p, i) => [
        i + 1, p.forward.seq, p.forward.pos5, p.forward.tm.toFixed(1), p.forward.gc.toFixed(1),
        p.reverse.seq, p.reverse.pos5, p.reverse.tm.toFixed(1), p.reverse.gc.toFixed(1), p.product, p.tmDiff.toFixed(1),
      ]),
    ]);
  const pairsFasta = () =>
    res!.pairs.map((p, i) => `>${stem}_pair${i + 1}_F\n${p.forward.seq}\n>${stem}_pair${i + 1}_R\n${p.reverse.seq}\n`).join("");
  const checksCsv = () =>
    csv([
      ["name", "sequence", "length", "tm", "gc", "hairpin_dg", "self_dimer_dg", "self_dimer_3end_dg", "warnings"],
      ...checks.map((c) => [c.label, c.seq, c.length, c.tm.toFixed(1), c.gc.toFixed(1), c.hairpin.dg.toFixed(2), c.selfDimer.dg.toFixed(2), c.selfDimer3.dg.toFixed(2), c.warnings.join(" ")]),
    ]);

  async function copyText(t: string) {
    try {
      await navigator.clipboard.writeText(t);
    } catch {
      /* the Copy button in the actions row reports failures */
    }
  }
</script>

{#snippet primerRow(label: string, p: Primer)}
  <div class="primer">
    <div class="ph">
      <strong>{label}</strong>
      <span class="muted">5' to 3', starts at {fmt(p.pos5)} on the {p.strand === 1 ? "top" : "bottom"} strand</span>
      <button type="button" class="btn small" onclick={() => copyText(p.seq)} aria-label="Copy {label.toLowerCase()} primer">Copy</button>
    </div>
    <p class="mono seq">{p.seq}</p>
    <div class="facts">
      <span>{p.length} nt</span><span>Tm {p.tm.toFixed(1)} °C</span><span>GC {p.gc.toFixed(0)}%</span>
      <span>Hairpin {dg(p.hairpin)}</span><span>Self dimer {dg(p.selfDimer)}</span>
    </div>
    {#if p.warnings.length}<p class="note warn">{p.warnings.join(" ")}</p>{/if}
  </div>
{/snippet}

<SeqTool toolId="primer-design" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <div class="seg" role="group" aria-label="Mode">
      <button type="button" aria-pressed={mode === "design"} onclick={() => (mode = "design")}>Design a pair</button>
      <button type="button" aria-pressed={mode === "check"} onclick={() => (mode = "check")}>Check primers</button>
    </div>

    {#if mode === "design"}
      <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord label="Template" example={{ name: "Example", text: REGION_3K }} />
      <div class="opts">
        <label class="field"><span>Region from</span><input type="number" min="1" max={length || undefined} bind:value={from} /></label>
        <label class="field"><span>Region to</span><input type="number" min="1" max={length || undefined} bind:value={to} /></label>
        <label class="field"><span>Product min (bp)</span><input type="number" min="40" bind:value={sizeMin} /></label>
        <label class="field"><span>Product max (bp)</span><input type="number" min="60" bind:value={sizeMax} /></label>
        <label class="field"><span>Tm min (°C)</span><input type="number" step="0.5" bind:value={tmMin} /></label>
        <label class="field"><span>Tm best (°C)</span><input type="number" step="0.5" bind:value={tmOpt} /></label>
        <label class="field"><span>Tm max (°C)</span><input type="number" step="0.5" bind:value={tmMax} /></label>
        <label class="field"><span>Length (nt)</span>
          <span class="pair-in"><input type="number" min="12" max="40" bind:value={lenMin} aria-label="Shortest primer" /> to <input type="number" min="12" max="40" bind:value={lenMax} aria-label="Longest primer" /></span>
        </label>
      </div>
      <p class="note">The product will contain the whole region. Primers sit outside it.</p>
    {:else}
      <label class="field">
        <span>Primers, one per line</span>
        <textarea class="primers" bind:value={checkText} spellcheck="false" placeholder={"fwd ATGACCGATGACCCCGGTTC\nrev TTACGCGTCGACCTGAGCC"}></textarea>
      </label>
      <button type="button" class="btn small start" onclick={() => (checkText = "dnaA_F AACGGCGACCCTAAGGTTG\ndnaA_R GAACGTTGTCGGAAGAACACG")}>Example</button>
    {/if}

    <details class="cond">
      <summary>Reaction conditions</summary>
      <div class="opts">
        <label class="field"><span>Na+ and K+ (mM)</span><input type="number" min="0" step="1" bind:value={cond.mv} /></label>
        <label class="field"><span>Mg2+ (mM)</span><input type="number" min="0" step="0.1" bind:value={cond.dv} /></label>
        <label class="field"><span>dNTPs (mM)</span><input type="number" min="0" step="0.1" bind:value={cond.dntp} /></label>
        <label class="field"><span>Primer (nM)</span><input type="number" min="1" step="10" bind:value={cond.dna} /></label>
      </div>
      <p class="note">Tm uses SantaLucia nearest-neighbour values and matches Primer3 with the same conditions. Hairpin and dimer values are estimates.</p>
    </details>
  {/snippet}

  {#snippet results()}
    {#if mode === "design"}
      {#if !text.trim()}
        <p class="empty">Paste a template sequence and choose the region you want to amplify.</p>
      {:else if res}
        {#if res.pairs.length && pair}
          {@const sx = (pos: number) => 10 + (pos / length) * (PW - 20)}
          <div class="seg pairs" role="group" aria-label="Primer pairs">
            {#each res.pairs as p, i}
              <button type="button" aria-pressed={chosen === i} onclick={() => (chosen = i)}>Pair {i + 1} · {fmt(p.product)} bp</button>
            {/each}
          </div>
          <div class="panel" bind:clientWidth={null, (w) => (PW = Math.max(260, (w ?? 0) - 28))}>
            <svg class="pmap" width={PW} height="46" viewBox="0 0 {PW} 46" role="img" aria-label="Primer positions on the template">
              <rect x="10" y="20" width={PW - 20} height="6" rx="3" class="dna" />
              <rect x={sx(Math.min(from, to) - 1)} y="16" width={Math.max(2, sx(Math.max(from, to)) - sx(Math.min(from, to) - 1))} height="14" class="target" />
              <path d="M {sx(pair.forward.pos5 - 1)} 10 h {Math.max(22, sx(pair.forward.pos5 - 1 + pair.forward.length) - sx(pair.forward.pos5 - 1))} l -6 -5 m 6 5 l -6 5" class="arrow" />
              <path d="M {sx(pair.reverse.pos5)} 38 h {-Math.max(22, sx(pair.reverse.pos5) - sx(pair.reverse.pos5 - pair.reverse.length))} l 6 -5 m -6 5 l 6 5" class="arrow" />
            </svg>
            <div class="legend"><span><i class="sw target"></i>Region</span><span class="muted">Product {fmt(pair.forward.pos5)} to {fmt(pair.reverse.pos5)}, {fmt(pair.product)} bp</span></div>
            {@render primerRow("Forward", pair.forward)}
            {@render primerRow("Reverse", pair.reverse)}
            <div class="facts">
              <span>Tm difference {pair.tmDiff.toFixed(1)} °C</span>
              <span>Primer pair dimer {dg(pair.crossDimer)}</span>
              {#if pair.crossDimer3.dg < LIMITS.dimer3}<span class="warn">Possible dimer at the 3' ends</span>{/if}
            </div>
          </div>
          <p class="note">Checked {fmt(res.forwardTried)} forward and {fmt(res.reverseTried)} reverse candidates. {fmt(res.forwardOk)} and {fmt(res.reverseOk)} fit the Tm range.</p>
          <ResultActions
            toolId="primer-design"
            outputs={[
              { label: "Pairs (CSV)", filename: `${stem}_primers.csv`, mime: "text/csv", text: pairsCsv },
              { label: "Primers (FASTA)", filename: `${stem}_primers.fasta`, text: pairsFasta },
            ]}
            send={[{ kind: "dna", name: `${stem}_primers.fasta`, label: "the primers", text: pairsFasta }]}
          />
        {:else}
          <p class="empty">{res.note || "No primer pairs found."}</p>
        {/if}
      {/if}
    {:else if !checks.length}
      <p class="empty">Paste one or more primers to check their Tm, GC, hairpins and dimers.</p>
    {:else}
      <div class="panel tablewrap">
        <div class="scroll-x">
          <table class="data">
            <thead><tr><th>Primer</th><th class="num">Length</th><th class="num">Tm</th><th class="num">GC</th><th class="num">Hairpin</th><th class="num">Self dimer</th><th>Notes</th></tr></thead>
            <tbody>
              {#each checks as c}
                <tr>
                  <td><strong>{c.label}</strong><br /><span class="mono small">{c.seq}</span></td>
                  <td class="num">{c.length}</td>
                  <td class="num">{Number.isNaN(c.tm) ? "-" : `${c.tm.toFixed(1)} °C`}</td>
                  <td class="num">{c.gc.toFixed(0)}%</td>
                  <td class="num">{c.hairpin.length ? c.hairpin.dg.toFixed(1) : "None"}</td>
                  <td class="num">{c.selfDimer.length ? c.selfDimer.dg.toFixed(1) : "None"}</td>
                  <td class:warn={c.warnings.length}>{c.warnings.length ? c.warnings.join(" ") : "Looks fine."}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
      {#if crosses.length}
        <div class="panel">
          <h2>Dimers between primers</h2>
          {#each crosses as x}
            <p class="note">
              {x.a} with {x.b}: {dg(x.d.any)}{#if x.d.end3.dg < LIMITS.dimer3}<span class="warn"> · possible dimer at the 3' ends ({x.d.end3.dg.toFixed(1)} kcal/mol)</span>{/if}
            </p>
          {/each}
        </div>
      {/if}
      <p class="note">Free energies (dG) are in kcal/mol at 37 °C. More negative means more stable. BioLoom warns below {LIMITS.hairpin} for hairpins, {LIMITS.selfDimer} for dimers and {LIMITS.dimer3} at the 3' end.</p>
      <ResultActions toolId="primer-design" outputs={[{ label: "Checks (CSV)", filename: "primer_checks.csv", mime: "text/csv", text: checksCsv }]} />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .pair-in {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 400;
  }
  .cond summary {
    cursor: pointer;
    font-weight: 650;
    font-size: 14px;
    padding: 4px 0;
  }
  .cond .opts {
    margin-top: 8px;
  }
  .cond .note {
    margin-top: 8px;
  }
  textarea.primers {
    min-height: 130px;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font: 13px/1.45 ui-monospace, "Cascadia Mono", Consolas, monospace;
    resize: vertical;
    font-weight: 400;
  }
  .pairs {
    align-self: flex-start;
  }
  .pmap {
    display: block;
  }
  .dna {
    fill: var(--rule);
  }
  .target,
  .sw.target {
    fill: color-mix(in srgb, var(--alt) 45%, transparent);
    background: color-mix(in srgb, var(--alt) 45%, transparent);
  }
  .arrow {
    stroke: var(--std);
    stroke-width: 2.5;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .legend {
    display: flex;
    gap: 14px;
    font-size: 12px;
    color: var(--ink2);
    margin: 4px 0 6px;
    flex-wrap: wrap;
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 5px;
  }
  .primer {
    border-top: 1px solid var(--rule);
    padding: 10px 0;
  }
  .ph {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 13px;
  }
  .ph .btn {
    margin-left: auto;
  }
  .seq {
    font-size: 15px;
    margin: 6px 0;
    letter-spacing: 0.04em;
  }
  .facts {
    display: flex;
    gap: 6px 14px;
    flex-wrap: wrap;
    font-size: 13px;
    color: var(--ink2);
    font-variant-numeric: tabular-nums;
  }
  .tablewrap {
    padding: 0;
    overflow: hidden;
  }
  .small {
    font-size: 12px;
  }
</style>
