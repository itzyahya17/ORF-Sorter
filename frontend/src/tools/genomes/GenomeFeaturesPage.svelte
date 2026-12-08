<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { setHandoff } from "../../lib/handoff";
  import { addFile, ensureDefaultProject, getActiveProjectId } from "../../lib/projects";
  import { navigate } from "../../lib/router";
  import { ORF_OPEN_KEY } from "../../lib/orf-legacy";
  import { needsMobileDataWarning } from "../../lib/network";
  import { svgToPng } from "../alignment/treedraw";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName, fmt, PAGE } from "../sequences/util";
  import { Cancelled } from "../sequences/runner";
  import { AMR_METHODS, featuresGff, KIND_INFO, MIN_SINGLE, type Feature, type ProdigalGene } from "./features";
  import type { PredictResult } from "./genomes.worker";
  import GenomeMap, { MAP_PRINT } from "./GenomeMap.svelte";
  import { bp, genomeMapSvg, laneCounts, type View } from "./map";
  import { createGenomeRunner, SAMPLE_GENOME } from "./runner";

  let { focus }: { focus: "genes" | "trna" | "crispr" | "amr" } = $props();

  // Each tool page passes a fixed focus, so reading it once is enough.
  const FOCUS = untrack(() => focus);
  const TOOL = { genes: "gene-predict", trna: "trna", crispr: "crispr", amr: "resistance" }[FOCUS];
  /** Set once the resistance database has been downloaded, so the mobile data question is asked only once. */
  const AMR_FETCHED_KEY = "bioloom-amr-fetched";
  const runner = createGenomeRunner();
  onDestroy(() => runner.destroy());

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  // What to look for. The page's own kind is always on.
  let wantGenes = $state(FOCUS === "genes" || FOCUS === "amr");
  let wantTrna = $state(FOCUS === "genes" || FOCUS === "trna");
  let wantCrispr = $state(FOCUS === "genes" || FOCUS === "crispr");
  let wantAmr = $state(FOCUS === "amr");
  let askDownload = $state(false);
  let table = $state(11);
  let meta = $state(false);
  let closed = $state(false);

  let busy = $state(false);
  let progress = $state(0);
  let phase = $state("");
  let error = $state("");
  let result = $state.raw<PredictResult | null>(null);
  let loadingExample = $state(false);

  let selected = $state.raw<Feature | null>(null);
  let seq = $state("");
  let view = $state<View>({ from: 1, to: 1 });
  let map: GenomeMap | undefined = $state();
  let kindFilter = $state("all");
  let page = $state(0);
  let orfNote = $state("");

  const total = $derived(summary?.total || 0);
  const isDna = $derived(!!summary && summary.kind !== "protein" && total > 0);
  const short = $derived(total > 0 && total < MIN_SINGLE);

  $effect(() => {
    if (!text.trim()) {
      result = null;
      error = "";
    }
  });

  async function loadExample() {
    loadingExample = true;
    error = "";
    try {
      const r = await fetch(SAMPLE_GENOME.url);
      if (!r.ok) throw new Error(`The example could not be loaded (${r.status}).`);
      text = await r.text();
      name = SAMPLE_GENOME.name;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      loadingExample = false;
    }
  }

  const amrOn = () => focus === "amr" || wantAmr;

  async function run(confirmed = false) {
    if (amrOn() && !confirmed && !localStorage.getItem(AMR_FETCHED_KEY) && needsMobileDataWarning()) {
      askDownload = true;
      return;
    }
    askDownload = false;
    busy = true;
    progress = 0;
    phase = "Starting";
    error = "";
    orfNote = "";
    try {
      const r = await runner.run<PredictResult>(
        "predict",
        "predict",
        { text, table, meta, closed, genes: focus === "genes" || wantGenes, trna: focus === "trna" || wantTrna, crispr: focus === "crispr" || wantCrispr, amr: amrOn() },
        (f, note) => {
          progress = f;
          if (note) phase = note;
        },
      );
      result = r;
      if (r.ran.amr) localStorage.setItem(AMR_FETCHED_KEY, "1");
      selected = null;
      page = 0;
      kindFilter = r.ran.amr && FOCUS === "amr" ? "amr" : "all";
    } catch (e) {
      if (!(e instanceof Cancelled)) error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  function cancel() {
    runner.cancel();
    busy = false;
  }

  const all = $derived<Feature[]>(result ? [...result.genes, ...result.rnas, ...result.crispr, ...result.amr].sort((a, b) => (a.seqid === b.seqid ? a.start - b.start : 0)) : []);
  const counts = $derived(laneCounts(all));
  const lanes = $derived(result ? [...(result.ran.genes ? ["fwd", "rev"] : []), ...(result.ran.trna ? ["rna"] : []), ...(result.ran.crispr ? ["crispr"] : []), ...(result.ran.amr ? ["amr"] : [])] : []);
  const genes = $derived(result?.genes || []);
  const geneStats = $derived.by(() => {
    if (!result || !genes.length) return null;
    const starts: Record<string, number> = {};
    let coding = 0;
    for (const g of genes) {
      starts[g.startCodon] = (starts[g.startCodon] || 0) + 1;
      coding += g.end - g.start + 1;
    }
    // Largest and smallest among complete genes, since a gene cut by a sequence end has no true length.
    const complete = genes.filter((g) => g.partial === "00");
    const len = (g: Feature) => g.end - g.start + 1;
    let largest: ProdigalGene | null = null;
    let smallest: ProdigalGene | null = null;
    for (const g of complete) {
      if (!largest || len(g) > len(largest)) largest = g;
      if (!smallest || len(g) < len(smallest)) smallest = g;
    }
    const average = complete.length ? complete.reduce((a, g) => a + len(g), 0) / complete.length : 0;
    return { starts, density: coding / result.total, partial: genes.length - complete.length, largest, smallest, average };
  });
  const listed = $derived(kindFilter === "all" ? all : all.filter((f) => (kindFilter === "rna" ? f.kind === "trna" || f.kind === "tmrna" : f.kind === kindFilter)));
  const pages = $derived(Math.max(1, Math.ceil(listed.length / PAGE)));
  const mixed = $derived(new Set(listed.map((f) => (f.kind === "tmrna" ? "trna" : f.kind))).size > 1);
  const stem = $derived(baseName(name, summary));

  // Proteins by gene, read from Prodigal's FASTA only when a gene is picked.
  const proteinOf = $derived.by(() => {
    const m = new Map<string, string>();
    if (!result?.proteins) return m;
    for (const block of result.proteins.split(">").slice(1)) {
      const nl = block.indexOf("\n");
      const id = block.slice(0, nl).match(/ID=([^;]+)/)?.[1];
      if (id) m.set(id, block.slice(nl + 1).replace(/\s+/g, "").replace(/\*$/, ""));
    }
    return m;
  });
  const pickedGeneId = $derived(selected?.kind === "cds" ? selected.attrs.ID : selected?.kind === "amr" ? selected.attrs.gene : "");
  const pickedProtein = $derived(pickedGeneId ? proteinOf.get(pickedGeneId) || "" : "");
  const geneKey = (g: Feature) => `${g.seqid}|${g.attrs.ID}`;

  function sendProtein(tool: string) {
    if (!selected || !pickedProtein) return;
    setHandoff({ kind: "protein", name: `${selected.seqid}_${pickedGeneId}`, text: `>${selected.seqid}_${pickedGeneId}\n${pickedProtein}\n`, fromTool: TOOL });
    navigate(`/tools/${tool}`);
  }

  function detail(f: Feature): string {
    if (f.kind === "cds") {
      const g = f as ProdigalGene;
      return `${g.startCodon === "Edge" ? "Runs off the end" : g.startCodon + " start"}, confidence ${g.conf.toFixed(1)}%`;
    }
    if (f.kind === "trna") return f.attrs.anticodon ? `Anticodon ${f.attrs.anticodon}` : "";
    if (f.kind === "tmrna") return f.attrs.tag_peptide ? `Tag ${f.attrs.tag_peptide}` : "";
    if (f.kind === "crispr") return `${f.attrs.repeats} repeats of ${f.attrs.repeat_length} bp, spacers ${f.attrs.spacer_length} bp`;
    if (f.kind === "amr") return `${drug(f)}, ${Number(f.attrs.identity).toFixed(1)}% identical`;
    return "";
  }

  const upFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

  /** "BETA-LACTAM" reads better as "Beta-lactam". */
  function drug(f: Feature): string {
    const t = (f.attrs.subclass && f.attrs.subclass !== f.attrs.class ? `${f.attrs.class} (${f.attrs.subclass})` : f.attrs.class || "").toLowerCase().replace(/\//g, ", ");
    return upFirst(t);
  }

  function tableTsv(): string {
    const rows = [["type", "name", "sequence", "start", "end", "strand", "length_bp", "details"]];
    for (const f of all) rows.push([KIND_INFO[f.kind].name, f.label, f.seqid, String(f.start), String(f.end), f.strand, String(f.end - f.start + 1), detail(f)]);
    return rows.map((r) => r.join("\t")).join("\n") + "\n";
  }

  const exportMap = () =>
    genomeMapSvg({ features: all.filter((f) => f.seqid === seq), view, width: 1200, lanes, colors: MAP_PRINT, caption: `${seq}: ${bp(view.from)} to ${bp(view.to)}` });

  async function openInOrfSorter() {
    if (!result) return;
    orfNote = "Saving the genome and genes to the project…";
    try {
      const pid = getActiveProjectId() || (await ensureDefaultProject()).id;
      const fasta = await runner.run<string>("fasta", "fasta", { text });
      const a = await addFile(pid, new Blob([fasta], { type: "text/plain" }), `${stem}.fasta`, TOOL);
      const b = await addFile(pid, new Blob([result.gff], { type: "text/plain" }), `${stem}_prodigal.gff3`, TOOL);
      sessionStorage.setItem(ORF_OPEN_KEY, JSON.stringify([a.id, b.id]));
      navigate("/tools/orf-sorter");
    } catch (e) {
      orfNote = `Could not save the files: ${e instanceof Error ? e.message : e}`;
    }
  }
</script>

<SeqTool toolId={TOOL} {busy} {progress} {error} onCancel={cancel}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["dna"]} bind:text bind:name bind:summary label="Genome" />
    <button type="button" class="btn small ex" disabled={loadingExample || busy} onclick={loadExample}>
      {loadingExample ? "Loading the example…" : `Example genome: M. tuberculosis (${SAMPLE_GENOME.size})`}
    </button>
    {#if focus !== "crispr" || wantGenes || wantTrna}
    <div class="opts">
      <label class="field wide">
        <span>Genetic code</span>
        <select bind:value={table}>
          <option value={11}>11. Bacteria, archaea and plastids</option>
          <option value={4}>4. Mycoplasma and Spiroplasma</option>
          {#if focus === "genes" || focus === "amr"}<option value={25}>25. Candidate division SR1 and Gracilibacteria</option>{/if}
        </select>
      </label>
    </div>
    {/if}
    {#if focus === "genes"}
      <label class="check"><input type="checkbox" bind:checked={meta} /> Short or mixed sequences (contigs from many species)</label>
      <label class="check"><input type="checkbox" bind:checked={closed} /> No genes running off the sequence ends</label>
    {/if}
    <fieldset class="also">
      <legend>Also find</legend>
      {#if focus === "trna" || focus === "crispr"}<label class="check"><input type="checkbox" bind:checked={wantGenes} /> Protein-coding genes (Prodigal)</label>{/if}
      {#if focus !== "trna"}<label class="check"><input type="checkbox" bind:checked={wantTrna} /> tRNA and tmRNA genes (ARAGORN)</label>{/if}
      {#if focus !== "crispr"}<label class="check"><input type="checkbox" bind:checked={wantCrispr} /> CRISPR arrays (PILER-CR)</label>{/if}
      {#if focus === "genes"}<label class="check"><input type="checkbox" bind:checked={wantAmr} /> Resistance genes (AMRFinderPlus)</label>{/if}
    </fieldset>
    {#if short && focus === "genes" && !meta}
      <p class="note">Under {fmt(MIN_SINGLE)} bp, so Prodigal will use its mode for short sequences, which uses ready-made models instead of training on this genome.</p>
    {/if}
    {#if askDownload}
      <div class="ask" role="alert">
        <p>Finding resistance genes downloads up to 20 MB the first time (BLAST and the NCBI database). This may use mobile data.</p>
        <div class="row">
          <button type="button" class="btn primary" onclick={() => run(true)}>Download and start</button>
          <button type="button" class="btn" onclick={() => (askDownload = false)}>Not now</button>
        </div>
      </div>
    {:else}
      <button type="button" class="btn primary start" disabled={!isDna || busy} onclick={() => run()}>
        {focus === "genes" ? "Find genes" : focus === "trna" ? "Find tRNA genes" : focus === "crispr" ? "Find CRISPR arrays" : "Find resistance genes"}
      </button>
    {/if}
    <p class="note">
      {#if focus === "genes"}Prodigal 2.6.3 runs on your device. A 4 Mb genome takes about 10 to 20 seconds.
      {:else if focus === "trna"}ARAGORN 1.2.41 runs on your device and finds tRNA and tmRNA genes in a few seconds.
      {:else if focus === "crispr"}PILER-CR 1.06 runs on your device and finds CRISPR repeat arrays in a few seconds.
      {:else}Prodigal finds the genes, then AMRFinderPlus 4.2.7 compares their proteins with NCBI's resistance proteins. A 4 Mb genome takes about 30 to 60 seconds.{/if}
      Nothing is uploaded.
    </p>
  {/snippet}

  {#snippet results()}
    {#if busy && phase}<p class="phase" role="status">{phase}…</p>{/if}
    {#if !text.trim()}
      <p class="empty">Paste or open a genome (FASTA or GenBank), or try the example M. tuberculosis genome.</p>
    {:else if !result && !busy}
      <p class="empty">{isDna ? "Press the button to start." : "This tool needs a DNA sequence."}</p>
      {#if focus === "amr"}
        <div class="panel limits">
          <h2>What this finds</h2>
          <p class="note">Acquired resistance genes and resistance genes found in many species, by protein match to the NCBI Reference Gene Catalog. Two kinds of results from the full AMRFinderPlus are not given here:</p>
          <ul class="note">
            <li>Matches found only with protein family models (HMMs). Their database is too big to download in a browser.</li>
            <li>Point mutations, which need the species to be named.</li>
          </ul>
        </div>
      {/if}
    {:else if result}
      <div class="tiles">
        {#if result.ran.genes}
          <div class="tile"><span class="k">Genes</span><span class="v">{fmt(genes.length)}</span></div>
          {#if geneStats && focus !== "amr"}
            <div class="tile"><span class="k">Coding</span><span class="v">{(geneStats.density * 100).toFixed(1)}%</span></div>
            <div class="tile"><span class="k">ATG starts</span><span class="v">{(((geneStats.starts.ATG || 0) / genes.length) * 100).toFixed(1)}%</span></div>
          {/if}
        {/if}
        {#if result.ran.trna}<div class="tile"><span class="k">tRNA</span><span class="v">{fmt(result.rnas.filter((f) => f.kind === "trna").length)}</span></div>{/if}
        {#if result.ran.crispr}<div class="tile"><span class="k">CRISPR arrays</span><span class="v">{fmt(result.crispr.length)}</span></div>{/if}
        {#if result.ran.amr}<div class="tile"><span class="k">Resistance genes</span><span class="v">{fmt(result.amr.length)}</span></div>{/if}
        <div class="tile"><span class="k">Sequence</span><span class="v">{bp(result.total)}</span></div>
      </div>
      {#if result.ran.amr}
        <p class="note">
          {result.amr.length ? `Classes: ${[...new Set(result.amr.map((f) => f.attrs.class.toLowerCase()))].sort().join(", ").replace(/\//g, ", ")}.` : "No known resistance gene matched."}
          NCBI database {result.amrVersion}. Matches by protein only: family-only (HMM) matches and point mutations are not looked for.
        </p>
      {/if}
      {#if result.ran.genes && focus !== "amr"}
        <p class="note">
          {result.mode === "meta" ? "Short-sequence mode: genes were found with Prodigal's ready-made models." : `Prodigal trained on this genome (GC ${result.models[0]?.gc.toFixed(1)}%, ${result.models[0]?.usesSd ? "uses Shine-Dalgarno binding sites" : "no Shine-Dalgarno binding sites found"}).`}
          {#if geneStats}{fmt(geneStats.starts.ATG || 0)} ATG, {fmt(geneStats.starts.GTG || 0)} GTG, {fmt(geneStats.starts.TTG || 0)} TTG starts{#if geneStats.partial}, {fmt(geneStats.partial)} cut by a sequence end{/if}.{/if}
        </p>
        {#if geneStats?.largest && geneStats.smallest}
          <p class="note sizes">
            Complete genes: largest
            <button type="button" class="link" onclick={() => map?.show(geneStats.largest!)}>{geneStats.largest.attrs.ID}</button>
            ({fmt(geneStats.largest.end - geneStats.largest.start + 1)} bp), smallest
            <button type="button" class="link" onclick={() => map?.show(geneStats.smallest!)}>{geneStats.smallest.attrs.ID}</button>
            ({fmt(geneStats.smallest.end - geneStats.smallest.start + 1)} bp), average {fmt(Math.round(geneStats.average))} bp.
          </p>
        {/if}
      {/if}

      <div class="panel">
        <GenomeMap bind:this={map} names={result.names} lengths={result.lengths} features={all} {lanes} bind:selected bind:seq bind:view />
        <ul class="key">
          {#if result.ran.genes}<li><i style:background={KIND_INFO.cds.color}></i>Gene</li><li><i style:background="#7FB8B3"></i>Gene cut by a sequence end</li>{/if}
          {#if result.ran.trna}<li><i style:background={KIND_INFO.trna.color}></i>tRNA</li><li><i style:background={KIND_INFO.tmrna.color}></i>tmRNA</li>{/if}
          {#if result.ran.crispr}<li><i style:background={KIND_INFO.crispr.color}></i>CRISPR array</li>{/if}
          {#if result.ran.amr}<li><i style:background={KIND_INFO.amr.color}></i>Resistance gene</li>{/if}
        </ul>
      </div>

      {#if selected}
        <div class="panel picked" aria-live="polite">
          <h2>{selected.kind === "cds" ? `Gene ${selected.attrs.ID}` : selected.label}</h2>
          <p class="lead">
            {KIND_INFO[selected.kind].name}, {fmt(selected.start)} to {fmt(selected.end)}{selected.strand !== "." ? `, ${selected.strand} strand` : ""}, {fmt(selected.end - selected.start + 1)} bp{#if selected.kind === "cds"}, {fmt(Math.floor((selected.end - selected.start + 1) / 3) - 1)} amino acids{/if}.
            {detail(selected)}.
          </p>
          {#if selected.kind === "crispr"}<p class="mono">Repeat: {selected.attrs.consensus}</p>{/if}
          {#if selected.kind === "amr"}
            <p class="lead">
              {upFirst(selected.attrs.product)}. {AMR_METHODS[selected.attrs.method] || selected.attrs.method}: {Number(selected.attrs.identity).toFixed(1)}% identical over {Number(selected.attrs.coverage).toFixed(1)}% of
              <a href={`https://www.ncbi.nlm.nih.gov/protein/${selected.attrs.closest}`} target="_blank" rel="noopener">{selected.attrs.closest}</a>. Gene {selected.attrs.gene}.
            </p>
          {/if}
          {#if pickedProtein}
            <p class="mono prot">{pickedProtein}</p>
            <div class="row">
              <button type="button" class="btn small" onclick={() => sendProtein("protein-props")}>Protein properties</button>
              <button type="button" class="btn small" onclick={() => sendProtein("domains")}>Domains</button>
              <button type="button" class="btn small" onclick={() => sendProtein("structure")}>Structure</button>
            </div>
          {/if}
        </div>
      {/if}

      {#if result.ran.genes && focus === "genes"}
        <div class="panel orf">
          <div>
            <h2>Sort these genes by start codon</h2>
            <p class="note">Opens ORF Sorter with this genome and these genes. No GeneMark file needed.</p>
          </div>
          <button type="button" class="btn" onclick={openInOrfSorter}>Open in ORF Sorter</button>
          {#if orfNote}<p class="note" role="status">{orfNote}</p>{/if}
        </div>
      {/if}

      <ResultActions
        toolId={TOOL}
        outputs={[
          { label: "All features (GFF3)", filename: `${stem}_features.gff3`, mime: "text/plain", text: () => featuresGff(all, result!.lengths) },
          ...(result.ran.genes
            ? [
                { label: "Proteins (FASTA)", filename: `${stem}_proteins.faa`, mime: "text/plain", text: () => result!.proteins },
                { label: "Gene sequences (FASTA)", filename: `${stem}_genes.fna`, mime: "text/plain", text: () => result!.nucleotides },
                { label: "Prodigal GFF", filename: `${stem}_prodigal.gff3`, mime: "text/plain", text: () => result!.gff },
              ]
            : []),
          ...(result.ran.amr ? [{ label: "AMRFinderPlus report (TSV)", filename: `${stem}_amrfinder.tsv`, mime: "text/tab-separated-values", text: () => result!.amrReport }] : []),
          { label: "Table (TSV)", filename: `${stem}_features.tsv`, mime: "text/tab-separated-values", text: tableTsv },
          { label: "Map picture (SVG)", filename: `${stem}_map.svg`, mime: "image/svg+xml", text: () => exportMap().svg },
          { label: "Map picture (PNG)", filename: `${stem}_map.png`, mime: "image/png", text: () => { const p = exportMap(); return svgToPng(p.svg, 1200, p.height); } },
        ]}
        open={result.ran.genes ? { kind: "protein", name: `${stem}_proteins.faa`, text: () => result!.proteins } : undefined}
      />

      <div class="panel">
        <div class="head">
          <h2>All features</h2>
          <label class="field inline">
            <span>Show</span>
            <select bind:value={kindFilter} onchange={() => (page = 0)}>
              <option value="all">Everything ({fmt(all.length)})</option>
              {#if counts.fwd + counts.rev}<option value="cds">Genes ({fmt(counts.fwd + counts.rev)})</option>{/if}
              {#if counts.rna}<option value="rna">tRNA and tmRNA ({fmt(counts.rna)})</option>{/if}
              {#if counts.crispr}<option value="crispr">CRISPR arrays ({fmt(counts.crispr)})</option>{/if}
              {#if counts.amr}<option value="amr">Resistance genes ({fmt(counts.amr)})</option>{/if}
            </select>
          </label>
        </div>
        {#if !listed.length}
          <p class="empty small">Nothing found.</p>
        {:else}
          <div class="scroll-x">
            <table class="data">
              <thead>
                <tr>{#if mixed}<th>Type</th>{/if}<th>Name</th>{#if result.names.length > 1}<th>Sequence</th>{/if}<th class="num">Start</th><th class="num">End</th><th>Strand</th><th class="num">Length</th><th>Details</th></tr>
              </thead>
              <tbody>
                {#each listed.slice(page * PAGE, page * PAGE + PAGE) as f (f.kind === "cds" ? geneKey(f) : `${f.kind}|${f.seqid}|${f.start}`)}
                  <tr class="click" class:sel={f === selected} onclick={() => map?.show(f)}>
                    {#if mixed}<td>{f.kind === "cds" ? "Gene" : KIND_INFO[f.kind].name}</td>{/if}
                    <td class="nm"><button type="button" class="link" onclick={(e) => { e.stopPropagation(); map?.show(f); }}>{f.label}</button></td>
                    {#if result.names.length > 1}<td>{f.seqid}</td>{/if}
                    <td class="num">{fmt(f.start)}</td>
                    <td class="num">{fmt(f.end)}</td>
                    <td>{f.strand === "." ? "" : f.strand}</td>
                    <td class="num">{fmt(f.end - f.start + 1)}</td>
                    <td>{detail(f)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if pages > 1}
            <div class="pager">
              <button type="button" class="btn small" disabled={page === 0} onclick={() => (page -= 1)}>Previous</button>
              <span>Page {page + 1} of {pages}</span>
              <button type="button" class="btn small" disabled={page >= pages - 1} onclick={() => (page += 1)}>Next</button>
            </div>
          {/if}
        {/if}
      </div>
      <p class="note muted">
        {#if result.ran.genes}Prodigal: Hyatt et al., BMC Bioinformatics 2010.{/if}
        {#if result.ran.trna}ARAGORN: Laslett and Canbäck, Nucleic Acids Res. 2004.{/if}
        {#if result.ran.crispr}PILER-CR: Edgar, BMC Bioinformatics 2007.{/if}
        {#if result.ran.amr}AMRFinderPlus: Feldgarden et al., Sci. Rep. 2021.{/if}
        Predictions, not lab results.
      </p>
    {/if}
  {/snippet}
</SeqTool>

<style>
  .ex {
    align-self: flex-start;
  }
  .ask {
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ask p {
    margin: 0;
    font-size: 14px;
  }
  .limits ul {
    margin: 4px 0 0;
    padding-left: 20px;
  }
  .also {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .also legend {
    font-size: 13px;
    font-weight: 600;
    margin-bottom: 4px;
    padding: 0;
  }
  .phase {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--ink2);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 15px;
  }
  .lead {
    margin: 0 0 8px;
    font-size: 14px;
  }
  .mono {
    font-family: var(--mono, ui-monospace, Consolas, monospace);
    font-size: 12.5px;
    word-break: break-all;
    margin: 0 0 8px;
  }
  .prot {
    max-height: 7.5em;
    overflow: auto;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .key {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 12.5px;
    color: var(--ink2);
  }
  .key i {
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 2px;
    margin-right: 6px;
    vertical-align: -1px;
  }
  .orf {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .orf .note {
    margin: 0;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .field.inline {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--std);
    cursor: pointer;
    font: inherit;
    text-align: left;
    min-height: 0;
  }
  .nm {
    white-space: nowrap;
  }
  .empty.small {
    font-size: 14px;
    padding: 8px 0;
  }
</style>
