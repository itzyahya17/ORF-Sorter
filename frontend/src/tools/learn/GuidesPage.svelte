<script lang="ts">
  import { navigate } from "../../lib/router";
  import SeqTool from "../sequences/SeqTool.svelte";

  const GUIDES = [
    { id: "dotplot", name: "Reading a dot plot" },
    { id: "alignment", name: "Reading an alignment" },
    { id: "blast", name: "Reading BLAST results" },
    { id: "genes", name: "Reading gene predictions" },
  ] as const;
  type Id = (typeof GUIDES)[number]["id"];

  let pick = $state<Id>((new URLSearchParams(location.search).get("guide") as Id) || "dotplot");
  const go = (tool: string) => navigate(`/tools/${tool}`);
</script>

<SeqTool toolId="guides">
  {#snippet controls()}
    <div class="list" role="tablist" aria-label="Guides">
      {#each GUIDES as g}
        <button type="button" role="tab" class="btn" class:on={pick === g.id} aria-selected={pick === g.id} onclick={() => (pick = g.id)}>{g.name}</button>
      {/each}
    </div>
    <p class="note">Short guides to the results you see in BioLoom and on the big databases. Each one links to the tool to try it.</p>
  {/snippet}

  {#snippet results()}
    <div class="panel guide" role="tabpanel">
      {#if pick === "dotplot"}
        <h2>Reading a dot plot</h2>
        <p>One sequence runs across the top, the other down the side. A dot means the two sequences match at those two places.</p>
        <svg viewBox="0 0 520 150" role="img" aria-label="Four small dot plots: a match, an insertion, an inversion and a repeat">
          {#each [["Same sequence", "M14 14 L106 106"], ["Insertion in one", "M14 14 L56 56 M56 76 L92 112"], ["Inverted piece", "M14 14 L46 46 M46 86 L86 46 M86 86 L106 106"], ["Repeat", "M14 14 L106 106 M14 64 L56 106 M64 14 L106 56"]] as [label, d], k}
            <g transform={`translate(${k * 130},0)`}>
              <rect x="8" y="8" width="104" height="104" fill="none" stroke="currentColor" stroke-opacity="0.4" />
              <path {d} stroke={k === 2 ? "#C9820A" : "#0E7C74"} stroke-width="4" stroke-linecap="round" fill="none" />
              {#if k === 2}<path d="M14 14 L46 46 M86 86 L106 106" stroke="#0E7C74" stroke-width="4" stroke-linecap="round" fill="none" />{/if}
              <text x="60" y="136" text-anchor="middle" font-size="12.5" fill="currentColor">{label}</text>
            </g>
          {/each}
        </svg>
        <ul>
          <li><strong>A main diagonal line</strong>: the two sequences are similar along that stretch, in the same order.</li>
          <li><strong>A gap or a step sideways</strong>: one sequence has extra letters (an insertion), or is missing some.</li>
          <li><strong>A line going the other way</strong>: a piece is turned round. For DNA it is on the other strand.</li>
          <li><strong>Extra lines parallel to the main one</strong>: repeats. A square of dots is a low complexity stretch such as AAAAAA.</li>
          <li><strong>Many scattered dots</strong>: noise. Make the window larger or the threshold higher.</li>
        </ul>
        <button type="button" class="btn small" onclick={() => go("dot-plot")}>Open Dot plot</button>
      {:else if pick === "alignment"}
        <h2>Reading an alignment</h2>
        <pre class="mono">Protein 1  MKVLATWGHE
           ||:|:. |||
Protein 2  MKILSN-GHE</pre>
        <ul>
          <li><strong>|</strong> the same letter, <strong>:</strong> a similar letter (positive score), <strong>.</strong> a different letter, <strong>-</strong> a gap.</li>
          <li><strong>Identity</strong>: the share of columns with the same letter. Proteins over about 30% identical over a long stretch are almost always related.</li>
          <li><strong>Similarity</strong>: identical plus similar letters. Always at least the identity.</li>
          <li><strong>Gaps</strong>: insertions or deletions. Many short gaps often mean the alignment is forced.</li>
          <li><strong>Score</strong>: the sum of the pair scores minus the gap penalties. Only compare scores made with the same matrix and gap settings.</li>
          <li><strong>Multiple alignments (Clustal)</strong>: under each column, <strong>*</strong> means all the same, <strong>:</strong> strongly similar, <strong>.</strong> weakly similar.</li>
        </ul>
        <div class="row">
          <button type="button" class="btn small" onclick={() => go("pairwise-align")}>Open Pairwise align</button>
          <button type="button" class="btn small" onclick={() => go("align-algorithms")}>See the algorithm step by step</button>
          <button type="button" class="btn small" onclick={() => go("scoring-matrix")}>Scoring matrices</button>
        </div>
      {:else if pick === "blast"}
        <h2>Reading BLAST results</h2>
        <ul>
          <li><strong>E-value</strong>: how many hits this good you would expect by chance in a database this size. Smaller is better. Below 1e-10 is a solid match; around 0.01 to 1 is weak.</li>
          <li><strong>Bit score</strong>: the score scaled so it does not depend on the matrix. Higher is better, and it can be compared between searches.</li>
          <li><strong>Identity</strong>: the share of identical letters in the aligned part only.</li>
          <li><strong>Query cover</strong>: how much of your sequence the hit covers. A high identity over 10% of the query is a small shared piece, not the same protein.</li>
          <li><strong>Many hits with the same name</strong>: a well known family. The top hit is not always the true source; look at the first few.</li>
        </ul>
        <button type="button" class="btn small" onclick={() => go("blast")}>Open BLAST</button>
      {:else}
        <h2>Reading gene predictions</h2>
        <p>Gene finders such as Prodigal, GeneMark, GENSCAN and AUGUSTUS write one line per gene, often in GFF format:</p>
        <pre class="mono">seq1  Prodigal_v2.6.3  CDS  337  2799  312.5  +  0  ID=1_2;partial=00;start_type=ATG;rbs_motif=AGGAG;score=312.5</pre>
        <ul>
          <li><strong>337 and 2799</strong>: where the gene starts and ends, counted from 1. Both ends are included.</li>
          <li><strong>+ or −</strong>: the strand. A gene on − is read from its end position backwards, on the other strand.</li>
          <li><strong>partial</strong>: 00 is a complete gene. 10 or 01 means a sequence end cuts the gene, so its start or stop is missing.</li>
          <li><strong>start_type</strong>: the start codon. In bacteria ATG is most common, then GTG and TTG.</li>
          <li><strong>rbs_motif</strong>: the ribosome binding site (Shine-Dalgarno) found just before the start. Its presence makes the start more likely right.</li>
          <li><strong>score</strong>: how sure the program is. Short genes with low scores are the most often wrong.</li>
          <li><strong>Eukaryote gene finders</strong> (GENSCAN, AUGUSTUS) also list exons and introns. One gene can have many exons; the protein is made from the exons joined together.</li>
        </ul>
        <div class="row">
          <button type="button" class="btn small" onclick={() => go("gene-predict")}>Open Gene prediction</button>
          <button type="button" class="btn small" onclick={() => go("find-orfs")}>Open Find ORFs</button>
        </div>
      {/if}
    </div>
  {/snippet}
</SeqTool>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .list .btn {
    justify-content: flex-start;
    text-align: left;
  }
  .guide h2 {
    margin: 0 0 8px;
    font-size: 17px;
  }
  .guide p,
  .guide li {
    font-size: 14.5px;
    line-height: 1.55;
  }
  .guide ul {
    padding-left: 20px;
    margin: 8px 0 12px;
  }
  .guide svg {
    width: 100%;
    max-width: 560px;
    height: auto;
    color: var(--ink);
    display: block;
    margin: 8px 0;
  }
  .guide pre {
    overflow-x: auto;
    font-size: 13px;
    padding: 8px;
    background: var(--bg, transparent);
    border: 1px solid var(--rule);
    border-radius: 6px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
