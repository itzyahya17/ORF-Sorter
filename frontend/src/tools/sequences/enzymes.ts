import { reverseComplement, type Progress } from "./dna.ts";

/**
 * Common commercial restriction enzymes. `cut` is where the top strand is cut and `cut2` where the
 * bottom strand is cut, both counted in bases from the first base of the site on the top strand.
 * Example: EcoRI G^AATTC has cut 1 and cut2 5. Values follow REBASE.
 */
export type Enzyme = { name: string; site: string; cut: number; cut2: number };

export const ENZYMES: Enzyme[] = [
  { name: "AatII", site: "GACGTC", cut: 5, cut2: 1 },
  { name: "AflII", site: "CTTAAG", cut: 1, cut2: 5 },
  { name: "AgeI", site: "ACCGGT", cut: 1, cut2: 5 },
  { name: "AluI", site: "AGCT", cut: 2, cut2: 2 },
  { name: "ApaI", site: "GGGCCC", cut: 5, cut2: 1 },
  { name: "AscI", site: "GGCGCGCC", cut: 2, cut2: 6 },
  { name: "AvaI", site: "CYCGRG", cut: 1, cut2: 5 },
  { name: "AvrII", site: "CCTAGG", cut: 1, cut2: 5 },
  { name: "BamHI", site: "GGATCC", cut: 1, cut2: 5 },
  { name: "BbsI", site: "GAAGAC", cut: 8, cut2: 12 },
  { name: "BglII", site: "AGATCT", cut: 1, cut2: 5 },
  { name: "BsaI", site: "GGTCTC", cut: 7, cut2: 11 },
  { name: "BsmBI", site: "CGTCTC", cut: 7, cut2: 11 },
  { name: "BspHI", site: "TCATGA", cut: 1, cut2: 5 },
  { name: "BsrGI", site: "TGTACA", cut: 1, cut2: 5 },
  { name: "ClaI", site: "ATCGAT", cut: 2, cut2: 4 },
  { name: "DraI", site: "TTTAAA", cut: 3, cut2: 3 },
  { name: "EagI", site: "CGGCCG", cut: 1, cut2: 5 },
  { name: "EcoRI", site: "GAATTC", cut: 1, cut2: 5 },
  { name: "EcoRV", site: "GATATC", cut: 3, cut2: 3 },
  { name: "FseI", site: "GGCCGGCC", cut: 6, cut2: 2 },
  { name: "HaeIII", site: "GGCC", cut: 2, cut2: 2 },
  { name: "HhaI", site: "GCGC", cut: 3, cut2: 1 },
  { name: "HincII", site: "GTYRAC", cut: 3, cut2: 3 },
  { name: "HindIII", site: "AAGCTT", cut: 1, cut2: 5 },
  { name: "HpaI", site: "GTTAAC", cut: 3, cut2: 3 },
  { name: "KpnI", site: "GGTACC", cut: 5, cut2: 1 },
  { name: "MfeI", site: "CAATTG", cut: 1, cut2: 5 },
  { name: "MluI", site: "ACGCGT", cut: 1, cut2: 5 },
  { name: "MscI", site: "TGGCCA", cut: 3, cut2: 3 },
  { name: "MspI", site: "CCGG", cut: 1, cut2: 3 },
  { name: "NarI", site: "GGCGCC", cut: 2, cut2: 4 },
  { name: "NcoI", site: "CCATGG", cut: 1, cut2: 5 },
  { name: "NdeI", site: "CATATG", cut: 2, cut2: 4 },
  { name: "NheI", site: "GCTAGC", cut: 1, cut2: 5 },
  { name: "NotI", site: "GCGGCCGC", cut: 2, cut2: 6 },
  { name: "NruI", site: "TCGCGA", cut: 3, cut2: 3 },
  { name: "NsiI", site: "ATGCAT", cut: 5, cut2: 1 },
  { name: "PacI", site: "TTAATTAA", cut: 5, cut2: 3 },
  { name: "PmeI", site: "GTTTAAAC", cut: 4, cut2: 4 },
  { name: "PstI", site: "CTGCAG", cut: 5, cut2: 1 },
  { name: "PvuI", site: "CGATCG", cut: 4, cut2: 2 },
  { name: "PvuII", site: "CAGCTG", cut: 3, cut2: 3 },
  { name: "RsaI", site: "GTAC", cut: 2, cut2: 2 },
  { name: "SacI", site: "GAGCTC", cut: 5, cut2: 1 },
  { name: "SacII", site: "CCGCGG", cut: 4, cut2: 2 },
  { name: "SalI", site: "GTCGAC", cut: 1, cut2: 5 },
  { name: "SapI", site: "GCTCTTC", cut: 8, cut2: 11 },
  { name: "Sau3AI", site: "GATC", cut: 0, cut2: 4 },
  { name: "SbfI", site: "CCTGCAGG", cut: 6, cut2: 2 },
  { name: "ScaI", site: "AGTACT", cut: 3, cut2: 3 },
  { name: "SmaI", site: "CCCGGG", cut: 3, cut2: 3 },
  { name: "SpeI", site: "ACTAGT", cut: 1, cut2: 5 },
  { name: "SphI", site: "GCATGC", cut: 5, cut2: 1 },
  { name: "StyI", site: "CCWWGG", cut: 1, cut2: 5 },
  { name: "SwaI", site: "ATTTAAAT", cut: 4, cut2: 4 },
  { name: "TaqI", site: "TCGA", cut: 1, cut2: 3 },
  { name: "XbaI", site: "TCTAGA", cut: 1, cut2: 5 },
  { name: "XhoI", site: "CTCGAG", cut: 1, cut2: 5 },
  { name: "XmaI", site: "CCCGGG", cut: 1, cut2: 5 },
  { name: "XmnI", site: "GAANNNNTTC", cut: 5, cut2: 5 },
];

const CLASS: Record<string, string> = {
  A: "A", C: "C", G: "G", T: "T", R: "[AG]", Y: "[CT]", S: "[CG]", W: "[AT]", K: "[GT]", M: "[AC]",
  B: "[CGT]", D: "[AGT]", H: "[ACT]", V: "[ACG]", N: "[ACGT]",
};

function sitePattern(site: string): string {
  return [...site].map((c) => CLASS[c] || c).join("");
}

export function overhang(e: Enzyme): string {
  const d = e.cut2 - e.cut;
  if (d === 0) return "Blunt";
  return d > 0 ? `5' overhang, ${d} nt` : `3' overhang, ${-d} nt`;
}

export type EnzymeHits = {
  enzyme: Enzyme;
  /** Top strand cut positions: the cut falls after this many bases (1-based "cuts after base N"). */
  cuts: number[];
  /** Fragment lengths in bp, largest first. */
  fragments: number[];
};

/**
 * Find every cut of each enzyme on both strands. A circular sequence also finds sites that span
 * the end. Like Biopython's Restriction search, cuts that would fall outside a linear sequence
 * are left out.
 */
export function findCuts(seq: string, enzymes: Enzyme[], circular = false, progress?: Progress): EnzymeHits[] {
  const L = seq.length;
  const out: EnzymeHits[] = [];
  enzymes.forEach((e, idx) => {
    const len = e.site.length;
    const text = circular ? seq + seq.slice(0, len - 1) : seq;
    const cuts = new Set<number>();
    const rc = reverseComplement(e.site);
    const forms: { pattern: string; cut: number }[] = [{ pattern: sitePattern(e.site), cut: e.cut }];
    // The site on the bottom strand: its top strand cut is mirrored.
    if (rc !== e.site) forms.push({ pattern: sitePattern(rc), cut: len - e.cut2 });
    for (const f of forms) {
      const re = new RegExp(`(?=${f.pattern})`, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const p = m.index;
        if (p >= L) break;
        let c = p + f.cut;
        if (circular) c = ((c % L) + L) % L || L;
        else if (c <= 0 || c >= L) {
          re.lastIndex = p + 1;
          continue;
        }
        cuts.add(c);
        re.lastIndex = p + 1;
      }
    }
    const sorted = [...cuts].sort((a, b) => a - b);
    out.push({ enzyme: e, cuts: sorted, fragments: fragmentsOf(sorted, L, circular) });
    progress?.((idx + 1) / enzymes.length);
  });
  return out;
}

export function fragmentsOf(cuts: number[], length: number, circular: boolean): number[] {
  if (!cuts.length) return [length];
  const out: number[] = [];
  if (circular) {
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i];
      const b = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + length;
      out.push(b - a);
    }
  } else {
    let prev = 0;
    for (const c of cuts) {
      out.push(c - prev);
      prev = c;
    }
    out.push(length - prev);
  }
  return out.sort((a, b) => b - a);
}
