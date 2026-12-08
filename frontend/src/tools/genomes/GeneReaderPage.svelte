<script lang="ts">
  import { setHandoff } from "../../lib/handoff";
  import { navigate } from "../../lib/router";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv, fmt } from "../sequences/util";
  import { AUGUSTUS_EXAMPLE, AUGUSTUS_TYPES, eukGff, GENSCAN_EXAMPLE, GENSCAN_TYPES, parseEukPrediction, type EukGene, type EukResult } from "./euk";

  let text = $state("");
  let fileInput: HTMLInputElement | undefined = $state();
  let picked = $state<EukGene | null>(null);
  let exampleNote = $state(false);

  const parsed = $derived.by((): { r: EukResult | null; error: string } => {
    if (!text.trim()) return { r: null, error: "" };
    try {
      const r = parseEukPrediction(text);
      if (!r.genes.length) return { r: null, error: `This is ${r.program} output, but it lists no genes.` };
      return { r, error: "" };
    } catch (e) {
      return { r: null, error: e instanceof Error ? e.message : "Could not read this." };
    }
  });
  const res = $derived(parsed.r);
  $effect(() => {
    picked = res?.genes[0] || null;
  });

  const stats = $derived.by(() => {
    if (!res) return null;
    const g = res.genes;
    const exons = g.reduce((a, x) => a + x.exons, 0);
    const largest = g.reduce((a, x) => (x.end - x.start > a.end - a.start ? x : a), g[0]);
    return { exons, perGene: exons / g.length, single: g.filter((x) => x.exons === 1).length, largest };
  });
  const TYPES = $derived<Record<string, string>>(res?.program === "GENSCAN" ? GENSCAN_TYPES : AUGUSTUS_TYPES);

  async function load(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    text = await f.text();
    exampleNote = false;
    (e.target as HTMLInputElement).value = "";
  }

  function example(which: "GENSCAN" | "AUGUSTUS") {
    text = which === "GENSCAN" ? GENSCAN_EXAMPLE : AUGUSTUS_EXAMPLE;
    exampleNote = true;
  }

  const span = (g: EukGene) => g.end - g.start + 1;
  const probText = (p: number | null) => (p === null || Number.isNaN(p) ? "" : `${(p * 100).toFixed(0)}%`);

  function proteinsFasta(): string {
    return res!.genes.filter((g) => g.protein).map((g) => `>${g.id.replace(/\s+/g, "_")} ${g.seqid}:${g.start}-${g.end}(${g.strand})\n${g.protein.replace(/(.{60})/g, "$1\n")}\n`).join("");
  }
  function tableCsv(): string {
    return csv([
      ["gene", "sequence", "strand", "start", "end", "span_bp", "coding_exons", "coding_bp", "protein_aa", "lowest_exon_probability"],
      ...res!.genes.map((g) => [g.id, g.seqid, g.strand, g.start, g.end, span(g), g.exons, g.coding, g.protein.length || "", g.minProb ?? ""]),
    ]);
  }

  function openProtein(g: EukGene) {
    setHandoff({ kind: "protein", name: `${g.id.replace(/\s+/g, "_")}.faa`, text: `>${g.id.replace(/\s+/g, "_")}\n${g.protein}\n`, fromTool: "gene-reader", toTool: "protein-props" });
    navigate("/tools/protein-props");
  }

  // Exon and intron picture of one gene, drawn 5' to 3' on its own strand.
  const DW = 640;
  const diagram = $derived.by(() => {
    const g = picked;
    if (!g) return null;
    const lo = Math.min(g.start, ...g.parts.map((p) => p.start));
    const hi = Math.max(g.end, ...g.parts.map((p) => p.end));
    const L = Math.max(1, hi - lo + 1);
    const x = (pos: number) => {
      const f = (pos - lo) / L;
      return 10 + (g.strand === "-" ? 1 - f : f) * (DW - 20);
    };
    const coding = g.parts.filter((p) => ["Init", "Intr", "Term", "Sngl", "CDS"].includes(p.type));
    const other = g.parts.filter((p) => ["Prom", "PlyA", "tss", "tts", "start_codon", "stop_codon"].includes(p.type));
    return {
      exons: coding.map((p) => ({ x: Math.min(x(p.start), x(p.end + 1)), w: Math.max(2, Math.abs(x(p.end + 1) - x(p.start))), label: p.type, prob: p.prob })),
      marks: other.map((p) => ({ x: x(g.strand === "-" ? p.end : p.start), label: p.type })),
      lo,
      hi,
    };
  });
</script>

<SeqTool toolId="gene-reader" error={parsed.error}>
  {#snippet controls()}
    <label class="field">
      <span>GENSCAN or AUGUSTUS output</span>
      <textarea bind:value={text} rows="9" spellcheck="false" placeholder="Paste the text GENSCAN shows, or AUGUSTUS GFF/GTF output (with its # protein sequence lines)." oninput={() => (exampleNote = false)}></textarea>
    </label>
    <div class="row">
      <button type="button" class="btn small" onclick={() => fileInput?.click()}>Load file</button>
      <button type="button" class="btn small" onclick={() => example("GENSCAN")}>GENSCAN example</button>
      <button type="button" class="btn small" onclick={() => example("AUGUSTUS")}>AUGUSTUS example</button>
      {#if text}<button type="button" class="btn small" onclick={() => (text = "")}>Clear</button>{/if}
      <input bind:this={fileInput} type="file" accept=".txt,.gff,.gff3,.gtf,.out,text/plain" hidden onchange={load} />
    </div>
    {#if exampleNote}<p class="note">The examples are made up, in the exact layout each program uses. They are not real predictions.</p>{/if}
    <p class="note">
      Eukaryote genes have introns, so they need programs trained on each species. Run
      <a href="http://hollywood.mit.edu/GENSCAN.html" target="_blank" rel="noopener">GENSCAN</a> (vertebrates, plants) or
      <a href="https://bioinf.uni-greifswald.de/augustus/submission.php" target="_blank" rel="noopener">AUGUSTUS</a> (many species) on their websites, then paste the result here. For bacteria
      and archaea, use Gene prediction.
    </p>
  {/snippet}

  {#snippet results()}
    {#if !text.trim()}
      <p class="empty">Paste GENSCAN or AUGUSTUS output to see the genes, their exons and proteins, with each part explained.</p>
    {:else if res && stats}
      <div class="tiles">
        <div class="tile"><span class="k">Program</span><span class="v">{res.program}</span>{#if res.matrix}<span class="muted">{res.matrix}</span>{/if}</div>
        <div class="tile"><span class="k">Genes</span><span class="v">{fmt(res.genes.length)}</span><span class="muted">{stats.single} with one exon</span></div>
        <div class="tile"><span class="k">Coding exons</span><span class="v">{fmt(stats.exons)}</span><span class="muted">{stats.perGene.toFixed(1)} per gene</span></div>
        <div class="tile"><span class="k">Largest gene</span><span class="v">{fmt(span(stats.largest))} bp</span><span class="muted">{stats.largest.id}</span></div>
      </div>
      {#if res.length}<p class="note">Sequence {res.seqid}: {fmt(res.length)} bp, {res.gc}% GC.</p>{/if}

      <div class="panel scroll-x">
        <table class="data">
          <thead><tr><th>Gene</th><th>Strand</th><th class="num">Start</th><th class="num">End</th><th class="num">Exons</th><th class="num">Coding bp</th><th class="num">Protein</th><th class="num">Lowest exon P</th></tr></thead>
          <tbody>
            {#each res.genes as g (g.id)}
              <tr class="click" class:sel={g === picked} onclick={() => (picked = g)}>
                <td><button type="button" class="link" onclick={(e) => { e.stopPropagation(); picked = g; }}>{g.id}</button></td>
                <td>{g.strand}</td>
                <td class="num">{fmt(g.start)}</td>
                <td class="num">{fmt(g.end)}</td>
                <td class="num">{g.exons}</td>
                <td class="num">{fmt(g.coding)}</td>
                <td class="num">{g.protein ? `${fmt(g.protein.length)} aa` : ""}</td>
                <td class="num">{probText(g.minProb)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      {#if picked && diagram}
        <div class="panel">
          <h2>{picked.id} <span class="muted">· {picked.strand === "+" ? "plus" : "minus"} strand, {fmt(picked.start)} to {fmt(picked.end)}, {picked.exons} coding exon{picked.exons === 1 ? "" : "s"}</span></h2>
          <svg class="gene" viewBox="0 0 {DW} 64" role="img" aria-label="Exons and introns of {picked.id}">
            <line x1="10" x2={DW - 10} y1="30" y2="30" class="intron" />
            {#each diagram.exons as e}<rect x={e.x} y="20" width={e.w} height="20" rx="3" class="exon" />{/each}
            {#each diagram.marks as m}<line x1={m.x} x2={m.x} y1="12" y2="48" class="mark" /><text x={m.x} y="60" text-anchor="middle" class="lab">{m.label}</text>{/each}
            <text x="10" y="10" class="lab">5′</text>
            <text x={DW - 10} y="10" text-anchor="end" class="lab">3′</text>
          </svg>
          <p class="note">Boxes are coding exons and the line between them is an intron, drawn 5′ to 3′ along the gene's own strand.</p>
          <div class="scroll-x">
            <table class="data">
              <thead><tr><th>Part</th><th>What it is</th><th class="num">Start</th><th class="num">End</th><th class="num">Length</th><th class="num">P</th></tr></thead>
              <tbody>
                {#each picked.strand === "-" ? [...picked.parts].reverse() : picked.parts as p}
                  <tr>
                    <td><strong>{p.type}</strong></td>
                    <td class="what">{TYPES[p.type] || ""}</td>
                    <td class="num">{fmt(p.start)}</td>
                    <td class="num">{fmt(p.end)}</td>
                    <td class="num">{fmt(p.end - p.start + 1)}</td>
                    <td class="num">{probText(p.prob)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if picked.protein}
            <h3>Protein ({fmt(picked.protein.length)} aa)</h3>
            <pre class="mono prot">{picked.protein}</pre>
            <button type="button" class="btn small" onclick={() => openProtein(picked!)}>Open in Protein properties</button>
          {/if}
        </div>
      {/if}

      <details class="panel help">
        <summary>How to read {res.program} output</summary>
        {#if res.program === "GENSCAN"}
          <ul>
            <li><strong>Gn.Ex</strong>: Gene number and exon number (1.02 is exon 2 of gene 1).</li>
            <li><strong>Type</strong>: Init, Intr, Term or Sngl for coding exons; Prom and PlyA for the promoter and poly-A signal.</li>
            <li><strong>S</strong>: Strand. On the minus strand, Begin is larger than End.</li>
            <li><strong>Fr, Ph</strong>: Reading frame and phase, which say where the codons start in the exon.</li>
            <li><strong>I/Ac, Do/T</strong>: Scores of the splice sites (acceptor and donor) or of the start and stop.</li>
            <li><strong>CodRg</strong>: Coding score of the exon. <strong>P</strong>: Probability the exon is correct (above 0.9 is good, under 0.5 is a guess). <strong>Tscr</strong>: Total exon score.</li>
          </ul>
        {:else}
          <ul>
            <li>Each line is a part of a gene, in GFF/GTF columns: sequence, program, part, start, end, score, strand, frame, gene and transcript names.</li>
            <li><strong>Score</strong>: AUGUSTUS's probability for the part (0 to 1). Higher is surer.</li>
            <li><strong>Frame</strong> of a CDS: how many bases to skip before the first whole codon (0, 1 or 2).</li>
            <li>The protein is in the <code># protein sequence = [...]</code> lines after each gene.</li>
          </ul>
        {/if}
      </details>

      <ResultActions
        toolId="gene-reader"
        send={[{ kind: "protein", name: `${res.seqid}_proteins.faa`, label: "the proteins", text: proteinsFasta }]}
        outputs={[
          { label: "Genes (GFF3)", filename: `${res.seqid}_${res.program.toLowerCase()}.gff3`, mime: "text/plain", text: () => eukGff(res) },
          { label: "Proteins (FASTA)", filename: `${res.seqid}_${res.program.toLowerCase()}_proteins.faa`, text: proteinsFasta },
          { label: "Gene table (CSV)", filename: `${res.seqid}_${res.program.toLowerCase()}_genes.csv`, mime: "text/csv", text: tableCsv },
        ]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  textarea {
    width: 100%;
    resize: vertical;
    padding: 10px 12px;
    border: 1px solid var(--rule);
    border-radius: 8px;
    background: var(--panel);
    color: var(--ink);
    font: 12.5px/1.45 ui-monospace, "Cascadia Mono", Consolas, monospace;
  }
  textarea:focus {
    outline: 2px solid var(--std);
    outline-offset: 0;
    border-color: transparent;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .gene {
    width: 100%;
    height: auto;
    max-height: 90px;
  }
  .intron {
    stroke: var(--ink2);
    stroke-width: 1.5;
  }
  .exon {
    fill: var(--std);
  }
  .mark {
    stroke: var(--alt);
    stroke-width: 2;
  }
  .lab {
    font-size: 10px;
    fill: var(--ink);
  }
  .what {
    white-space: normal !important;
    min-width: 180px;
    color: var(--ink2);
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--std);
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    text-align: left;
    min-height: 0;
  }
  .prot {
    font-family: var(--mono, ui-monospace, Consolas, monospace);
    font-size: 12.5px;
    max-height: 8em;
    overflow: auto;
    white-space: pre-wrap;
    word-break: break-all;
  }
  .help summary {
    cursor: pointer;
    font-weight: 600;
  }
  .help ul {
    margin: 8px 0 0;
    padding-left: 18px;
    font-size: 14px;
  }
</style>
