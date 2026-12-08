<script lang="ts">
  import { onDestroy } from "svelte";
  import { geneticCode, toFasta, translate, type Orf, type StartMode } from "./dna";
  import { REGION_20K } from "./examples";
  import { Job } from "./job.svelte";
  import ResultActions from "./ResultActions.svelte";
  import { createRunner } from "./runner";
  import SeqTool from "./SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "./SequenceInput.svelte";
  import { baseName, CODE_OPTIONS, csv, fmt, PAGE } from "./util";

  type Out = { orfs: Orf[]; length: number; id: string };

  const runner = createRunner();
  const job = new Job<Out>(runner, "main");
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let record = $state(0);
  let summary = $state<InputSummary | null>(null);
  let code = $state(1);
  let minLength = $state(75);
  let startMode = $state<StartMode>("atg");
  let strands = $state<"both" | "plus" | "minus">("both");
  let sort = $state<"start" | "length">("start");
  let page = $state(0);
  let selected = $state<Orf | null>(null);

  $effect(() => {
    const payload = { text, record, options: { code, minLength, startMode, strands } };
    if (!text.trim()) return job.clear();
    job.schedule("orfs", payload);
  });

  const res = $derived(job.result);
  const stem = $derived(baseName(name, summary));
  const rows = $derived.by(() => {
    if (!res) return [];
    const all = res.orfs.map((o, i) => ({ o, i }));
    return sort === "length" ? all.sort((a, b) => b.o.lengthNt - a.o.lengthNt) : all;
  });
  const counts = $derived.by(() => {
    let plus = 0;
    let longest = 0;
    for (const o of res?.orfs || []) {
      if (o.strand === 1) plus++;
      if (o.lengthAa > longest) longest = o.lengthAa;
    }
    return { plus, minus: (res?.orfs.length || 0) - plus, longest };
  });
  let selIndex = $state(-1);
  const pages = $derived(Math.max(1, Math.ceil(rows.length / PAGE)));
  const shown = $derived(rows.slice(page * PAGE, page * PAGE + PAGE));

  $effect(() => {
    void res;
    void sort;
    page = 0;
    selected = null;
  });

  function pick(o: Orf, i: number) {
    selected = o;
    selIndex = i;
  }

  // Step-by-step view: the picked ORF read codon by codon.
  let showSteps = $state(false);
  let stepsDna = $state("");
  const STEP_HEAD = 30;
  const STEP_TAIL = 6;
  $effect(() => {
    const o = selected;
    stepsDna = "";
    if (!o || !showSteps) return;
    let live = true;
    runner
      .run<string>("steps", "orfDna", { text, record, orfs: [[o.strand, o.start, o.end, "orf"]] })
      .then((fa) => {
        if (live) stepsDna = fa.split("\n").slice(1).join("").toUpperCase();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  });
  const steps = $derived.by(() => {
    if (!stepsDna || !selected) return null;
    const codons: { i: number; codon: string; aa: string }[] = [];
    for (let k = 0; k + 2 < stepsDna.length; k += 3) {
      const c = stepsDna.slice(k, k + 3);
      codons.push({ i: k / 3, codon: c, aa: k === 0 ? "M" : translate(c, code) });
    }
    const long = codons.length > STEP_HEAD + STEP_TAIL + 2;
    return {
      head: long ? codons.slice(0, STEP_HEAD) : codons,
      tail: long ? codons.slice(-STEP_TAIL) : [],
      hidden: long ? codons.length - STEP_HEAD - STEP_TAIL : 0,
      stop: codons[codons.length - 1]?.codon || "",
      count: codons.length,
      codeName: geneticCode(code).name,
    };
  });
  function orfId(o: Orf, i: number) {
    return `${res?.id || "seq"}_ORF${i + 1}`;
  }
  function loc(o: Orf) {
    return o.strand === 1 ? `${fmt(o.start)}..${fmt(o.end)}` : `complement(${fmt(o.start)}..${fmt(o.end)})`;
  }
  function frameLabel(f: number) {
    return f > 0 ? `+${f}` : `${f}`;
  }

  // Map: one bar per ORF while there are few, else a density strip, so drawing stays fast.
  const W = 1000;
  const map = $derived.by(() => {
    if (!res || !res.length) return null;
    const L = res.length;
    if (res.orfs.length <= 1500) {
      return {
        bars: res.orfs.map((o) => ({ o, x: (o.start / L) * W, w: Math.max(1, ((o.end - o.start) / L) * W) })),
        bins: null,
      };
    }
    const n = 250;
    const plus = new Array(n).fill(0);
    const minus = new Array(n).fill(0);
    for (const o of res.orfs) {
      const b = Math.min(n - 1, Math.floor((((o.start + o.end) / 2) / L) * n));
      (o.strand === 1 ? plus : minus)[b]++;
    }
    const max = Math.max(1, ...plus, ...minus);
    return { bars: null, bins: { plus: plus.map((v) => v / max), minus: minus.map((v) => v / max), w: W / n } };
  });

  const proteinsFasta = () =>
    toFasta(res!.orfs.map((o, i) => ({ id: orfId(o, i), desc: `${loc(o).replace(/,/g, "")} ${o.lengthAa} aa`, seq: o.protein })));
  const table = () =>
    csv([
      ["orf", "strand", "frame", "start", "end", "length_nt", "length_aa", "start_codon"],
      ...res!.orfs.map((o, i) => [orfId(o, i), o.strand === 1 ? "+" : "-", frameLabel(o.frame), o.start, o.end, o.lengthNt, o.lengthAa, o.startCodon]),
    ]);
  const dnaFasta = () =>
    runner.run<string>("export", "orfDna", {
      text,
      record,
      orfs: res!.orfs.map((o, i) => [o.strand, o.start, o.end, orfId(o, i)]),
    });
</script>

<SeqTool toolId="find-orfs" busy={job.busy} progress={job.progress} error={job.error} onCancel={() => job.cancel()}>
  {#snippet controls()}
    <SequenceInput {runner} bind:text bind:name bind:record bind:summary pickRecord example={{ name: "Example", text: REGION_20K }} />
    <div class="opts">
      <label class="field wide">
        <span>Genetic code</span>
        <select bind:value={code}>
          {#each CODE_OPTIONS as c}<option value={c.id}>{c.label}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Start codon</span>
        <select bind:value={startMode}>
          <option value="atg">ATG only</option>
          <option value="alternative">ATG and alternative starts</option>
          <option value="any">Any sense codon</option>
        </select>
      </label>
      <label class="field">
        <span>Shortest ORF</span>
        <select bind:value={minLength}>
          {#each [30, 75, 150, 300, 600] as n}<option value={n}>{n} nt</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>Strands</span>
        <select bind:value={strands}>
          <option value="both">Both</option>
          <option value="plus">Plus only</option>
          <option value="minus">Minus only</option>
        </select>
      </label>
    </div>
    <p class="note">Each ORF runs from the first start codon after a stop to the next stop, stop included. Shorter ORFs inside a longer one are not listed.</p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste DNA or load a genome to find its open reading frames.</p>
    {:else if res}
      <div class="tiles">
        <div class="tile"><span class="k">ORFs</span><span class="v">{fmt(res.orfs.length)}</span></div>
        <div class="tile"><span class="k">Plus strand</span><span class="v">{fmt(counts.plus)}</span></div>
        <div class="tile"><span class="k">Minus strand</span><span class="v">{fmt(counts.minus)}</span></div>
        <div class="tile"><span class="k">Longest</span><span class="v">{fmt(counts.longest)} aa</span></div>
      </div>

      {#if map}
        <div class="panel">
          <svg class="map" viewBox="0 0 {W} 64" preserveAspectRatio="none" role="img" aria-label="ORF positions on the sequence">
            <line x1="0" x2={W} y1="32" y2="32" class="axis" />
            {#if map.bars}
              {#each map.bars as b}
                <rect
                  x={b.x}
                  y={b.o.strand === 1 ? 10 : 36}
                  width={b.w}
                  height="18"
                  class:plus={b.o.strand === 1}
                  class:minus={b.o.strand === -1}
                  class:on={selected === b.o}
                />
              {/each}
            {:else if map.bins}
              {#each map.bins.plus as v, i}<rect x={i * map.bins.w} y={28 - 20 * v} width={map.bins.w} height={20 * v} class="plus" />{/each}
              {#each map.bins.minus as v, i}<rect x={i * map.bins.w} y="36" width={map.bins.w} height={20 * v} class="minus" />{/each}
            {/if}
          </svg>
          <div class="legend">
            <span><i class="sw plus"></i>Plus strand</span>
            <span><i class="sw minus"></i>Minus strand</span>
            <span class="muted">1 to {fmt(res.length)} bp{map.bins ? ", shown as ORFs per region" : ""}</span>
          </div>
        </div>
      {/if}

      {#if selected}
        {@const i = selIndex}
        <div class="panel">
          <h2>{orfId(selected, i)} <span class="muted">· {loc(selected)}, frame {frameLabel(selected.frame)}, {fmt(selected.lengthAa)} aa, starts with {selected.startCodon}</span></h2>
          <pre class="mono prot">{selected.protein}</pre>
          <label class="check"><input type="checkbox" bind:checked={showSteps} /> Show the steps</label>
          {#if showSteps && steps}
            <ol class="steps">
              <li>
                {#if selected.strand === 1}Read the top strand as given{:else}Read the reverse complement (the bottom strand, 5′ to 3′){/if}, in frame {frameLabel(selected.frame)}: the
                codons start at base {Math.abs(selected.frame)} of that strand.
              </li>
              <li>Find a start codon. Here it is {selected.startCodon}, read as M (methionine) at the start of a protein.</li>
              <li>Read one codon (3 bases) at a time and look each one up in the {steps.codeName} genetic code.</li>
              <li>Stop at the first stop codon, {steps.stop}. It ends the protein and adds no amino acid.</li>
              <li>{fmt(steps.count)} codons, so {fmt(steps.count - 1)} amino acids and {fmt(steps.count * 3)} bases with the stop.</li>
            </ol>
            <div class="codons" aria-label="Codons and amino acids">
              {#each steps.head as c (c.i)}
                <span class="cod" class:start={c.i === 0} class:stop={c.aa === "*"}><b>{c.codon}</b><i>{c.aa}</i></span>
              {/each}
              {#if steps.hidden}<span class="gap">… {fmt(steps.hidden)} more codons …</span>{/if}
              {#each steps.tail as c (c.i)}
                <span class="cod" class:stop={c.aa === "*"}><b>{c.codon}</b><i>{c.aa}</i></span>
              {/each}
            </div>
          {/if}
          <ResultActions
            toolId="find-orfs"
            outputs={[{ label: "Protein", filename: `${orfId(selected, i)}.faa`, text: () => toFasta([{ id: orfId(selected!, i), seq: selected!.protein }]) }]}
            open={{ kind: "protein", label: "this ORF's protein", name: `${orfId(selected, i)}.faa`, text: () => toFasta([{ id: orfId(selected!, i), seq: selected!.protein }]) }}
          />
        </div>
      {/if}

      {#if res.orfs.length}
        <div class="panel tablewrap">
          <div class="thead">
            <div class="seg" role="group" aria-label="Sort">
              <button type="button" aria-pressed={sort === "start"} onclick={() => (sort = "start")}>By position</button>
              <button type="button" aria-pressed={sort === "length"} onclick={() => (sort = "length")}>Longest first</button>
            </div>
            <span class="muted">Tap a row to see its protein.</span>
          </div>
          <div class="scroll-x">
            <table class="data">
              <thead>
                <tr><th>ORF</th><th>Location</th><th>Frame</th><th class="num">Length</th><th class="num">Protein</th><th>Start</th></tr>
              </thead>
              <tbody>
                {#each shown as { o, i } (i)}
                  <tr class="click" class:sel={selected === o} onclick={() => pick(o, i)}>
                    <td><button type="button" class="link" onclick={() => pick(o, i)}>{orfId(o, i).replace(`${res.id}_`, "")}</button></td>
                    <td>{loc(o)}</td>
                    <td>{frameLabel(o.frame)}</td>
                    <td class="num">{fmt(o.lengthNt)} nt</td>
                    <td class="num">{fmt(o.lengthAa)} aa</td>
                    <td>{o.startCodon}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if pages > 1}
            <div class="pager">
              <button type="button" class="btn small" disabled={page === 0} onclick={() => (page -= 1)}>Previous</button>
              <span>Page {page + 1} of {fmt(pages)}</span>
              <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => (page += 1)}>Next</button>
            </div>
          {/if}
        </div>
        <ResultActions
          toolId="find-orfs"
          outputs={[
            { label: "Proteins (FASTA)", filename: `${stem}_orfs.faa`, text: proteinsFasta },
            { label: "ORF DNA (FASTA)", filename: `${stem}_orfs.fna`, text: dnaFasta },
            { label: "Table (CSV)", filename: `${stem}_orfs.csv`, mime: "text/csv", text: table },
          ]}
          send={[
            { kind: "dna", name: `${stem}_orfs.fna`, label: "ORF DNA", text: dnaFasta },
            { kind: "protein", name: `${stem}_orfs.faa`, label: "ORF proteins", text: proteinsFasta },
          ]}
        />
      {:else}
        <p class="empty">No ORFs of {minLength} nt or longer. Try a shorter minimum or another start codon setting.</p>
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .map {
    width: 100%;
    height: 64px;
    display: block;
  }
  .axis {
    stroke: var(--rule);
    stroke-width: 2;
  }
  rect.plus,
  .sw.plus {
    fill: var(--std);
    background: var(--std);
  }
  rect.minus,
  .sw.minus {
    fill: var(--alt);
    background: var(--alt);
  }
  rect.on {
    fill: var(--ink);
  }
  .legend {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    font-size: 12px;
    margin-top: 6px;
    color: var(--ink2);
  }
  .sw {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 5px;
  }
  .prot {
    max-height: 8em;
    overflow: auto;
    margin-bottom: 10px;
  }
  .tablewrap {
    padding: 0;
    overflow: hidden;
  }
  .thead {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 10px 12px;
    font-size: 13px;
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    color: var(--std);
    font: inherit;
    font-weight: 600;
    min-height: 0;
  }
  .pager {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding: 10px;
    font-size: 13px;
  }
  .check {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 14px;
    margin: 8px 0;
  }
  .steps {
    margin: 0 0 8px;
    padding-left: 20px;
    font-size: 14px;
  }
  .steps li {
    margin: 2px 0;
  }
  .codons {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-bottom: 10px;
  }
  .cod {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    min-width: 38px;
    padding: 3px 4px;
    border: 1px solid var(--rule);
    border-radius: 6px;
    font-family: var(--mono, ui-monospace, Consolas, monospace);
    font-size: 12.5px;
  }
  .cod i {
    font-style: normal;
    font-weight: 700;
  }
  .cod.start {
    border-color: var(--std);
    background: color-mix(in srgb, var(--std) 15%, transparent);
  }
  .cod.stop {
    border-color: var(--danger);
    background: color-mix(in srgb, var(--danger) 12%, transparent);
  }
  .gap {
    align-self: center;
    font-size: 12.5px;
    color: var(--ink2);
    padding: 0 6px;
  }
</style>
