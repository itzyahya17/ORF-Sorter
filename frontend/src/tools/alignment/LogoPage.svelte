<script lang="ts">
  import { onDestroy } from "svelte";
  import type { Handoff } from "../../lib/handoff";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import SequenceInput, { type InputSummary } from "../sequences/SequenceInput.svelte";
  import { parseSequences } from "../sequences/dna";
  import { baseName, csv, fmt } from "../sequences/util";
  import { buildLogo, logoSvg, positionNumber, type Logo } from "./logo";
  import { createAlignRunner } from "./runner";
  import { svgToPng } from "./treedraw";

  const runner = createAlignRunner();
  onDestroy(() => runner.destroy());

  // Example: 12 made-up regions of 21 bases before a start codon, plus the start codon, with a GGAGG ribosome binding site.
  const EXAMPLE = `>example_1
GTGGTGAGCACGGAAGGAGCAATG
>example_2
AACGCCTTGCAAGGAGTGGGTATG
>example_3
CGGCAGAAGGAGGTAAGCAAGGTG
>example_4
TAGCTTCGAGGAGGTCGACAAATG
>example_5
ACTCGCAGGAGCATCAGCAAGATG
>example_6
GCGTCCAAGGAGGTCCGTAGTGTG
>example_7
CTCGGCAACGAGGTCACCCCGATG
>example_8
GGCCCGCGAAAGGAGGCACTCATG
>example_9
CGCAATCACAGGAGGAGAGCATTG
>example_10
ATCTCCGAAGGAGCGCCTGCTGTG
>example_11
GCATCGGAGGTGGCCCTCAGCATG
>example_12
CCTGACGGAAGGAGAACGCCGATG
`;

  let text = $state("");
  let name = $state("");
  let summary = $state<InputSummary | null>(null);
  let mode = $state<"bits" | "share">("bits");
  let first = $state(1);

  const parsed = $derived.by<{ logo: Logo | null; err: string }>(() => {
    if (!text.trim()) return { logo: null, err: "" };
    try {
      const seqs = parseSequences(text).records.map((r) => r.seq);
      if (seqs.length < 2) return { logo: null, err: "Add at least two sequences." };
      return { logo: buildLogo(seqs), err: "" };
    } catch (e) {
      return { logo: null, err: e instanceof Error ? e.message : String(e) };
    }
  });
  const logo = $derived(parsed.logo);
  const pic = $derived(logo ? logoSvg(logo, { first, mode }) : null);
  const stem = $derived(baseName(name, summary));

  function onHandoff(h: Handoff) {
    // Regions before a start codon (from the ORF Sorter tools) are numbered up to the start codon.
    const m = h.name.match(/_upstream(\d+)/);
    if (m) first = -Number(m[1]);
  }

  function example() {
    text = EXAMPLE;
    name = "Example";
    first = -21;
  }

  function countsCsv(): string {
    const letters = [...new Set(logo!.columns.flatMap((c) => c.letters.map((l) => l.c)))].sort();
    return csv([
      ["position", "sequences", "bits", ...letters],
      ...logo!.columns.map((c, i) => [positionNumber(first, i), c.n, c.bits.toFixed(3), ...letters.map((l) => Math.round((c.letters.find((x) => x.c === l)?.p ?? 0) * c.n))]),
    ]);
  }
  const printed = () => logoSvg(logo!, { first, mode, print: true, title: `Sequence logo of ${fmt(logo!.sequences)} sequences` });
</script>

<SeqTool toolId="sequence-logo">
  {#snippet controls()}
    <SequenceInput {runner} accept={["alignment", "dna", "protein"]} bind:text bind:name bind:summary label="Aligned sequences" {onHandoff} />
    <button type="button" class="btn small start" onclick={example}>Example (made up): before 12 start codons</button>
    <div class="opts">
      <div class="field">
        <span>Stack height</span>
        <div class="seg" role="group" aria-label="Stack height">
          <button type="button" aria-pressed={mode === "bits"} onclick={() => (mode = "bits")}>Bits</button>
          <button type="button" aria-pressed={mode === "share"} onclick={() => (mode = "share")}>Share</button>
        </div>
      </div>
      <label class="field">
        <span>First position number</span>
        <input type="number" bind:value={first} step="1" />
      </label>
    </div>
    <p class="note">The sequences must all be the same length, for example an alignment from Multiple align, or the 20 bases before each start codon from ORF Sorter. Bits show how well kept a position is: up to 2 for DNA and about 4.3 for proteins.</p>
  {/snippet}

  {#snippet results()}
    {#if parsed.err}
      <p class="error" role="alert">{parsed.err}</p>
    {:else if !logo}
      <p class="empty">Paste aligned sequences on the left, or try the example. Tall stacks are positions that stay the same; a big letter on top is the one most sequences share.</p>
    {:else}
      <div class="tiles">
        <div class="tile"><span class="k">Sequences</span><span class="v">{fmt(logo.sequences)}</span></div>
        <div class="tile"><span class="k">Positions</span><span class="v">{fmt(logo.columns.length)}</span></div>
        <div class="tile"><span class="k">Most kept position</span><span class="v">{positionNumber(first, logo.columns.reduce((b, c, i, a) => (c.bits > a[b].bits ? i : b), 0))}</span></div>
      </div>
      <div class="panel logo" class:fit={logo.columns.length <= 60}>{@html pic?.svg}</div>
      <ResultActions
        toolId="sequence-logo"
        outputs={[
          { label: "Logo (SVG)", filename: `${stem}_logo.svg`, mime: "image/svg+xml", text: () => printed().svg },
          { label: "Logo (PNG)", filename: `${stem}_logo.png`, mime: "image/png", text: () => { const p = printed(); return svgToPng(p.svg, p.width, p.height); } },
          { label: "Letter counts (CSV)", filename: `${stem}_logo_counts.csv`, mime: "text/csv", text: countsCsv },
        ]}
      />
    {/if}
  {/snippet}
</SeqTool>

<style>
  .logo {
    overflow-x: auto;
    color: var(--ink);
  }
  .logo :global(svg) {
    display: block;
    max-width: none;
  }
  /* Short logos shrink to the box; long ones scroll sideways so the letters stay readable. */
  .logo.fit :global(svg) {
    max-width: 100%;
    height: auto;
  }
  .error {
    color: var(--danger);
    margin: 0;
  }
</style>
