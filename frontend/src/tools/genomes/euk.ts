/**
 * Reads eukaryote gene predictions made elsewhere: GENSCAN text output and AUGUSTUS GFF/GTF output.
 * BioLoom does not run these programs (GENSCAN has no open licence for this, AUGUSTUS needs species
 * models of hundreds of MB), so people paste the result and BioLoom lays it out and explains it.
 * Pure functions, unit tested.
 */

export type EukPart = {
  /** GENSCAN: Init, Intr, Term, Sngl, Prom, PlyA. AUGUSTUS: CDS, exon, intron, start_codon, stop_codon, tss, tts, UTRs. */
  type: string;
  strand: "+" | "-";
  start: number;
  end: number;
  /** GENSCAN P (probability) or AUGUSTUS score column, when given. */
  prob: number | null;
  /** GENSCAN only: frame and phase, coding score. */
  frame?: number;
  score?: number;
};

export type EukGene = {
  id: string;
  seqid: string;
  strand: "+" | "-";
  start: number;
  end: number;
  parts: EukPart[];
  exons: number;
  /** Coding length in bases (sum of the coding exons). */
  coding: number;
  protein: string;
  /** Lowest exon probability, a quick sign of how sure the program was. */
  minProb: number | null;
};

export type EukResult = { program: "GENSCAN" | "AUGUSTUS"; seqid: string; length: number | null; gc: number | null; matrix: string; genes: EukGene[] };

export const GENSCAN_TYPES: Record<string, string> = {
  Init: "First coding exon: from the start codon to the first splice site",
  Intr: "Internal coding exon, between two introns",
  Term: "Last coding exon: from the last splice site to the stop codon",
  Sngl: "Single-exon gene: start codon to stop codon with no introns",
  Prom: "Promoter: where transcription likely begins",
  PlyA: "Poly-A signal (AATAAA): marks the end of the transcript",
};

export const AUGUSTUS_TYPES: Record<string, string> = {
  gene: "The whole gene",
  transcript: "One predicted transcript (mRNA) of the gene",
  CDS: "Coding part of an exon (translated into protein)",
  exon: "Exon, including untranslated parts",
  intron: "Intron, spliced out of the mRNA",
  start_codon: "Start codon (ATG)",
  stop_codon: "Stop codon",
  tss: "Transcription start site",
  tts: "Transcription end site",
  "5'-UTR": "Untranslated region before the start codon",
  "3'-UTR": "Untranslated region after the stop codon",
};

const CODING = new Set(["Init", "Intr", "Term", "Sngl", "CDS"]);

export function detectProgram(text: string): "GENSCAN" | "AUGUSTUS" | null {
  if (/GENSCAN|Gn\.Ex\s+Type/i.test(text)) return "GENSCAN";
  if (/AUGUSTUS|\tCDS\t|# start gene/.test(text)) return "AUGUSTUS";
  return null;
}

export function parseGenscan(text: string): EukResult {
  const t = text.replace(/\r/g, "");
  const head = t.match(/Sequence\s+(\S+)\s*:\s*(\d+)\s*bp\s*:\s*([\d.]+)%\s*C\+G/);
  const matrix = t.match(/Parameter matrix:\s*(\S+)/)?.[1] || "";
  const seqid = head?.[1] || "sequence";
  const byGene = new Map<number, EukPart[]>();
  for (const line of t.split("\n")) {
    // " 1.01 Init +   1033   1151  119  1  2   88   90    93 0.648   6.64"
    const m = line.match(/^\s*(\d+)\.(\d+)\s+(Init|Intr|Term|Sngl|Prom|PlyA)\s+([+-])\s+(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const g = Number(m[1]);
    const a = Number(m[5]);
    const b = Number(m[6]);
    const rest = m[7].trim().split(/\s+/);
    // Exons: Len Fr Ph I/Ac Do/T CodRg P Tscr. Promoter and poly-A lines: Len then Tscr only.
    const coding = CODING.has(m[3]);
    const part: EukPart = {
      type: m[3],
      strand: m[4] as "+" | "-",
      start: Math.min(a, b),
      end: Math.max(a, b),
      prob: coding && rest.length >= 7 ? Number(rest[6]) : null,
      frame: coding ? Number(rest[1]) : undefined,
      score: Number(rest[rest.length - 1]),
    };
    if (!byGene.has(g)) byGene.set(g, []);
    byGene.get(g)!.push(part);
  }
  const proteins = new Map<number, string>();
  for (const block of t.split(/^>/m).slice(1)) {
    const n = block.match(/^\S*?GENSCAN_predicted_peptide_(\d+)/)?.[1];
    if (!n) continue;
    const nl = block.indexOf("\n");
    proteins.set(Number(n), (block.slice(nl + 1).match(/^[A-Z*\s]*/)?.[0] || "").replace(/\s+/g, ""));
  }
  const genes = [...byGene.entries()].map(([g, parts]) => gene(`gene ${g}`, seqid, parts, proteins.get(g) || ""));
  return { program: "GENSCAN", seqid, length: head ? Number(head[2]) : null, gc: head ? Number(head[3]) : null, matrix, genes };
}

export function parseAugustus(text: string): EukResult {
  const t = text.replace(/\r/g, "");
  const parts = new Map<string, { seqid: string; parts: EukPart[] }>();
  const order: string[] = [];
  const proteins = new Map<string, string>();
  let current = "";
  let collecting: string[] | null = null;
  for (const line of t.split("\n")) {
    const start = line.match(/^# start gene (\S+)/);
    if (start) current = start[1];
    if (line.startsWith("# protein sequence = [")) collecting = [line.slice(22)];
    else if (collecting && line.startsWith("# ")) collecting.push(line.slice(2));
    if (collecting && collecting[collecting.length - 1].includes("]")) {
      proteins.set(current, collecting.join("").replace(/[\]\s]/g, ""));
      collecting = null;
    }
    if (line.startsWith("#") || !line.trim()) continue;
    const c = line.split("\t");
    if (c.length < 9) continue;
    const type = c[2];
    if (type === "gene" || type === "transcript" || type === "mRNA") continue;
    const attr = c[8];
    const id = attr.match(/gene_id "([^"]+)"/)?.[1] || attr.match(/Parent=([^;.]+)/)?.[1]?.replace(/\.t\d+$/, "") || attr.match(/^(g\d+)/)?.[1] || current;
    if (!parts.has(id)) {
      parts.set(id, { seqid: c[0], parts: [] });
      order.push(id);
    }
    const score = c[5] === "." ? null : Number(c[5]);
    parts.get(id)!.parts.push({ type, strand: c[6] === "-" ? "-" : "+", start: Number(c[3]), end: Number(c[4]), prob: score });
  }
  const genes = order.map((id) => gene(id, parts.get(id)!.seqid, parts.get(id)!.parts, proteins.get(id) || ""));
  const seqid = genes[0]?.seqid || "sequence";
  return { program: "AUGUSTUS", seqid, length: null, gc: null, matrix: t.match(/species\s+(\S+)/i)?.[1] || "", genes };
}

function gene(id: string, seqid: string, parts: EukPart[], protein: string): EukGene {
  parts.sort((a, b) => a.start - b.start);
  const coding = parts.filter((p) => CODING.has(p.type));
  const probs = coding.map((p) => p.prob).filter((p): p is number => p !== null && !Number.isNaN(p));
  const all = coding.length ? coding : parts;
  return {
    id,
    seqid,
    strand: parts[0]?.strand || "+",
    start: Math.min(...all.map((p) => p.start)),
    end: Math.max(...all.map((p) => p.end)),
    parts,
    exons: coding.length,
    coding: coding.reduce((a, p) => a + p.end - p.start + 1, 0),
    protein,
    minProb: probs.length ? Math.min(...probs) : null,
  };
}

export function parseEukPrediction(text: string): EukResult {
  const p = detectProgram(text);
  if (p === "GENSCAN") return parseGenscan(text);
  if (p === "AUGUSTUS") return parseAugustus(text);
  throw new Error("This does not look like GENSCAN or AUGUSTUS output.");
}

/** GFF3 of the genes and their coding exons, for genome browsers and the other tools. */
export function eukGff(r: EukResult): string {
  const lines = ["##gff-version 3"];
  for (const g of r.genes) {
    const gid = g.id.replace(/\s+/g, "_");
    lines.push([g.seqid, r.program, "gene", g.start, g.end, ".", g.strand, ".", `ID=${gid}`].join("\t"));
    for (const p of g.parts) {
      if (!CODING.has(p.type)) continue;
      lines.push([g.seqid, r.program, "CDS", p.start, p.end, p.prob ?? ".", p.strand, ".", `Parent=${gid};Note=${p.type}`].join("\t"));
    }
  }
  return lines.join("\n") + "\n";
}

/** Made-up examples in the exact layout of each program (not real predictions), for trying the tool. */
export const GENSCAN_EXAMPLE = `GENSCAN 1.0\tDate run: 8-Dec-26\tTime: 10:00:00

Sequence example : 12000 bp : 44.20% C+G : Isochore 1 (0 - 43 C+G%)

Parameter matrix: HumanIso.smat

Predicted genes/exons:

Gn.Ex Type S .Begin ...End .Len Fr Ph I/Ac Do/T CodRg P.... Tscr..
----- ---- - ------ ------ ---- -- -- ---- ---- ----- ----- ------

 1.00 Prom +    412    451   40                              -3.15
 1.01 Init +   1033   1151  119  1  2   88   90    93 0.648   6.64
 1.02 Intr +   2345   2501  157  2  1   72   81   120 0.912  10.53
 1.03 Term +   3810   3998  189  1  0   95   44   152 0.987  12.07
 1.04 PlyA +   4410   4415    6                               1.05

 2.03 Term -   6120   6013  108  1  0   80   44    61 0.734   4.38
 2.02 Intr -   7350   7210  141  0  0  101   93   110 0.856   9.12
 2.01 Init -   8240   8139  102  2  0   77  102    86 0.795   7.90

 3.00 Sngl +   9500  10153  654  2  0   86   44   402 0.990  30.21

Predicted peptide sequence(s):

>example|GENSCAN_predicted_peptide_1|154_aa
MRVRRTWHGTSYGERLFDVCYPRYGYATDCCHIYARMRWHTILSADRKQVDKMITLADWE
PELPDAAHHCSPPQDWHKMDLMAQEFIEACRSGVHRTHFQPEPQHAKWLAHGPYWECFHR
KAYMLPDDDHWIAYNNYRFWSWFPGFLIYIHGVH

>example|GENSCAN_predicted_peptide_2|116_aa
MPSYDQCEECTKIPKQYSLTGDFISVYYDKHHADKQRICCGLNTWFDNFRMTWFWCASNL
CAYDSDLMFDDRVNCFMNDSDQASWAYPPWAYDDDEKQMPWRRRVDTTALYDSAIE

>example|GENSCAN_predicted_peptide_3|217_aa
MSYSKANLFYHTGMRSIMPKHQHHPIWMHFFSNCDKGERSKHQPTSMYRMDCKYCKWNLW
AFPRHAKIFCEREVNDHHSKGASVCGIKNVTTYGPIDQPFRRHAPVWTMRMHEEHIPDLV
MKANTDCRMVQKSAHDQCGVMFSFTTRSWDIRTVLVGTTVKLPYHLFVTKWSHQVETAYP
AVCTPVWESDGDVRQPKISSFMQSTMEHQYAKFACHF
`;

export const AUGUSTUS_EXAMPLE = `# This output was generated with AUGUSTUS (version 3.5.0).
# AUGUSTUS is a gene prediction tool written by M. Stanke, O. Keller, S. König, L. Gerischer and L. Romoth.
# ----- prediction on sequence number 1 (length = 12000, name = example) -----
#
# Predicted genes for sequence number 1 on both strands
# start gene g1
example\tAUGUSTUS\tgene\t1033\t3998\t0.42\t+\t.\tg1
example\tAUGUSTUS\ttranscript\t1033\t3998\t0.42\t+\t.\tg1.t1
example\tAUGUSTUS\tstart_codon\t1033\t1035\t.\t+\t0\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tCDS\t1033\t1151\t0.65\t+\t0\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tintron\t1152\t2344\t0.88\t+\t.\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tCDS\t2345\t2501\t0.91\t+\t1\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tintron\t2502\t3809\t0.93\t+\t.\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tCDS\t3810\t3998\t0.98\t+\t2\ttranscript_id "g1.t1"; gene_id "g1";
example\tAUGUSTUS\tstop_codon\t3996\t3998\t.\t+\t0\ttranscript_id "g1.t1"; gene_id "g1";
# protein sequence = [MRVRRTWHGTSYGERLFDVCYPRYGYATDCCHIYARMRWHTILSADRKQVDKMITLADWEPELPDAAHHCSPPQDWHKMD
# LMAQEFIEACRSGVHRTHFQPEPQHAKWLAHGPYWECFHRKAYMLPDDDHWIAYNNYRFWSWFPGFLIYIHGVH]
# end gene g1
###
# start gene g2
example\tAUGUSTUS\tgene\t9500\t10153\t0.97\t+\t.\tg2
example\tAUGUSTUS\ttranscript\t9500\t10153\t0.97\t+\t.\tg2.t1
example\tAUGUSTUS\tstart_codon\t9500\t9502\t.\t+\t0\ttranscript_id "g2.t1"; gene_id "g2";
example\tAUGUSTUS\tCDS\t9500\t10153\t0.97\t+\t0\ttranscript_id "g2.t1"; gene_id "g2";
example\tAUGUSTUS\tstop_codon\t10151\t10153\t.\t+\t0\ttranscript_id "g2.t1"; gene_id "g2";
# protein sequence = [MSYSKANLFYHTGMRSIMPKHQHHPIWMHFFSNCDKGERSKHQPTSMYRMDCKYCKWNLWAFPRHAKIFCEREVNDHHSK
# GASVCGIKNVTTYGPIDQPFRRHAPVWTMRMHEEHIPDLVMKANTDCRMVQKSAHDQCGVMFSFTTRSWDIRTVLVGTTV
# KLPYHLFVTKWSHQVETAYPAVCTPVWESDGDVRQPKISSFMQSTMEHQYAKFACHF]
# end gene g2
`;
