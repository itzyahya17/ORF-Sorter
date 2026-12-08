<script lang="ts">
  import { MATRICES } from "../alignment/matrices";
  import ResultActions from "../sequences/ResultActions.svelte";
  import SeqTool from "../sequences/SeqTool.svelte";
  import { csv } from "../sequences/util";

  const NAMES = ["BLOSUM62", "BLOSUM45", "BLOSUM80", "PAM30", "PAM70", "PAM250"];
  const GROUPED = "CSTPAGNDEQHRKMILVFYW";
  const ALPHA = "ARNDCQEGHILKMFPSTWYV";
  const GROUPS: { letters: string; name: string }[] = [
    { letters: "C", name: "Cysteine" },
    { letters: "STPAG", name: "Small" },
    { letters: "NDEQ", name: "Acid and amide" },
    { letters: "HRK", name: "Basic" },
    { letters: "MILV", name: "Hydrophobic" },
    { letters: "FYW", name: "Aromatic" },
  ];
  const AA: Record<string, string> = {
    A: "alanine", R: "arginine", N: "asparagine", D: "aspartate", C: "cysteine", Q: "glutamine", E: "glutamate", G: "glycine", H: "histidine", I: "isoleucine",
    L: "leucine", K: "lysine", M: "methionine", F: "phenylalanine", P: "proline", S: "serine", T: "threonine", W: "tryptophan", Y: "tyrosine", V: "valine",
  };

  let name = $state("BLOSUM62");
  let grouped = $state(true);
  let pick = $state<[string, string] | null>(["W", "W"]);

  const m = $derived(MATRICES[name]);
  const order = $derived(grouped ? GROUPED : ALPHA);
  const score = (x: string, y: string) => m.scores[m.alphabet.indexOf(x) * m.alphabet.length + m.alphabet.indexOf(y)];
  const range = $derived.by(() => {
    let lo = 0;
    let hi = 0;
    for (const x of ALPHA) for (const y of ALPHA) {
      const s = score(x, y);
      lo = Math.min(lo, s);
      hi = Math.max(hi, s);
    }
    return { lo, hi };
  });
  const groupOf = (c: string) => GROUPS.findIndex((g) => g.letters.includes(c));

  /** Cell colour: teal for positive scores, amber-red for negative, stronger for bigger numbers. */
  function tone(s: number): string {
    if (s === 0) return "transparent";
    const f = s > 0 ? s / range.hi : s / range.lo;
    const pctv = Math.round(12 + 58 * f);
    return s > 0 ? `color-mix(in srgb, #0E7C74 ${pctv}%, transparent)` : `color-mix(in srgb, #D0533F ${pctv}%, transparent)`;
  }

  const diag = $derived(ALPHA.split("").map((c) => ({ c, s: score(c, c) })).sort((p, q) => q.s - p.s));

  const meaning = $derived.by(() => {
    if (!pick) return "";
    const [x, y] = pick;
    const s = score(x, y);
    const cap = (c: string) => AA[c][0].toUpperCase() + AA[c].slice(1);
    const pair = x === y ? `${cap(x)} kept as ${AA[x]}` : `${cap(x)} (${x}) and ${AA[y]} (${y})`;
    if (x === y) return `${pair} scores ${s}. Keeping a residue always scores well; rare residues such as W and C score highest, because a match between them is least likely by chance.`;
    if (s > 0) return `${pair} score ${s}. In related proteins these two replace each other more often than chance would give, so the swap usually keeps the protein working.`;
    if (s < 0) return `${pair} score ${s}. In related proteins this swap is seen less often than chance would give, so it is penalised.`;
    return `${pair} score 0. This swap is seen about as often as chance would give.`;
  });

  function matrixCsv(): string {
    const letters = order.split("");
    return csv([["", ...letters], ...letters.map((x) => [x, ...letters.map((y) => score(x, y))])]);
  }
</script>

<SeqTool toolId="scoring-matrix">
  {#snippet controls()}
    <label class="field">
      <span>Matrix</span>
      <select bind:value={name}>
        {#each NAMES as n}<option value={n}>{n}</option>{/each}
      </select>
    </label>
    <label class="check"><input type="checkbox" bind:checked={grouped} /> Group amino acids by property</label>
    <div class="panel learn">
      <h2>What the numbers mean</h2>
      <p>A scoring matrix gives a score to every pair of amino acids in an alignment. Positive: The pair is seen together in related proteins more often than by chance. Negative: Less often.</p>
      <h2>BLOSUM or PAM</h2>
      <p>BLOSUM matrices come from blocks of aligned related proteins. The number is how similar those blocks were: BLOSUM80 is for close relatives, BLOSUM45 for distant ones.</p>
      <p>PAM matrices come from an evolution model. The number is how much change it allows: PAM30 is for close relatives, PAM250 for distant ones.</p>
      <h2>Which one to pick</h2>
      <ul>
        <li>Not sure: BLOSUM62, the default of protein BLAST.</li>
        <li>Short or very close sequences: PAM30 or BLOSUM80.</li>
        <li>Distant relatives: BLOSUM45 or PAM250.</li>
      </ul>
      <p class="note">
        Values from the standard NCBI files (via Biopython). See also NCBI's
        <a href="https://www.ncbi.nlm.nih.gov/BLAST/matrix_info" target="_blank" rel="noopener">BLAST matrix notes</a>.
      </p>
    </div>
  {/snippet}

  {#snippet results()}
    <div class="panel">
      <p class="pick" aria-live="polite">{meaning || "Tap a cell to see what its score means."}</p>
      <div class="scroll-x">
        <table class="mx" aria-label={`${name} scores`}>
          <thead>
            <tr>
              <th></th>
              {#each order as y}<th scope="col" class:gstart={grouped && order.indexOf(y) > 0 && groupOf(y) !== groupOf(order[order.indexOf(y) - 1])}>{y}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each order as x, i}
              <tr class:gstart={grouped && i > 0 && groupOf(x) !== groupOf(order[i - 1])}>
                <th scope="row" title={AA[x]}>{x}</th>
                {#each order as y, j}
                  {@const s = score(x, y)}
                  <td
                    style:background={tone(s)}
                    class:sel={pick && ((pick[0] === x && pick[1] === y) || (pick[0] === y && pick[1] === x))}
                    class:gcol={grouped && j > 0 && groupOf(y) !== groupOf(order[j - 1])}
                  >
                    <button type="button" aria-label={`${x} and ${y}: ${s}`} onclick={() => (pick = [x, y])}>{s}</button>
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if grouped}
        <p class="note">Groups: {GROUPS.map((g) => `${g.name} ${g.letters}`).join(", ")}. Notice the positive blocks inside each group.</p>
      {/if}
      <p class="note">Highest for keeping a residue: {diag.slice(0, 3).map((d) => `${d.c} ${d.s}`).join(", ")}. Lowest: {diag.slice(-3).map((d) => `${d.c} ${d.s}`).join(", ")}.</p>
    </div>
    <ResultActions toolId="scoring-matrix" outputs={[{ label: `${name} (CSV)`, filename: `${name}.csv`, mime: "text/csv", text: matrixCsv }]} />
  {/snippet}
</SeqTool>

<style>
  .learn h2 {
    font-size: 14.5px;
    margin: 6px 0 4px;
  }
  .learn p,
  .learn ul {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .learn ul {
    padding-left: 18px;
  }
  .pick {
    margin: 0 0 10px;
    min-height: 2.6em;
    font-size: 14px;
  }
  .mx {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    font-size: 12.5px;
  }
  .mx th {
    font-weight: 650;
    color: var(--ink2);
    padding: 2px 4px;
    text-align: center;
  }
  .mx td {
    padding: 0;
    border: 1px solid var(--rule);
  }
  .mx td button {
    all: unset;
    display: block;
    width: 30px;
    height: 26px;
    line-height: 26px;
    text-align: center;
    cursor: pointer;
    color: var(--ink);
  }
  .mx td button:focus-visible {
    outline: 2px solid var(--std, #0e7c74);
    outline-offset: -2px;
  }
  .mx td.sel {
    outline: 2px solid var(--ink);
    outline-offset: -2px;
  }
  .mx tr.gstart td,
  .mx tr.gstart th {
    border-top: 2px solid var(--ink2);
  }
  .mx td.gcol,
  .mx th.gstart {
    border-left: 2px solid var(--ink2);
  }
</style>
