/** BLAST choices and reply parsers for NCBI (JSON2_S) and EBI (NCBI BLAST+ JSON). Pure, unit tested. */

export type Service = "ncbi" | "ebi";
export type Program = "blastn" | "blastp" | "blastx" | "tblastn" | "tblastx";

export const PROGRAMS: { id: Program; label: string; query: "dna" | "protein"; db: "dna" | "protein" }[] = [
  { id: "blastn", label: "blastn: DNA against DNA", query: "dna", db: "dna" },
  { id: "blastp", label: "blastp: protein against protein", query: "protein", db: "protein" },
  { id: "blastx", label: "blastx: translated DNA against protein", query: "dna", db: "protein" },
  { id: "tblastn", label: "tblastn: protein against translated DNA", query: "protein", db: "dna" },
  { id: "tblastx", label: "tblastx: translated DNA against translated DNA", query: "dna", db: "dna" },
];

export type Database = { id: string; label: string };

export const DATABASES: Record<Service, Record<"dna" | "protein", Database[]>> = {
  ncbi: {
    protein: [
      { id: "nr", label: "Non-redundant proteins (nr)" },
      { id: "refseq_protein", label: "RefSeq proteins" },
      { id: "swissprot", label: "UniProtKB/Swiss-Prot" },
      { id: "pdb", label: "Protein Data Bank (PDB)" },
    ],
    dna: [
      { id: "core_nt", label: "Core nucleotide (core_nt)" },
      { id: "nt", label: "Nucleotide collection (nt)" },
      { id: "refseq_rna", label: "RefSeq RNA" },
      { id: "refseq_representative_genomes", label: "RefSeq representative genomes" },
      { id: "pdbnt", label: "PDB nucleotide" },
    ],
  },
  ebi: {
    protein: [
      { id: "uniprotkb_swissprot", label: "UniProtKB/Swiss-Prot" },
      { id: "uniprotkb", label: "UniProtKB (Swiss-Prot and TrEMBL)" },
      { id: "uniref90", label: "UniRef90" },
      { id: "uniref50", label: "UniRef50" },
      { id: "pdb", label: "PDBe structures" },
      { id: "afdb", label: "AlphaFold DB" },
    ],
    dna: [
      { id: "em_all", label: "ENA sequences (all)" },
      { id: "em_std_pro", label: "ENA prokaryotes" },
      { id: "em_std_hum", label: "ENA human" },
      { id: "em_std_mus", label: "ENA mouse" },
      { id: "em_std_fun", label: "ENA fungi" },
      { id: "em_std_pln", label: "ENA plants" },
      { id: "em_std_phg", label: "ENA phages" },
    ],
  },
};

export type Hsp = {
  bits: number;
  score: number;
  evalue: number;
  identity: number;
  positive: number;
  gaps: number;
  alignLen: number;
  qFrom: number;
  qTo: number;
  hFrom: number;
  hTo: number;
  qseq: string;
  hseq: string;
  midline: string;
  /** For DNA: "Plus/Minus" and so on. For translated searches: the frame. */
  strand?: string;
};

export type Hit = {
  accession: string;
  title: string;
  organism: string;
  length: number;
  hsps: Hsp[];
  bestBits: number;
  totalBits: number;
  bestE: number;
  /** Percent of the query covered by any HSP. */
  cover: number;
  /** Percent identity of the best HSP. */
  identityPct: number;
  url: string;
};

export type BlastReport = {
  program: string;
  database: string;
  queryId: string;
  queryLength: number;
  hits: Hit[];
  /** Search space and other numbers, when the service gives them. */
  stats: { label: string; value: string }[];
};

function cover(hsps: Hsp[], qlen: number): number {
  if (!qlen) return 0;
  const ranges = hsps.map((h) => [Math.min(h.qFrom, h.qTo), Math.max(h.qFrom, h.qTo)]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cs = -1;
  let ce = -2;
  for (const [s, e] of ranges) {
    if (s > ce + 1) {
      if (ce >= cs && cs >= 0) total += ce - cs + 1;
      cs = s;
      ce = e;
    } else ce = Math.max(ce, e);
  }
  if (cs >= 0) total += ce - cs + 1;
  return Math.min(100, (100 * total) / qlen);
}

function finishHit(h: Omit<Hit, "bestBits" | "totalBits" | "bestE" | "cover" | "identityPct">, qlen: number): Hit {
  const hsps = [...h.hsps].sort((a, b) => b.bits - a.bits);
  const best = hsps[0];
  return {
    ...h,
    hsps,
    bestBits: best?.bits ?? 0,
    totalBits: hsps.reduce((a, x) => a + x.bits, 0),
    bestE: best?.evalue ?? Infinity,
    cover: cover(hsps, qlen),
    identityPct: best && best.alignLen ? (100 * best.identity) / best.alignLen : 0,
  };
}

function ncbiLink(acc: string, protein: boolean): string {
  return `https://www.ncbi.nlm.nih.gov/${protein ? "protein" : "nuccore"}/${encodeURIComponent(acc)}`;
}

/** NCBI's JSON2_S reply (one query). */
export function parseNcbiJson(text: string): BlastReport {
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("NCBI sent results that could not be read.");
  }
  const report = j?.BlastOutput2?.[0]?.report ?? j?.BlastOutput2?.report;
  if (!report) throw new Error("NCBI sent results that could not be read.");
  const search = report.results?.search ?? {};
  const qlen = Number(search.query_len) || 0;
  const program = String(report.program || "");
  const proteinDb = program === "blastp" || program === "blastx";
  const hits: Hit[] = (search.hits || []).map((h: any) => {
    const d = h.description?.[0] ?? {};
    const acc = String(d.accession || d.id || "");
    const hsps: Hsp[] = (h.hsps || []).map((s: any) => ({
      bits: Number(s.bit_score) || 0,
      score: Number(s.score) || 0,
      evalue: Number(s.evalue),
      identity: Number(s.identity) || 0,
      positive: Number(s.positive ?? s.identity) || 0,
      gaps: Number(s.gaps) || 0,
      alignLen: Number(s.align_len) || 0,
      qFrom: Number(s.query_from),
      qTo: Number(s.query_to),
      hFrom: Number(s.hit_from),
      hTo: Number(s.hit_to),
      qseq: String(s.qseq || ""),
      hseq: String(s.hseq || ""),
      midline: String(s.midline || ""),
      strand: s.query_strand ? `${cap(s.query_strand)}/${cap(s.hit_strand)}` : s.query_frame || s.hit_frame ? `Frame ${s.query_frame ?? ""}${s.hit_frame !== undefined ? `/${s.hit_frame}` : ""}` : undefined,
    }));
    return finishHit({ accession: acc, title: String(d.title || ""), organism: String(d.sciname || ""), length: Number(h.len) || 0, hsps, url: ncbiLink(acc, proteinDb) }, qlen);
  });
  const st = search.stat ?? {};
  const stats = [
    { label: "Database sequences", value: num(st.db_num) },
    { label: "Database letters", value: num(st.db_len) },
    { label: "Search space", value: num(st.eff_space) },
    { label: "Lambda", value: st.lambda !== undefined ? String(st.lambda) : "" },
    { label: "K", value: st.kappa !== undefined ? String(st.kappa) : "" },
  ].filter((x) => x.value);
  return {
    program,
    database: String(report.search_target?.db || ""),
    queryId: String(search.query_title || search.query_id || "Query"),
    queryLength: qlen,
    hits,
    stats,
  };
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function num(x: unknown): string {
  return typeof x === "number" ? x.toLocaleString("en-US") : "";
}

/** EBI's NCBI BLAST+ JSON reply. */
export function parseEbiJson(text: string, program = ""): BlastReport {
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error("EBI sent results that could not be read.");
  }
  const qlen = Number(j.query_len) || 0;
  const hits: Hit[] = (j.hits || []).map((h: any) => {
    const hsps: Hsp[] = (h.hit_hsps || []).map((s: any) => {
      const alignLen = Number(s.hsp_align_len) || String(s.hsp_qseq || "").length;
      // EBI gives identity and positives as percents.
      const idPct = Number(s.hsp_identity) || 0;
      const posPct = Number(s.hsp_positive ?? s.hsp_identity) || 0;
      return {
        bits: Number(s.hsp_bit_score) || 0,
        score: Number(s.hsp_score) || 0,
        evalue: Number(s.hsp_expect),
        identity: Math.round((idPct * alignLen) / 100),
        positive: Math.round((posPct * alignLen) / 100),
        gaps: Number(s.hsp_gaps) || 0,
        alignLen,
        qFrom: Number(s.hsp_query_from),
        qTo: Number(s.hsp_query_to),
        hFrom: Number(s.hsp_hit_from),
        hTo: Number(s.hsp_hit_to),
        qseq: String(s.hsp_qseq || ""),
        hseq: String(s.hsp_hseq || ""),
        midline: String(s.hsp_mseq || ""),
        strand: s.hsp_query_strand ? `${cap(s.hsp_query_strand)}/${cap(s.hsp_hit_strand || "")}` : s.hsp_query_frame ? `Frame ${s.hsp_query_frame}` : undefined,
      };
    });
    const acc = String(h.hit_acc || h.hit_id || "");
    const db = String(h.hit_db || "").toLowerCase();
    const url = h.hit_url
      ? String(h.hit_url)
      : db.startsWith("uniprot") || db === "sp" || db === "tr"
        ? `https://www.uniprot.org/uniprotkb/${encodeURIComponent(acc)}`
        : db.startsWith("em") || db === "ena"
          ? `https://www.ebi.ac.uk/ena/browser/view/${encodeURIComponent(acc)}`
          : db === "pdb"
            ? `https://www.ebi.ac.uk/pdbe/entry/pdb/${encodeURIComponent(acc.slice(0, 4).toLowerCase())}`
            : `https://www.ebi.ac.uk/ebisearch/search?query=${encodeURIComponent(acc)}`;
    return finishHit({ accession: acc, title: String(h.hit_desc || ""), organism: String(h.hit_os || ""), length: Number(h.hit_len) || 0, hsps, url }, qlen);
  });
  return {
    program: String(j.program || program),
    database: Array.isArray(j.dbs) ? j.dbs.map((d: any) => d.name || d).join(", ") : String(j.db || ""),
    queryId: String(j.query_def || "Query"),
    queryLength: qlen,
    hits,
    stats: [{ label: "Database sequences", value: num(j.db_count) }, { label: "Database letters", value: num(j.db_len) }].filter((x) => x.value),
  };
}

export function formatE(e: number): string {
  if (!Number.isFinite(e)) return "";
  if (e === 0) return "0";
  if (e < 0.001) return e.toExponential(1).replace("e", "e");
  return e < 1 ? e.toFixed(3) : e.toFixed(1);
}

/** Hits as a table for spreadsheets. */
export function hitsCsv(r: BlastReport): (string | number)[][] {
  return [
    ["Accession", "Description", "Organism", "Max score (bits)", "Total score", "Query cover %", "E-value", "Identity %", "Length"],
    ...r.hits.map((h) => [h.accession, h.title, h.organism, h.bestBits.toFixed(1), h.totalBits.toFixed(1), h.cover.toFixed(0), formatE(h.bestE), h.identityPct.toFixed(1), h.length]),
  ];
}

/** The aligned part of each hit (gaps removed), for Multiple align. */
export function hitsFasta(r: BlastReport, max = 100): string {
  return r.hits
    .slice(0, max)
    .map((h) => {
      const s = h.hsps[0];
      return `>${h.accession} ${h.title.slice(0, 120)} [${s.hFrom}..${s.hTo}]\n${s.hseq.replace(/-/g, "")}`;
    })
    .join("\n") + "\n";
}

/** Plain text alignments in the style of BLAST's own output. */
export function alignmentsText(r: BlastReport, width = 60): string {
  const out: string[] = [`${r.program.toUpperCase()} against ${r.database}`, `Query: ${r.queryId} (${r.queryLength} letters)`, ""];
  for (const h of r.hits) {
    out.push(`>${h.accession} ${h.title}`, `Length=${h.length}`, "");
    for (const s of h.hsps) {
      out.push(
        ` Score = ${s.bits.toFixed(1)} bits (${s.score}),  Expect = ${formatE(s.evalue)}`,
        ` Identities = ${s.identity}/${s.alignLen} (${Math.round((100 * s.identity) / s.alignLen)}%), Positives = ${s.positive}/${s.alignLen}, Gaps = ${s.gaps}/${s.alignLen}${s.strand ? `, ${s.strand}` : ""}`,
        "",
      );
      out.push(...hspLines(s, width), "");
    }
  }
  return out.join("\n") + "\n";
}

/** Coordinates move by 3 per letter when a DNA side is shown as protein. */
export function steps(program: string): { q: number; h: number } {
  return {
    q: program === "blastx" || program === "tblastx" ? 3 : 1,
    h: program === "tblastn" || program === "tblastx" ? 3 : 1,
  };
}

export type HspRow = { qStart: number; qEnd: number; hStart: number; hEnd: number; q: string; m: string; h: string };

export function hspRows(s: Hsp, width = 60, program = ""): HspRow[] {
  const st = steps(program);
  const qDir = s.qTo >= s.qFrom ? 1 : -1;
  const hDir = s.hTo >= s.hFrom ? 1 : -1;
  let qp = s.qFrom;
  let hp = s.hFrom;
  const rows: HspRow[] = [];
  for (let i = 0; i < s.qseq.length; i += width) {
    const q = s.qseq.slice(i, i + width);
    const h = s.hseq.slice(i, i + width);
    const qn = q.replace(/-/g, "").length * st.q;
    const hn = h.replace(/-/g, "").length * st.h;
    rows.push({ qStart: qp, qEnd: qp + qDir * (qn - 1), hStart: hp, hEnd: hp + hDir * (hn - 1), q, m: s.midline.slice(i, i + width), h });
    qp += qDir * qn;
    hp += hDir * hn;
  }
  return rows;
}

function hspLines(s: Hsp, width: number): string[] {
  const out: string[] = [];
  for (const r of hspRows(s, width)) {
    const w = Math.max(String(r.qStart).length, String(r.hStart).length);
    out.push(`Query  ${String(r.qStart).padEnd(w)}  ${r.q}  ${r.qEnd}`, `       ${" ".repeat(w)}  ${r.m}`, `Sbjct  ${String(r.hStart).padEnd(w)}  ${r.h}  ${r.hEnd}`, "");
  }
  return out;
}
