<script lang="ts">
  import { onDestroy } from "svelte";
  import { Job } from "../sequences/job.svelte";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { baseName } from "../sequences/util";
  import { MSA_MAX_LEN, MSA_MAX_SEQS, toClustal, toPhylip, type AlignRecord } from "./align";
  import AlignmentView, { type Colouring } from "./AlignmentView.svelte";
  import { GLOBINS } from "./examples";
  import { ebiResult, ebiResultTypes, ebiSubmit, ebiWait, type EbiTool } from "./jobs";
  import { clock, RemoteJob } from "./remote.svelte";
  import { createAlignRunner } from "./runner";

  type Method = "clustalo" | "muscle" | "tcoffee" | "local";
  type Out = { records: AlignRecord[]; tree: string; conservation: number[]; identity: number[][] | null; fasta: string };

  const METHODS: { id: Method; label: string; note: string; max: number }[] = [
    { id: "clustalo", label: "Clustal Omega", note: "Runs at EBI. Accurate for most sets, up to 4,000 sequences.", max: 4000 },
    { id: "muscle", label: "MUSCLE", note: "Runs at EBI. Good for protein families, up to 500 sequences.", max: 500 },
    { id: "tcoffee", label: "T-Coffee", note: "Runs at EBI. Slower, often the most accurate for small sets, up to 500 sequences.", max: 500 },
    { id: "local", label: "In this browser", note: `Works offline. A quick progressive aligner, a little less accurate than Clustal Omega on distant sequences. Up to ${MSA_MAX_SEQS} sequences of ${MSA_MAX_LEN.toLocaleString("en-US")} letters.`, max: MSA_MAX_SEQS },
  ];

  const runner = createAlignRunner();
  const job = new Job<Out>(runner, "main");
  const remote = new RemoteJob();
  onDestroy(() => {
    runner.destroy();
    remote.cancel();
  });

  let text = $state("");
  let name = $state("");
  let summary = $state<(InputSummary & { aligned?: boolean }) | null>(null);
  let method = $state<Method>(typeof navigator !== "undefined" && navigator.onLine === false ? "local" : "clustalo");
  let colouring = $state<Colouring>("residue");
  let source = $state("");

  const kind = $derived<"dna" | "protein">(summary?.kind === "protein" ? "protein" : "dna");
  const count = $derived(summary?.records.length || 0);
  const already = $derived(!!summary?.aligned);
  const current = $derived(METHODS.find((m) => m.id === method)!);
  const tooMany = $derived(count > current.max);
  const res = $derived(job.result);
  const busy = $derived(job.busy || remote.busy);

  // A pasted alignment is shown straight away.
  $effect(() => {
    if (already && text) {
      source = "Your alignment, shown as it is.";
      job.schedule("view", { text }, 200);
    }
  });
  $effect(() => {
    if (!text.trim()) {
      job.clear();
      remote.cancel();
      source = "";
    }
  });

  async function align() {
    if (method === "local") {
      remote.cancel();
      source = `Aligned in this browser (progressive, ${kind === "protein" ? "BLOSUM62" : "NUC.4.4"}).`;
      await job.run("msa", { text, options: { kind, refine: true } });
      return;
    }
    job.clear();
    const tool: EbiTool = method;
    const plain = await runner.run<string>("plain", "plain", { text });
    const out = await remote.run(async (signal) => {
      const params: Record<string, string> =
        tool === "clustalo"
          ? { sequence: plain, stype: kind, outfmt: "fa", order: "input", guidetreeout: "true" }
          : tool === "tcoffee"
            ? { sequence: plain, stype: kind, format: "fasta_aln", order: "input" }
            : { sequence: plain, format: "fasta", tree: "tree1" };
      const id = await ebiSubmit(tool, params, signal);
      remote.jobId = id;
      remote.phase = "waiting";
      await ebiWait(tool, id, signal, (u) => {
        remote.status = u.status;
        remote.nextCheckAt = Date.now() + u.nextCheck;
      });
      remote.phase = "fetching";
      const types = await ebiResultTypes(tool, id, signal);
      const alnType = types.find((t) => t === "aln-fasta") || types.find((t) => t.startsWith("aln-")) || "aln-fasta";
      const treeType = types.find((t) => t === "tree") || types.find((t) => t === "phylotree");
      const aln = await ebiResult(tool, id, alnType, signal);
      const tree = treeType ? await ebiResult(tool, id, treeType, signal).catch(() => "") : "";
      return { aln, tree, id };
    });
    if (!out) return;
    source = `Aligned with ${current.label} at EBI (job ${out.id}).`;
    // EBI's MUSCLE puts the sequences in its own order; put them back in the input order.
    await job.run("view", { text: out.aln, tree: out.tree.trim(), order: summary?.records.map((r) => r.id) });
  }

  const stem = $derived(baseName(name, summary));
  const identityShown = $derived(res?.identity && res.records.length <= 40 ? res.identity : null);

  function heat(v: number): string {
    return `color-mix(in srgb, var(--std) ${Math.round(Math.max(0, v - 20) * 1.1)}%, var(--panel))`;
  }
</script>

<SeqTool toolId="multiple-align" busy={busy} progress={job.busy ? job.progress : 0.5} error={job.error || remote.error} onCancel={() => (job.busy ? job.cancel() : remote.cancel())}>
  {#snippet controls()}
    <SequenceInput {runner} accept={["dna", "protein", "alignment"]} bind:text bind:name bind:summary example={{ name: "Example", text: GLOBINS }} label="Sequences" />
    {#if already}
      <p class="note">These sequences are already aligned. Align again to replace the gaps.</p>
    {/if}
    <div class="field">
      <span>Aligner</span>
      <div class="seg" role="group" aria-label="Aligner">
        {#each METHODS as m}
          <button type="button" aria-pressed={method === m.id} onclick={() => (method = m.id)}>{m.label}</button>
        {/each}
      </div>
      <span class="note">{current.note}</span>
    </div>
    {#if tooMany}
      <p class="note warn">{current.label} here takes up to {current.max.toLocaleString("en-US")} sequences. You have {count.toLocaleString("en-US")}.</p>
    {/if}
    <button type="button" class="btn primary start" disabled={count < 2 || tooMany || busy} onclick={align}>
      {already ? "Align again" : "Align"}
    </button>
    {#if method !== "local"}
      <p class="note">Your sequences are sent to EBI (EMBL's European Bioinformatics Institute) to be aligned.</p>
    {/if}
  {/snippet}

  {#snippet results()}
    {#if remote.busy}
      <div class="panel status" role="status">
        <h2>{remote.phase === "submitting" ? "Sending to EBI…" : remote.phase === "fetching" ? "Getting the alignment…" : `Aligning at EBI: ${remote.status === "QUEUED" ? "waiting in the queue" : "running"}`}</h2>
        <p class="note">
          {#if remote.jobId}Job {remote.jobId}.{" "}{/if}Time so far {clock(remote.elapsed)}.
          {#if remote.phase === "waiting" && remote.nextIn}Next check in {remote.nextIn} s.{/if}
        </p>
        <button type="button" class="btn small start" onclick={() => remote.cancel()}>Cancel</button>
      </div>
    {/if}
    {#if !text.trim()}
      <p class="empty">Add two or more sequences, or try the example: Twelve globins.</p>
    {:else if !res && !busy && !remote.error && !job.error}
      <p class="empty">{count < 2 ? "Add at least two sequences." : "Choose an aligner and press Align."}</p>
    {:else if res}
      <div class="tiles">
        <div class="tile"><span class="k">Sequences</span><span class="v">{res.records.length}</span></div>
        <div class="tile"><span class="k">Columns</span><span class="v">{res.records[0].seq.length.toLocaleString("en-US")}</span></div>
        <div class="tile"><span class="k">Fully conserved</span><span class="v">{res.conservation.filter((x) => x === 1).length}</span></div>
      </div>
      {#if source}<p class="note">{source}</p>{/if}
      <div class="field">
        <span>Colours</span>
        <div class="seg" role="group" aria-label="Colours">
          <button type="button" aria-pressed={colouring === "residue"} onclick={() => (colouring = "residue")}>By letter</button>
          <button type="button" aria-pressed={colouring === "conserved"} onclick={() => (colouring = "conserved")}>Conserved only</button>
          <button type="button" aria-pressed={colouring === "none"} onclick={() => (colouring = "none")}>None</button>
        </div>
      </div>
      <AlignmentView records={res.records} {kind} conservation={res.conservation} {colouring} />
      <p class="note muted">Under each block: * same letter in all, : strong group, . weak group (Clustal marks), then a bar for how conserved each column is.</p>
      <ResultActions
        toolId="multiple-align"
        outputs={[
          { label: "Aligned FASTA", filename: `${stem}_aligned.fasta`, text: () => res.fasta },
          { label: "Clustal", filename: `${stem}_aligned.aln`, text: () => toClustal(res.records, kind) },
          { label: "PHYLIP", filename: `${stem}_aligned.phy`, text: () => toPhylip(res.records) },
          ...(res.tree ? [{ label: "Guide tree (Newick)", filename: `${stem}_guide_tree.nwk`, text: () => res.tree }] : []),
        ]}
        open={{ kind: "alignment", label: "the alignment", name: `${stem}_aligned.fasta`, text: () => res.fasta }}
      />
      {#if identityShown}
        <details class="panel">
          <summary>Percent identity between each pair</summary>
          <div class="scroll-x">
            <table class="data ident">
              <thead><tr><th></th>{#each res.records as r}<th title={r.id}>{r.id.slice(0, 8)}</th>{/each}</tr></thead>
              <tbody>
                {#each identityShown as row, i}
                  <tr>
                    <th title={res.records[i].id}>{res.records[i].id}</th>
                    {#each row as v}<td class="num" style:background={heat(v)}>{v.toFixed(0)}</td>{/each}
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </details>
      {/if}
    {/if}
  {/snippet}
</SeqTool>

<style>
  .status h2 {
    margin-bottom: 4px;
  }
  .status {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  details summary {
    cursor: pointer;
    font-weight: 650;
  }
  .ident th,
  .ident td {
    padding: 4px 6px;
    font-size: 12px;
  }
  .ident tbody th {
    position: static;
    white-space: nowrap;
  }
</style>
