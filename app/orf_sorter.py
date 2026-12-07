"""
ORF Sorter
© Yahya Automation. Released under the MIT License.

Reads GeneMark output files and separates the predicted genes/ORFs into
standard start codon (ATG) and alternative start codon files.

Run without arguments to open the app in your browser:
    python orf_sorter.py
Or from the command line:
    python orf_sorter.py genemark_output.fnn [genome.fasta] -o results_folder
"""

import os
import re
import sys
import csv
import argparse
import time
from datetime import datetime

STANDARD = "ATG"
ALTERNATIVE = ["GTG", "TTG", "CTG", "ATT", "ATC", "ATA"]
STOPS = ["TAA", "TAG", "TGA"]

CODON_AA = {}
_bases = "TCAG"
_aas = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG"
_i = 0
for a in _bases:
    for b in _bases:
        for c in _bases:
            CODON_AA[a + b + c] = _aas[_i]
            _i += 1

AA_NAME = {"ATG": "Met (M)", "GTG": "Val (V)", "TTG": "Leu (L)", "CTG": "Leu (L)",
           "ATT": "Ile (I)", "ATC": "Ile (I)", "ATA": "Ile (I)"}


def revcomp(s):
    return s.translate(str.maketrans("ACGTNacgtn", "TGCANtgcan"))[::-1]


def gc_percent(s):
    if not s:
        return 0.0
    return 100.0 * (s.count("G") + s.count("C")) / len(s)


def translate(seq):
    prot = []
    for i in range(0, len(seq) - 2, 3):
        prot.append(CODON_AA.get(seq[i:i + 3], "X"))
    # bacteria start with Met even when the codon is GTG/TTG
    if prot and seq[:3] in ALTERNATIVE + [STANDARD]:
        prot[0] = "M"
    p = "".join(prot)
    if p.endswith("*"):
        p = p[:-1]
    return p


def read_fasta(path):
    records = []
    name, parts = None, []
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            if line.startswith(">"):
                if name is not None:
                    records.append((name, "".join(parts).upper()))
                name, parts = line[1:], []
            elif name is not None:
                parts.append(line)
    if name is not None:
        records.append((name, "".join(parts).upper()))
    return records


def to_int(x):
    return int(x.lstrip("<>"))


class Gene:
    def __init__(self, num, strand, left, right, seqid="", seq="", source=""):
        self.num = num
        self.strand = strand
        self.left_raw = str(left)
        self.right_raw = str(right)
        self.left = to_int(left)
        self.right = to_int(right)
        self.seqid = seqid
        self.seq = seq
        self.source = source
        self.name = ""
        self.product = ""
        self.pseudo = False
        self.upstream = ""
        self.locus = ""
        self.old_locus = ""
        self.protein_id = ""

    @property
    def length(self):
        return self.right - self.left + 1

    @property
    def partial(self):
        # gene runs off the edge of the sequence, so its real start is unknown
        if self.strand == "+":
            return self.left_raw.startswith("<")
        return self.right_raw.startswith(">")

    @property
    def start_codon(self):
        return self.seq[:3] if self.seq else ""

    @property
    def stop_codon(self):
        return self.seq[-3:] if len(self.seq) >= 6 else ""

    @property
    def group(self):
        c = self.start_codon
        if self.partial or self.pseudo or not c:
            return "Incomplete"
        if c == STANDARD:
            return "Standard"
        if c in ALTERNATIVE:
            return "Alternative"
        return "Incomplete"

    @property
    def aa_len(self):
        n = len(self.seq) // 3
        if self.stop_codon in STOPS:
            n -= 1
        return n

    def header(self):
        h = ("gene_%s|%s|%d_nt|%d_aa|strand %s|%s..%s|start %s|%s"
             % (self.num, self.seqid or "seq", self.length, self.aa_len, self.strand,
                self.left_raw, self.right_raw, self.start_codon or "NNN", self.group))
        if self.name:
            h += "|" + self.name
        if self.product:
            h += " " + self.product
        return h


# ---------- GeneMark readers ----------

LST_LINE = re.compile(r"^\s*(\d+)\s+([+-])\s+([<>]?\d+)\s+([<>]?\d+)\s+(\d+)")


def detect_type(path):
    with open(path, encoding="utf-8", errors="ignore") as f:
        head = f.read(20000)
    first = head.lstrip()[:1]
    if first == ">":
        if re.search(r"^>.*\|[+-]\|", head, re.M) or "GeneMark" in head.split("\n", 1)[0]:
            return "genes_fasta"
        return "genome_fasta"
    if "##gff-version" in head or re.search(r"\t(CDS|gene)\t\d+\t\d+\t", head):
        return "gff"
    for line in head.splitlines():
        if LST_LINE.match(line):
            return "lst"
    return "unknown"


def read_gene_fasta(path):
    genes = []
    for header, seq in read_fasta(path):
        first = header.split("\t")[0].split()[0]
        fields = first.split("|")
        num = fields[0].replace("gene_", "") if fields else str(len(genes) + 1)
        strand, left, right = "+", "1", str(len(seq))
        for k, f in enumerate(fields):
            if f in ("+", "-") and k + 2 < len(fields):
                strand, left, right = f, fields[k + 1], fields[k + 2]
                break
        seqid = ""
        rest = header.split("\t", 1)
        if len(rest) > 1:
            seqid = rest[1].lstrip(">").split()[0]
        g = Gene(num, strand, left, right, seqid, seq, "fasta")
        genes.append(g)
    return genes


def read_lst(path):
    genes = []
    seqid = ""
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            low = line.lower()
            if "sequenceid:" in low or "fasta definition line:" in low:
                seqid = line.split(":", 1)[1].strip().lstrip(">").split()[0] if ":" in line else ""
                continue
            m = LST_LINE.match(line)
            if m:
                genes.append(Gene(m.group(1), m.group(2), m.group(3), m.group(4), seqid, "", "lst"))
    return genes


def gff_attrs(s):
    d = {}
    for part in s.strip().split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            d[k.strip()] = v.strip()
        elif " " in part.strip():
            k, v = part.strip().split(" ", 1)
            d[k] = v.strip('"')
    return d


def read_gff(path):
    order = []
    found = {}
    parents = {}
    with open(path, encoding="utf-8", errors="ignore") as f:
        for line in f:
            if line.startswith("#"):
                continue
            p = line.rstrip("\n").split("\t")
            if len(p) >= 9 and p[2] in ("gene", "pseudogene"):
                ga = gff_attrs(p[8])
                if "ID" in ga:
                    parents[ga["ID"]] = ga
            if len(p) < 8 or p[2] != "CDS":
                continue
            at = gff_attrs(p[8]) if len(p) > 8 else {}
            key = at.get("ID") or at.get("gene_id") or "%s_%s_%s" % (p[0], p[3], p[4])
            l, r = int(p[3]), int(p[4])
            if key in found:
                # same CDS split over 2 lines (frameshift / slippage), join it
                g = found[key]
                g[1], g[2] = min(g[1], l), max(g[2], r)
                continue
            found[key] = [p[0], l, r, p[6], p[1], at]
            order.append(key)
    genes = []
    for n, key in enumerate(order, 1):
        seqid, l, r, strand, src, at = found[key]
        left, right = str(l), str(r)
        five_cut = ("start_range" in at and strand == "+") or ("end_range" in at and strand == "-")
        if not five_cut and at.get("partial") == "true" and "start_range" not in at and "end_range" not in at:
            five_cut = True
        if five_cut:
            if strand == "+":
                left = "<" + left
            else:
                right = ">" + right
        num = at.get("gene_id", "").replace("gene_", "") or str(n)
        g = Gene(num, strand, left, right, seqid, "", src)
        g.name = at.get("gene") or at.get("locus_tag") or ""
        g.product = at.get("product", "").replace("%2C", ",").replace("%3B", ";")
        g.pseudo = at.get("pseudo") == "true"
        par = parents.get(at.get("Parent", ""), {})
        g.locus = at.get("locus_tag") or par.get("locus_tag", "")
        g.old_locus = par.get("old_locus_tag", "")
        pid = at.get("protein_id") or at.get("Name", "")
        g.protein_id = pid if re.match(r"^[A-Z]{2}_\d", pid) else ""
        if not g.name and par.get("gene"):
            g.name = par["gene"]
        genes.append(g)
    return genes


def fill_from_genome(genes, genome):
    if not genome:
        return
    lookup = {}
    for name, s in genome:
        lookup[name.split()[0]] = s
    only = genome[0][1] if len(genome) == 1 else None
    for g in genes:
        if g.seq:
            continue
        s = lookup.get(g.seqid) or only
        if s is None:
            for k in lookup:
                if g.seqid and (k.startswith(g.seqid) or g.seqid.startswith(k)):
                    s = lookup[k]
                    break
        if s is None:
            continue
        piece = s[g.left - 1:g.right]
        g.seq = piece if g.strand == "+" else revcomp(piece)


def load_files(paths):
    genes_fasta, coords, genome = [], [], []
    kinds = {}
    for p in paths:
        t = detect_type(p)
        kinds[p] = t
        if t == "genes_fasta":
            genes_fasta += read_gene_fasta(p)
        elif t == "lst":
            coords += read_lst(p)
        elif t == "gff":
            coords += read_gff(p)
        elif t == "genome_fasta":
            genome += read_fasta(p)
    if genes_fasta:
        genes = genes_fasta
        # LST knows which genes are partial (< or >), the fasta header sometimes doesnt
        if coords:
            by_pos = {(c.strand, c.left, c.right): c for c in coords}
            for g in genes:
                c = by_pos.get((g.strand, g.left, g.right))
                if c:
                    g.left_raw, g.right_raw = c.left_raw, c.right_raw
                    if not g.seqid:
                        g.seqid = c.seqid
    else:
        genes = coords
        fill_from_genome(genes, genome)
    genome_len = sum(len(s) for _, s in genome)
    return genes, genome, genome_len, kinds


# ---------- analysis ----------

def median(v):
    v = sorted(v)
    if not v:
        return 0
    m = len(v) // 2
    return v[m] if len(v) % 2 else (v[m - 1] + v[m]) / 2


def analyse(genes, genome_len=0):
    st = {}
    st["total"] = len(genes)
    groups = {"Standard": [], "Alternative": [], "Incomplete": []}
    for g in genes:
        groups[g.group].append(g)
    st["groups"] = {k: len(v) for k, v in groups.items()}
    codons = {}
    for g in genes:
        if g.group != "Incomplete":
            codons[g.start_codon] = codons.get(g.start_codon, 0) + 1
    st["codons"] = dict(sorted(codons.items(), key=lambda x: -x[1]))
    stops = {}
    for g in genes:
        if g.stop_codon in STOPS:
            stops[g.stop_codon] = stops.get(g.stop_codon, 0) + 1
    st["stops"] = stops
    st["strand"] = {"+": sum(1 for g in genes if g.strand == "+"),
                    "-": sum(1 for g in genes if g.strand == "-")}
    per = {}
    for k, v in groups.items():
        if not v:
            continue
        lens = [g.length for g in v]
        gcs = [gc_percent(g.seq) for g in v if g.seq]
        per[k] = {"count": len(v), "min": min(lens), "max": max(lens),
                  "mean": sum(lens) / len(lens), "median": median(lens),
                  "gc": sum(gcs) / len(gcs) if gcs else 0}
    st["per_group"] = per
    full = [g for g in genes if g.group != "Incomplete"] or genes
    if genes:
        big = max(full, key=lambda g: g.length)
        small = min(full, key=lambda g: g.length)
        st["largest"] = big
        st["smallest"] = small
        st["mean_len"] = sum(g.length for g in genes) / len(genes)
    allseq = "".join(g.seq for g in genes)
    st["coding_gc"] = gc_percent(allseq)
    gc3 = [g.seq[i + 2] for g in genes for i in range(0, len(g.seq) - 2, 3)]
    st["gc3"] = 100.0 * sum(1 for b in gc3 if b in "GC") / len(gc3) if gc3 else 0
    if genome_len:
        coding = sum(g.length for g in genes)
        st["genome_len"] = genome_len
        st["coding_pct"] = min(100.0, 100.0 * coding / genome_len)
        st["genes_per_kb"] = 1000.0 * len(genes) / genome_len
    srt = sorted(genes, key=lambda g: (g.seqid, g.left))
    overlaps = 0
    for a, b in zip(srt, srt[1:]):
        if a.seqid == b.seqid and b.left <= a.right:
            overlaps += 1
    st["overlaps"] = overlaps
    return st


def length_bins(genes, step=300, last=3000):
    edges = list(range(0, last, step))
    bins = []
    for e in edges:
        bins.append(["%d-%d" % (e, e + step - 1), 0, 0])
    bins.append([">=%d" % last, 0, 0])
    for g in genes:
        if g.group == "Incomplete":
            continue
        i = min(g.length // step, len(bins) - 1)
        if g.group == "Standard":
            bins[i][1] += 1
        else:
            bins[i][2] += 1
    return bins


# ---------- saving ----------

def write_fasta(path, genes, protein=False):
    with open(path, "w", encoding="utf-8") as f:
        for g in genes:
            s = translate(g.seq) if protein else g.seq
            f.write(">" + g.header() + "\n")
            for i in range(0, len(s), 70):
                f.write(s[i:i + 70] + "\n")


def report_text(st, genes, sources):
    L = []
    L.append("ORF SORTER - RESULTS REPORT")
    L.append("Made with ORF Sorter, © Yahya Automation")
    L.append("Generated: " + datetime.now().strftime("%d %B %Y, %I:%M %p"))
    L.append("")
    L.append("Input files:")
    for p, t in sources.items():
        L.append("  %s  [%s]" % (os.path.basename(p), t))
    L.append("")
    L.append("Total genes/ORFs predicted: %d" % st["total"])
    tot = max(1, st["total"])
    for k in ("Standard", "Alternative", "Incomplete"):
        n = st["groups"].get(k, 0)
        lab = {"Standard": "Standard start (ATG)", "Alternative": "Alternative start",
               "Incomplete": "Incomplete/partial (no real start)"}[k]
        L.append("  %-36s %6d  (%.2f%%)" % (lab, n, 100.0 * n / tot))
    L.append("")
    L.append("Start codon usage:")
    for c, n in st["codons"].items():
        L.append("  %s  %-8s %6d  (%.2f%%)" % (c, AA_NAME.get(c, ""), n, 100.0 * n / tot))
    L.append("")
    if st["stops"]:
        L.append("Stop codon usage:")
        for c, n in sorted(st["stops"].items(), key=lambda x: -x[1]):
            L.append("  %s  %6d  (%.2f%%)" % (c, n, 100.0 * n / tot))
        L.append("")
    L.append("Strand: + %d   - %d" % (st["strand"]["+"], st["strand"]["-"]))
    L.append("")
    L.append("%-12s %7s %8s %8s %9s %9s %7s" % ("Group", "Count", "Min nt", "Max nt", "Mean nt", "Median", "GC%"))
    for k, d in st["per_group"].items():
        L.append("%-12s %7d %8d %8d %9.1f %9.1f %7.2f" % (k, d["count"], d["min"], d["max"], d["mean"], d["median"], d["gc"]))
    L.append("")
    if "largest" in st:
        for lab, g in (("Largest", st["largest"]), ("Smallest", st["smallest"])):
            L.append("%s gene: gene_%s, %d nt, %d aa, strand %s, %s..%s, start %s"
                     % (lab, g.num, g.length, g.aa_len, g.strand, g.left_raw, g.right_raw, g.start_codon))
        L.append("Mean gene length: %.1f nt" % st["mean_len"])
    L.append("GC%% of coding regions: %.2f   GC at 3rd codon position (GC3): %.2f" % (st["coding_gc"], st["gc3"]))
    if "genome_len" in st:
        L.append("Genome length: %d bp   Coding: %.2f%%   Gene density: %.2f genes/kb"
                 % (st["genome_len"], st["coding_pct"], st["genes_per_kb"]))
    L.append("Overlapping neighbouring genes: %d" % st["overlaps"])
    srcs = {}
    for g in genes:
        if g.source not in ("fasta", "lst", "gff"):
            srcs[g.source] = srcs.get(g.source, 0) + 1
    if srcs:
        L.append("")
        L.append("Prediction evidence (from the GFF file):")
        for k, n in sorted(srcs.items(), key=lambda x: -x[1]):
            L.append("  %-30s %6d" % (k, n))
        np = sum(1 for g in genes if g.pseudo)
        if np:
            L.append("  pseudogenes (put in incomplete file) %d" % np)
    if "largest" in st:
        for lab, g in (("Largest", st["largest"]), ("Smallest", st["smallest"])):
            if g.name or g.product:
                L.append("%s gene is %s %s" % (lab, g.name, g.product))
    return "\n".join(L) + "\n"


def organism_name(genome, kinds=None):
    org = genome[0][0] if genome else ""
    org = re.sub(r"^\S+\s*", "", org).replace(", complete genome", "")
    org = re.sub(r"\s+(chromosome|complete sequence|genome assembly).*$", "", org).strip()
    if not org and kinds:
        # no genome file, so take the name from the gene file name (Thermus_aquaticus_Y51MC23_genes.fnn)
        n = os.path.splitext(os.path.basename(sorted(kinds)[0]))[0]
        n = re.sub(r"^\d+_", "", n)
        n = re.sub(r"(?i)[_ ]*(genes?|gene_?sequences?|genemark\S*|annotation|nucleotides?|orfs?)$", "", n)
        n = re.sub(r"^[A-Z]{1,2}_?[A-Z]*\d{5,}(\.\d+)?_?", "", n).replace("_", " ").strip()
        if re.match(r"^[A-Z][a-z]+ [a-z]+", n):
            org = n
    return org


def safe_name(s):
    return re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|]', "", s)).strip()[:80]


def run_folder_name(organism):
    org = organism.replace(" strain ", " ") if organism else "Genome"
    return safe_name("%s - results %s" % (org, datetime.now().strftime("%d %b %Y, %I.%M %p")))


ALT_LABEL = "Alternative start genes (GTG, TTG and others)"


def result_files(genes, st, sources, organism=""):
    # every output file in one place: (folder/name, short key, text)
    std = [g for g in genes if g.group == "Standard"]
    alt = [g for g in genes if g.group == "Alternative"]
    inc = [g for g in genes if g.group == "Incomplete"]
    out = [
        ("1 - Standard start genes (ATG).fasta", "standard", fasta_text(std)),
        ("2 - %s.fasta" % ALT_LABEL, "alternative", fasta_text(alt)),
    ]
    if inc:
        out.append(("3 - Incomplete genes (no clear start).fasta", "incomplete", fasta_text(inc)))
    out.append(("Proteins/Standard start proteins.fasta", "standard_protein", fasta_text(std, True)))
    out.append(("Proteins/Alternative start proteins.fasta", "alternative_protein", fasta_text(alt, True)))
    for c in st["codons"]:
        out.append(("Genes by start codon/%s genes.fasta" % c, "codon_" + c,
                    fasta_text([g for g in genes if g.group != "Incomplete" and g.start_codon == c])))
    out.append(("Gene table (opens in Excel).csv", "csv", csv_text(genes)))
    out.append(("Summary report.txt", "report", report_text(st, genes, sources)))
    out.append(("About these files.txt", "about", about_text(st, organism, bool(inc))))
    return out


def about_text(st, organism, has_inc):
    G = st["groups"]
    alts = ", ".join(c for c in st["codons"] if c != "ATG")
    L = ["WHAT IS IN THIS FOLDER",
         "Results from ORF Sorter for %s." % (organism or "the genome"),
         "Made on " + datetime.now().strftime("%d %B %Y at %I:%M %p") + ".",
         "",
         "The main files:",
         "  1 - Standard start genes (ATG).fasta",
         "      %d genes that start with ATG, the normal start codon." % G.get("Standard", 0),
         "  2 - %s.fasta" % ALT_LABEL,
         "      %d genes that start with a different codon (%s)." % (G.get("Alternative", 0), alts)]
    if has_inc:
        L += ["  3 - Incomplete genes (no clear start).fasta",
              "      %d genes cut off at the end of the sequence, or broken genes (pseudogenes)," % G.get("Incomplete", 0),
              "      so their real start codon is not known."]
    L += ["",
          "Extra files:",
          "  Proteins folder               the same genes translated into protein sequences",
          "  Genes by start codon folder   one file for each start codon (ATG, GTG, TTG ...)",
          "  Gene table (opens in Excel)   every gene in one table: position, length, start and stop codon, group",
          "  Summary report                all the counts and percentages as plain text",
          "",
          "How to open them:",
          "  .fasta files are plain text. Open them with Notepad, or upload them to NCBI BLAST.",
          "  .csv opens in Excel.",
          ""]
    return "\n".join(L)


def save_results(genes, st, sources, outdir, organism="", new_folder=True):
    outdir = os.path.join(outdir, run_folder_name(organism)) if new_folder else outdir
    made = []
    for rel, key, text in result_files(genes, st, sources, organism):
        p = os.path.join(outdir, *rel.split("/"))
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8", newline="") as f:
            f.write(text)
        made.append(p)
    return outdir, made


# ---------- extra analysis for the app ----------

SD_MOTIFS = ("GGAG", "GAGG", "AGGA", "GGAGG", "AGGAG")


def add_upstream(genes, genome, n=25):
    if not genome:
        return
    lookup = {name.split()[0]: s for name, s in genome}
    only = genome[0][1] if len(genome) == 1 else None
    for g in genes:
        s = lookup.get(g.seqid) or only
        if s is None:
            continue
        # bacterial chromosome is circular so wrap around the ends
        if g.strand == "+":
            a = g.left - 1 - n
            g.upstream = (s[a:] + s[:g.left - 1]) if a < 0 else s[a:g.left - 1]
        else:
            b = g.right + n
            g.upstream = revcomp(s[g.right:] + s[:b - len(s)] if b > len(s) else s[g.right:b])


def has_sd(g):
    up = getattr(g, "upstream", "")
    if len(up) < 8:
        return None
    win = up[-20:-4]
    return any(m in win for m in SD_MOTIFS)


def sd_stats(genes):
    out = {}
    for key in ["Standard", "Alternative"] + [STANDARD] + ALTERNATIVE:
        if key in ("Standard", "Alternative"):
            sel = [g for g in genes if g.group == key]
        else:
            sel = [g for g in genes if g.group != "Incomplete" and g.start_codon == key]
        vals = [has_sd(g) for g in sel]
        vals = [v for v in vals if v is not None]
        if vals:
            out[key] = {"n": len(vals), "pct": round(100.0 * sum(vals) / len(vals), 1)}
    return out


def upstream_logo(genes, group, n=20):
    sel = [g.upstream[-n:] for g in genes if g.group == group and len(getattr(g, "upstream", "")) >= n]
    cols = []
    for i in range(n):
        c = {b: 0 for b in "ACGT"}
        for u in sel:
            if u[i] in c:
                c[u[i]] += 1
        t = max(1, sum(c.values()))
        cols.append({b: round(c[b] / t, 3) for b in "ACGT"})
    return cols


def genome_tracks(genome, win=10000):
    if not genome:
        return None
    s = genome[0][1]
    gc, skew = [], []
    for i in range(0, len(s), win):
        w = s[i:i + win]
        g, c = w.count("G"), w.count("C")
        gc.append(round(100.0 * (g + c) / max(1, len(w)), 2))
        skew.append(round((g - c) / max(1, g + c), 4))
    cum, run = [], 0.0
    for v in skew:
        run += v
        cum.append(round(run, 3))
    lo = cum.index(min(cum)) if cum else 0
    hi = cum.index(max(cum)) if cum else 0
    return {"win": win, "len": len(s), "gc": gc, "skew": skew,
            "ori": lo * win + win // 2, "ter": hi * win + win // 2}


def codon_group_stats(genes):
    rows = []
    for c in [STANDARD] + ALTERNATIVE:
        sel = [g for g in genes if g.group != "Incomplete" and g.start_codon == c]
        if not sel:
            continue
        lens = [g.length for g in sel]
        rows.append({"codon": c, "aa": AA_NAME.get(c, ""), "n": len(sel),
                     "mean": round(sum(lens) / len(lens), 1),
                     "gc": round(sum(gc_percent(g.seq) for g in sel) / len(sel), 2),
                     "plus": sum(1 for g in sel if g.strand == "+"),
                     "minus": sum(1 for g in sel if g.strand == "-")})
    return rows


def fasta_text(genes, protein=False):
    out = []
    for g in genes:
        s = translate(g.seq) if protein else g.seq
        out.append(">" + g.header())
        for i in range(0, len(s), 70):
            out.append(s[i:i + 70])
    return "\n".join(out) + "\n"


def csv_text(genes):
    import io
    buf = io.StringIO()
    w = csv.writer(buf)
    buf.write("\ufeff")
    w.writerow(["Gene number", "Gene name", "What the protein does", "Sequence", "Strand (+/-)", "Start position", "End position",
                "Length (bases)", "Length (amino acids)", "Start codon", "Stop codon", "Group", "GC %", "Predicted by"])
    for g in genes:
        w.writerow([g.num, g.name, g.product, g.seqid, g.strand, g.left_raw, g.right_raw, g.length, g.aa_len,
                    g.start_codon, g.stop_codon, g.group, round(gc_percent(g.seq), 2),
                    g.source + (" (pseudogene)" if g.pseudo else "")])
    return buf.getvalue()


def payload(genes, genome, glen, kinds):
    st = analyse(genes, glen)
    add_upstream(genes, genome)
    org = organism_name(genome, kinds)
    gsum = genome[0][1] if genome else ""
    srcs = {}
    for g in genes:
        if g.source not in ("fasta", "lst", "gff"):
            srcs[g.source] = srcs.get(g.source, 0) + 1

    def gbrief(g):
        return {"num": g.num, "name": g.name, "product": g.product, "len": g.length, "aa": g.aa_len,
                "strand": g.strand, "left": g.left_raw, "right": g.right_raw, "start": g.start_codon}

    rows = []
    for i, g in enumerate(genes):
        sd = has_sd(g)
        rows.append([i, g.num, g.name, g.product, g.strand, g.left_raw, g.right_raw, g.left, g.right,
                     g.length, g.aa_len, g.start_codon, g.stop_codon, g.group,
                     round(gc_percent(g.seq), 1), g.source, 1 if g.pseudo else 0,
                     -1 if sd is None else int(sd), g.protein_id, g.old_locus, g.locus, gene_key(g)])
    return {
        "files": [{"name": os.path.basename(p), "type": t} for p, t in kinds.items()],
        "organism": org,
        "accession": genome[0][0].split()[0] if genome else "",
        "genome_len": glen,
        "genome_gc": round(gc_percent(gsum), 2) if gsum else None,
        "total": st["total"], "groups": st["groups"], "codons": st["codons"], "stops": st["stops"],
        "strand": st["strand"], "per_group": st["per_group"],
        "largest": gbrief(st["largest"]) if "largest" in st else None,
        "smallest": gbrief(st["smallest"]) if "smallest" in st else None,
        "mean_len": round(st.get("mean_len", 0), 1), "coding_gc": round(st["coding_gc"], 2),
        "gc3": round(st["gc3"], 2), "coding_pct": round(st.get("coding_pct", 0), 2),
        "genes_per_kb": round(st.get("genes_per_kb", 0), 3), "overlaps": st["overlaps"],
        "sources": srcs, "pseudo": sum(1 for g in genes if g.pseudo),
        "bins": length_bins(genes),
        "sd": sd_stats(genes),
        "logo": {"Standard": upstream_logo(genes, "Standard"), "Alternative": upstream_logo(genes, "Alternative")},
        "codon_rows": codon_group_stats(genes),
        "tracks": genome_tracks(genome),
        "genes": rows,
    }


# ---------- command line ----------

def run_cli(args):
    ap = argparse.ArgumentParser(description="Separate GeneMark ORFs by start codon")
    ap.add_argument("files", nargs="+", help="GeneMark output (gene nucleotide fasta, LST or GFF) and optionally the genome fasta")
    ap.add_argument("-o", "--out", default="results", help="output folder")
    a = ap.parse_args(args)
    genes, genome, glen, kinds = load_files(a.files)
    if not genes:
        print("No genes found. Give the GeneMark nucleotide output, or LST/GFF together with the genome fasta.")
        return 1
    if not any(g.seq for g in genes):
        print("Only coordinates found, add the genome fasta file too so start codons can be read.")
        return 1
    st = analyse(genes, glen)
    folder, made = save_results(genes, st, kinds, a.out, organism_name(genome, kinds))
    print(report_text(st, genes, kinds))
    print("Saved in: " + folder)
    for p in made:
        print("  " + p)
    return 0


# ---------- app (local web interface) ----------

def find_project_files(base):
    found = []
    skip = ("4. results", "3. program", "orf_sorter_results", "__pycache__", os.sep + "app", os.sep + "output", "structure_cache", os.sep + "python")
    for root, dirs, files in os.walk(base):
        rel = root[len(base):].lower()
        if any(s in rel for s in skip) or re.search(r"(^|[\\/ ._(-])old([\\/ )._-]|$)", rel):
            continue
        if root[len(base):].count(os.sep) > 2:
            continue
        for f in files:
            if f.lower().endswith((".fasta", ".fa", ".fna", ".fnn", ".lst", ".gff", ".gff3", ".gtf", ".txt", ".out")):
                p = os.path.join(root, f)
                try:
                    t = detect_type(p)
                except Exception:
                    continue
                if t != "unknown":
                    found.append((p, t))
    return found


PROXY_HOSTS = ("rest.uniprot.org", "alphafold.ebi.ac.uk", "files.rcsb.org", "api.esmatlas.com")


def proxy_fetch(url, body=None):
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError
    from urllib.parse import urlparse as _up
    if _up(url).hostname not in PROXY_HOSTS:
        return 403, b"host not allowed", "text/plain"
    hd = {"User-Agent": "ORF-Sorter/1.0 (student project)"}
    if body:
        hd["Content-Type"] = "text/plain"
    req = Request(url, data=body or None, headers=hd)
    try:
        with urlopen(req, timeout=90) as r:
            return r.status, r.read(), r.headers.get("Content-Type", "text/plain")
    except HTTPError as e:
        try:
            data = e.read()
        except Exception:
            data = b""
        return e.code, data, "text/plain"
    except Exception as e:
        if "timed out" in str(e).lower():
            return 504, b"timed out", "text/plain"
        # 599 = could not reach the internet at all
        return 599, str(e).encode(), "text/plain"


# ---------- 3D structures (downloaded and saved by the app) ----------

class Offline(Exception):
    pass


import threading as _th
ESM_SLOTS = _th.Semaphore(2)


HOST_SLOTS = {"alphafold.ebi.ac.uk": _th.Semaphore(3), "rest.uniprot.org": _th.Semaphore(4),
              "files.rcsb.org": _th.Semaphore(4), "api.esmatlas.com": _th.Semaphore(2)}
HOST_WAIT = {}


def _get(url, body=None):
    # the structure sites limit how fast one computer may download, so go a few at a time
    # and when a site says "too many requests" everyone waits and then carries on
    from urllib.parse import urlparse as _up
    host = _up(url).hostname
    slot = HOST_SLOTS.get(host) or _th.Semaphore(4)
    pause = 5
    for attempt in range(8):
        w = HOST_WAIT.get(host, 0) - time.time()
        if w > 0:
            time.sleep(w)
        with slot:
            code, data, ct = proxy_fetch(url, body)
        if code == 599:
            raise Offline(data.decode("utf-8", "ignore"))
        if code in (429, 500, 502, 503, 504):
            HOST_WAIT[host] = max(HOST_WAIT.get(host, 0), time.time() + pause)
            pause = min(pause * 2, 60)
            continue
        return code, data
    raise RuntimeError("%s kept saying it is busy (%d)" % (host, code))


def _json(url):
    import json as _j
    code, data = _get(url)
    if code != 200:
        return None
    try:
        return _j.loads(data)
    except ValueError:
        return None


def strip_pdb(text):
    # keep only what the viewer needs: atoms (no water), secondary structure, first model
    out = []
    seen = False
    for line in text.splitlines():
        rec = line[:6]
        if rec.startswith("MODEL"):
            if seen:
                break
            seen = True
            continue
        if rec.startswith("ENDMDL"):
            break
        if rec in ("ATOM  ", "HETATM"):
            if line[17:20] in ("HOH", "WAT", "DOD"):
                continue
            out.append(line.rstrip())
        elif rec in ("HELIX ", "SHEET ", "TER   ", "CRYST1"):
            out.append(line.rstrip())
    out.append("END")
    return "\n".join(out) + "\n"


def _pdb_list(entry, L):
    res = []
    for c in entry.get("uniProtKBCrossReferences", []):
        if c.get("database") != "PDB":
            continue
        p = {x["key"]: x["value"] for x in c.get("properties", [])}
        cov, ch = 0, []
        for seg in (p.get("Chains") or "").split(","):
            m = re.match(r"^([^=]+)=(\d+)-(\d+)", seg.strip())
            if m:
                ch += m.group(1).split("/")
                cov = max(cov, (int(m.group(3)) - int(m.group(2)) + 1) / max(1, L))
        try:
            r = float((p.get("Resolution") or "9").split()[0])
        except ValueError:
            r = 9
        if cov >= 0.6 and p.get("Method") != "EM":
            res.append({"id": c["id"], "method": p.get("Method", ""), "res": r, "cov": round(cov * 100), "chains": sorted(set(ch))})
    res.sort(key=lambda x: (-x["cov"], x["res"]))
    return res[:2]


def lookup_uniprot(g, prot, organism):
    from urllib.parse import quote
    cands = []
    upi = None
    if g.protein_id:
        u = _json("https://rest.uniprot.org/uniparc/search?format=json&size=1&query=" + quote("dbid:" + g.protein_id.split(".")[0]))
        upi = u and u.get("results") and u["results"][0].get("uniParcId")
    elif prot:
        # no protein ID in the file, so find the protein in UniParc by its exact sequence
        import hashlib
        md5 = hashlib.md5(prot.encode()).hexdigest().upper()
        u = _json("https://rest.uniprot.org/uniparc/search?format=json&size=1&query=" + quote("checksum:" + md5))
        upi = u and u.get("results") and u["results"][0].get("uniParcId")
    if upi:
        d = _json("https://rest.uniprot.org/uniparc/%s/databases?format=json&size=500" % upi) or {}
        kb = [c for c in d.get("results", []) if c.get("database", "").startswith("UniProtKB") and c.get("active")]
        kb.sort(key=lambda c: "Swiss" not in c["database"])
        cands = [c["id"] for c in kb][:12]
    best, similar = None, False
    if cands:
        q = " OR ".join("accession:" + a for a in cands)
        j = _json("https://rest.uniprot.org/uniprotkb/search?format=json&size=12&fields=accession,xref_pdb,length,reviewed&query=" + quote(q)) or {}
        rs = j.get("results", [])
        rs.sort(key=lambda e: (-len(_pdb_list(e, e.get("sequence", {}).get("length", 1))), "Swiss" not in e.get("entryType", "")))
        best = rs[0] if rs else None
    nm = g.name or ""
    if nm and "_" not in nm and not re.match(r"^[A-Z]{2,}\d", nm) and organism and not (best and _pdb_list(best, best.get("sequence", {}).get("length", 1))):
        sp = " ".join(organism.split()[:2])
        j = _json("https://rest.uniprot.org/uniprotkb/search?format=json&size=5&fields=accession,xref_pdb,length,reviewed&query="
                  + quote('gene_exact:%s AND organism_name:"%s" AND reviewed:true' % (nm, sp))) or {}
        rs = j.get("results", [])
        rs.sort(key=lambda e: -len(_pdb_list(e, e.get("sequence", {}).get("length", 1))))
        if rs and (_pdb_list(rs[0], rs[0].get("sequence", {}).get("length", 1)) or not best):
            similar = rs[0]["primaryAccession"] not in cands
            best = rs[0]
    if not best:
        return None
    return {"acc": best["primaryAccession"], "similar": similar, "why": "same gene name" if similar else "",
            "pdb": _pdb_list(best, best.get("sequence", {}).get("length", len(prot)))}


def find_structure(g, mp, organism):
    prot = re.sub(r"[^ACDEFGHIKLMNPQRSTVWY]", "", translate(g.seq))
    if g.pseudo:
        return {"none": True, "reason": "This is a pseudogene, so it does not make a working protein."}
    if not mp:
        mp = lookup_uniprot(g, prot, organism)
    if mp:
        for p in mp.get("pdb") or []:
            code, data = _get("https://files.rcsb.org/download/%s.pdb" % p["id"])
            if code == 200 and len(data) < 12e6:
                return {"source": "pdb", "id": p["id"], "acc": mp["acc"], "similar": mp.get("similar"), "why": mp.get("why", ""),
                        "chains": p["chains"], "method": p["method"], "res": p["res"], "cov": p["cov"],
                        "url": "https://www.rcsb.org/structure/" + p["id"], "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
        acc = mp["acc"]
        code, data = _get("https://alphafold.ebi.ac.uk/files/AF-%s-F1-model_v6.pdb" % acc)
        if code != 200:
            a = _json("https://alphafold.ebi.ac.uk/api/prediction/" + acc)
            if a and isinstance(a, list) and a[0].get("pdbUrl"):
                code, data = _get(a[0]["pdbUrl"])
        if code == 200:
            return {"source": "alphafold", "id": "AF-%s-F1" % acc, "acc": acc, "similar": mp.get("similar"), "why": mp.get("why", ""),
                    "url": "https://alphafold.ebi.ac.uk/entry/" + acc, "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
    if len(prot) < 16:
        return {"none": True, "reason": "The protein is too short to fold into a 3D structure."}
    if len(prot) > 400:
        return {"none": True, "acc": mp and mp.get("acc"),
                "reason": "This protein is %d aa long. No experimental or AlphaFold structure exists for it, and ESMFold predicts proteins up to 400 aa." % len(prot)}
    with ESM_SLOTS:
        code, data = _get("https://api.esmatlas.com/foldSequence/v1/pdb/", prot.encode())
    if code == 200 and (b"\nATOM" in data[:4000] or data.startswith(b"ATOM")):
        return {"source": "esmfold", "id": "ESMFold", "acc": mp and mp.get("acc"), "url": "https://esmatlas.com/resources?action=fold",
                "pdb": strip_pdb(data.decode("utf-8", "ignore"))}
    raise RuntimeError("ESMFold returned %s" % code)


def plddt_mean(pdb):
    vals = []
    for line in pdb.splitlines():
        if line.startswith("ATOM") and line[12:16].strip() == "CA":
            try:
                vals.append(float(line[60:66]))
            except ValueError:
                pass
    if not vals:
        return None, 1
    scale = 100 if max(vals) <= 1.0001 else 1
    return round(sum(vals) / len(vals) * scale, 1), scale


class StructureStore:
    def __init__(self, folder, map_file):
        import threading
        self.folder = folder
        self.map = {}
        try:
            import json as _j
            with open(map_file, encoding="utf-8") as f:
                self.map = _j.load(f).get("genes", {})
        except Exception:
            pass
        self.lock = threading.Lock()
        self.job = {"total": 0, "done": 0, "saved": 0, "none": 0, "failed": 0, "running": False, "offline": False}
        self.queue = []
        self.genes = []
        self.organism = ""
        self.gen = 0
        self.inflight = {}
        self.tries = {}
        self.keeper = False
        # "online": a structure is fetched when its gene is opened. "offline": all of them download in the background
        self.mode = lambda: "online"
        threading.Thread(target=self.tidy, daemon=True).start()

    def tidy(self):
        # old picture files from earlier versions are big pngs, the new ones are small webp
        if not os.path.isdir(self.folder):
            return
        import json as _j
        for f in os.listdir(self.folder):
            p = os.path.join(self.folder, f)
            if f.endswith((".png", ".part", ".t3.webp", ".t4.webp")):
                try:
                    os.remove(p)
                except OSError:
                    pass
            elif f.endswith(".json") and not f.endswith(".meta.json"):
                # files from the first version kept the whole structure as text, shrink them
                try:
                    with open(p, encoding="utf-8") as fh:
                        m = _j.load(fh)
                    k = f[:-5]
                    if m.get("pdb"):
                        m["pdb"] = strip_pdb(m["pdb"])
                    self.save(k, m)
                except Exception:
                    pass

    def keep_trying(self):
        # anything that failed is tried again every few minutes while the app is open
        import time as _t
        while True:
            _t.sleep(240)
            with self.lock:
                busy = self.job["running"]
                genes, org = self.genes, self.organism
            if self.mode() == "offline" and not busy and genes and any(g.seq and not self.has(gene_key(g)) for g in genes):
                self.start(genes, org)

    def path(self, key, ext):
        return os.path.join(self.folder, re.sub(r"[^A-Za-z0-9_.-]", "_", key)[:80] + ext)

    def has(self, key):
        return os.path.isfile(self.path(key, ".meta.json")) or os.path.isfile(self.path(key, ".json"))

    def load(self, key):
        import json as _j
        import gzip
        p = self.path(key, ".meta.json")
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as f:
                m = _j.load(f)
            gz = self.path(key, ".pdb.gz")
            if os.path.isfile(gz):
                with gzip.open(gz, "rt", encoding="utf-8") as f:
                    m["pdb"] = f.read()
            m["thumb"] = os.path.isfile(self.path(key, ".t5.webp"))
            return m
        p = self.path(key, ".json")
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as f:
                m = _j.load(f)
            if m.get("pdb"):
                m["pdb"] = strip_pdb(m["pdb"])
            m["thumb"] = os.path.isfile(self.path(key, ".t5.webp"))
            return m
        return None

    def save(self, key, m):
        import json as _j
        import gzip
        os.makedirs(self.folder, exist_ok=True)
        m = dict(m)
        pdb = m.pop("pdb", None)
        m.pop("thumb", None)
        if pdb:
            if m.get("source") != "pdb" and m.get("plddt") is None:
                m["plddt"], m["scale"] = plddt_mean(pdb)
            elif m.get("source") != "pdb":
                m["scale"] = plddt_mean(pdb)[1]
            # write to a temp file first, then swap it in, so a half written file is never read
            tmp = self.path(key, ".pdb.gz.part")
            with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as f:
                f.write(pdb)
            os.replace(tmp, self.path(key, ".pdb.gz"))
        m["key"] = key
        tmp = self.path(key, ".meta.part")
        with open(tmp, "w", encoding="utf-8") as f:
            _j.dump(m, f)
        os.replace(tmp, self.path(key, ".meta.json"))
        old = self.path(key, ".json")
        if os.path.isfile(old):
            try:
                os.remove(old)
            except OSError:
                pass

    def log(self, key, err):
        try:
            with open(os.path.join(self.folder, "_download_problems.txt"), "a", encoding="utf-8") as f:
                f.write("%s  %s  %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), key, err))
        except OSError:
            pass

    def fetch(self, g):
        # one download per gene at a time; if the background job is already on it, wait for that
        import threading
        key = gene_key(g)
        with self.lock:
            ev = self.inflight.get(key)
            mine = ev is None
            if mine:
                ev = self.inflight[key] = threading.Event()
        if not mine:
            ev.wait(120)
            m = self.load(key)
            if m:
                return m
            raise RuntimeError("download did not finish")
        try:
            last = None
            for attempt in range(4):
                try:
                    m = find_structure(g, self.map.get(g.protein_id), self.organism)
                    self.save(key, m)
                    return m
                except Offline:
                    raise
                except Exception as e:
                    last = e
                    time.sleep(1.5 * (attempt + 1))
            self.log(key, last)
            raise last
        finally:
            with self.lock:
                self.inflight.pop(key, None)
            ev.set()

    def resolve(self, g):
        key = gene_key(g)
        m = self.load(key)
        if m:
            return m
        self.fetch(g)
        return self.load(key)

    def start(self, genes, organism, priority=None):
        import threading
        if self.mode() != "offline":
            with self.lock:
                self.gen += 1
                self.genes, self.organism, self.queue = genes, organism, []
                have = sum(1 for g in genes if g.seq and self.has(gene_key(g)))
                self.job.update(total=len(genes), done=have, saved=0, none=0, failed=0, offline=False, running=False)
            return
        with self.lock:
            self.gen += 1
            self.genes = genes
            self.organism = organism
            todo = [g for g in genes if g.seq and not self.has(gene_key(g))]
            todo.sort(key=lambda g: (g.pseudo, g.group != "Alternative", g.protein_id not in self.map, g.length > 1200))
            self.queue = todo
            self.job.update(total=len(genes), done=len(genes) - len(todo), saved=0, none=0, failed=0, offline=False, running=bool(todo))
            gen = self.gen
            self.tries = {}
        for _ in range(8):
            threading.Thread(target=self._worker, args=(gen,), daemon=True).start()
        if not self.keeper:
            self.keeper = True
            threading.Thread(target=self.keep_trying, daemon=True).start()

    def stop(self):
        with self.lock:
            self.gen += 1
            self.queue = []
            self.job["running"] = False

    def size(self):
        n = b = 0
        if os.path.isdir(self.folder):
            for f in os.listdir(self.folder):
                try:
                    b += os.path.getsize(os.path.join(self.folder, f))
                except OSError:
                    pass
                if f.endswith(".meta.json") or (f.endswith(".json") and not f.endswith(".meta.json")):
                    n += 1
        return n, b

    def clear(self):
        self.stop()
        if os.path.isdir(self.folder):
            for f in os.listdir(self.folder):
                try:
                    os.remove(os.path.join(self.folder, f))
                except OSError:
                    pass

    def bump(self, g):
        with self.lock:
            if g in self.queue:
                self.queue.remove(g)
                self.queue.insert(0, g)

    def _worker(self, gen):
        import time as _t
        tries = self.tries
        while True:
            with self.lock:
                if gen != self.gen or not self.queue:
                    if gen == self.gen and not self.queue:
                        self.job["running"] = False
                    return
                g = self.queue.pop(0)
            key = gene_key(g)
            try:
                if not self.has(key):
                    m = self.fetch(g)
                    with self.lock:
                        self.job["none" if m.get("none") else "saved"] += 1
                with self.lock:
                    self.job["done"] += 1
                    self.job["offline"] = False
            except Offline:
                with self.lock:
                    self.job["offline"] = True
                    self.queue.append(g)
                _t.sleep(20)
            except Exception:
                tries[key] = tries.get(key, 0) + 1
                with self.lock:
                    if tries[key] < 3:
                        self.queue.append(g)
                    else:
                        self.job["failed"] += 1
                        self.job["done"] += 1
                _t.sleep(2)

    def needs_thumbs(self, limit=24):
        out = []
        if not os.path.isdir(self.folder):
            return out
        for f in os.listdir(self.folder):
            if f.endswith(".pdb.gz"):
                k = f[:-7]
            elif f.endswith(".json") and not f.endswith(".meta.json") and os.path.getsize(os.path.join(self.folder, f)) > 3000:
                k = f[:-5]
            else:
                continue
            if not os.path.isfile(os.path.join(self.folder, k + ".t5.webp")):
                out.append(k)
                if len(out) >= limit:
                    break
        return out

    def thumbs(self):
        if not os.path.isdir(self.folder):
            return []
        return [f[:-8] for f in os.listdir(self.folder) if f.endswith(".t5.webp")]


def gene_key(g):
    # files without protein IDs (GeneMark LST or gene FASTA) get a key from the protein itself,
    # so gene 5 of one genome never picks up the structure of gene 5 of another
    if g.protein_id:
        return g.protein_id
    k = getattr(g, "_key", None)
    if not k:
        import hashlib
        k = g._key = "seq_" + hashlib.md5(translate(g.seq).encode()).hexdigest()[:20]
    return k


def ensure_shortcut(here, desktop):
    # makes the Desktop icon with Windows' own shortcut tool, pointing straight at pythonw.exe
    if not sys.platform.startswith("win") or not desktop or not os.path.isdir(desktop):
        return
    import subprocess
    exe = sys.executable
    pw = os.path.join(os.path.dirname(exe), "pythonw.exe")
    if not os.path.isfile(pw):
        pw = exe
    lnk = os.path.join(desktop, "ORF Sorter.lnk")
    ico = os.path.join(here, "icons", "orf_sorter.ico")
    script = os.path.join(here, "orf_sorter.py")
    q = lambda x: x.replace("'", "''")
    ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut('%s');$s.TargetPath='%s';"
          "$s.Arguments='\"%s\"';$s.WorkingDirectory='%s';$s.IconLocation='%s,0';"
          "$s.Description='ORF Sorter by Yahya Automation';$s.WindowStyle=1;$s.Save()"
          % (q(lnk), q(pw), q(script), q(here), q(ico)))
    try:
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps],
                       creationflags=0x08000000, timeout=30, capture_output=True)
    except Exception:
        pass


def run_app(port=0, open_browser=True):
    import json
    import threading
    import tempfile
    import webbrowser
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from urllib.parse import urlparse, parse_qs

    here = os.path.dirname(os.path.abspath(__file__))
    project = os.path.dirname(here)
    ui_file = os.path.join(here, "orf_sorter_ui.html")
    S = {"genes": [], "genome": [], "kinds": {}, "glen": 0, "st": None}
    cache_dir = os.path.join(here, "structure_cache")
    settings_file = os.path.join(here, "orf_sorter_settings.json")
    store = StructureStore(cache_dir, os.path.join(here, "structure_map.json"))
    # installed with the Windows setup: the app lives in AppData, so it is not offered as a place for files
    installed = os.path.isfile(os.path.join(project, "installed.txt"))

    def load_settings():
        try:
            with open(settings_file, encoding="utf-8") as f:
                d = json.load(f)
        except Exception:
            return {}
        # if the whole app folder was moved, find Input / Output next to it again
        changed = False
        for k, name in (("input_folder", "Input"), ("output_folder", "Output")):
            old = d.get(k)
            if old and not os.path.isdir(old):
                for base in (os.path.dirname(project), project):
                    p = os.path.join(base, name)
                    if os.path.isdir(p):
                        d[k] = p
                        changed = True
                        break
        if changed:
            try:
                save_settings(d)
            except Exception:
                pass
        return d

    store.mode = lambda: "offline" if load_settings().get("structures") == "offline" else "online"

    def save_settings(d):
        with open(settings_file, "w", encoding="utf-8") as f:
            json.dump(d, f, indent=2)

    def common_places():
        home = os.path.expanduser("~")
        desk = [os.path.join(home, "Desktop")]
        for k in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial"):
            if os.environ.get(k):
                desk.insert(0, os.path.join(os.environ[k], "Desktop"))
        desk.insert(0, os.path.join(home, "OneDrive", "Desktop"))
        d = next((p for p in desk if os.path.isdir(p)), None)
        places = []
        for label, base in (("Desktop", d), ("Documents", os.path.join(home, "Documents")),
                            ("Downloads", os.path.join(home, "Downloads")), ("App folder", None if installed else project)):
            if base and os.path.isdir(base):
                places.append({"label": label, "path": base})
        out = {"desktop": d, "places": places, "input": [], "output": []}
        for kind, names in (("input", ("Input", "ORF Sorter Input", "Input Sequences")), ("output", ("Output", "ORF Sorter Output", "Results"))):
            seen = set()
            for pl in places:
                for n in names:
                    p = os.path.join(pl["path"], n)
                    if os.path.isdir(p) and p not in seen:
                        seen.add(p)
                        out[kind].append({"label": n + " on " + pl["label"], "path": p, "exists": True,
                                          "files": len(folder_files(p)) if kind == "input" else None})
            if d:
                p = os.path.join(d, names[0])
                if p not in seen:
                    out[kind].append({"label": "New \u201c%s\u201d folder on Desktop" % names[0], "path": p, "exists": False})
        return out

    def folder_files(folder):
        out = []
        for root, dirs, files in os.walk(folder):
            if root[len(folder):].count(os.sep) > 1:
                continue
            for f in sorted(files):
                p = os.path.join(root, f)
                try:
                    t = detect_type(p)
                except Exception:
                    continue
                if t != "unknown":
                    out.append({"name": os.path.relpath(p, folder), "type": t, "path": p,
                                "size": os.path.getsize(p)})
        return out
    life = {"last": None}

    def ckey(k):
        return re.sub(r"[^A-Za-z0-9_.-]", "_", k)[:80]

    memo = {}

    def analyse_paths(paths, kinds_names=None):
        # the same files (same size and date) give the same result, so reuse it
        try:
            sig = tuple(sorted((os.path.abspath(x), os.path.getsize(x), int(os.path.getmtime(x))) for x in paths)) if not kinds_names else None
        except OSError:
            sig = None
        if sig and sig in memo:
            S.update(memo[sig][0])
            p = memo[sig][1]
            store.start(S["genes"], p.get("organism") or "")
            try:
                p["hist_id"] = add_history(paths, kinds_names, p)
            except Exception:
                pass
            return p
        genes, genome, glen, kinds = load_files(paths)
        if kinds_names:
            kinds = {kinds_names.get(p, p): t for p, t in kinds.items()}
        if not genes:
            return {"error": "No genes were found in these files. Use GeneMark's gene nucleotide output, or the LST/GFF file together with the genome FASTA."}
        if not any(g.seq for g in genes):
            return {"error": "These files only have gene positions. Add the genome FASTA as well so the start codons can be read."}
        S.update(genes=genes, genome=genome, kinds=kinds, glen=glen, st=analyse(genes, glen))
        p = payload(genes, genome, glen, kinds)
        if sig:
            if len(memo) >= 3:
                memo.pop(next(iter(memo)))
            memo[sig] = (dict(S), p)
        store.start(genes, p.get("organism") or "")
        try:
            p["hist_id"] = add_history(paths, kinds_names, p)
        except Exception:
            pass
        return p

    hist_file = os.path.join(here, "orf_sorter_history.json")
    hist_dir = os.path.join(here, "history_files")

    def read_history():
        try:
            with open(hist_file, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []

    def add_history(paths, names, p):
        import shutil
        h = read_history()
        key = sorted(os.path.abspath(x) for x in paths)
        if names:
            # files that were dropped in are copied so they can be opened again later
            d = os.path.join(hist_dir, datetime.now().strftime("%Y%m%d_%H%M%S"))
            os.makedirs(d, exist_ok=True)
            kept = []
            for x in paths:
                t = os.path.join(d, os.path.basename(names.get(x, x)))
                shutil.copy(x, t)
                kept.append(t)
            key = sorted(kept)
        sig = sorted([os.path.basename(x), os.path.getsize(x)] for x in key)
        keep = []
        for e in h:
            if sorted(e.get("paths", [])) == key or e.get("sig") == sig:
                # same files opened again, so the old entry goes (and its saved copy if it has one)
                for x in e.get("paths", []):
                    dx = os.path.dirname(x)
                    if os.path.dirname(dx) == hist_dir and dx != os.path.dirname(key[0]):
                        shutil.rmtree(dx, ignore_errors=True)
                continue
            keep.append(e)
        g = p.get("groups", {})
        hid = datetime.now().strftime("%Y%m%d%H%M%S%f")[:17]
        keep.insert(0, {"id": hid, "when": datetime.now().strftime("%d %b %Y, %I:%M %p"),
                        "organism": p.get("organism") or "Genome", "total": p.get("total", 0), "std": g.get("Standard", 0),
                        "alt": g.get("Alternative", 0), "inc": g.get("Incomplete", 0), "paths": key, "sig": sig,
                        "names": [os.path.basename((names or {}).get(x, x)) for x in paths]})
        with open(hist_file, "w", encoding="utf-8") as f:
            json.dump(keep[:30], f, indent=1)
        life["hist"] = hid
        return hid

    def export(name):
        for rel, key, text in result_files(S["genes"], S["st"], S["kinds"], organism_name(S["genome"], S["kinds"])):
            if key == name:
                return rel.split("/")[-1], text
        return None, None

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def reply(self, code, body, ctype="application/json; charset=utf-8", fname=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body)
            if isinstance(body, str):
                body = body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            if fname:
                self.send_header("Content-Disposition", 'attachment; filename="%s"' % fname)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            u = urlparse(self.path)
            q = parse_qs(u.query)
            if u.path in ("/", "/index.html"):
                with open(ui_file, encoding="utf-8") as f:
                    return self.reply(200, f.read(), "text/html; charset=utf-8")
            if u.path == "/3Dmol-min.js":
                with open(os.path.join(here, "3Dmol-min.js"), "rb") as f:
                    return self.reply(200, f.read(), "application/javascript")
            if u.path == "/api/structure_map":
                p = os.path.join(here, "structure_map.json")
                if not os.path.isfile(p):
                    return self.reply(200, {"genes": {}})
                with open(p, "rb") as f:
                    return self.reply(200, f.read())
            if u.path == "/manifest.webmanifest":
                return self.reply(200, json.dumps({"name": "ORF Sorter", "short_name": "ORF Sorter", "display": "standalone",
                                                   "background_color": "#0B3D3A", "theme_color": "#0B3D3A", "start_url": "/",
                                                   "icons": [{"src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                                                             {"src": "/icons/ring-256.png", "sizes": "256x256", "type": "image/png"},
                                                             {"src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png"}]}).encode(),
                                  "application/manifest+json")
            if u.path.startswith("/icons/"):
                fn = os.path.basename(u.path)
                p = os.path.join(here, "icons", fn)
                if not os.path.isfile(p):
                    return self.reply(404, {"error": "no icon"})
                ct = "image/png" if fn.endswith(".png") else "image/x-icon"
                with open(p, "rb") as f:
                    return self.reply(200, f.read(), ct)
            if u.path == "/api/ping":
                life["last"] = time.time()
                return self.reply(200, {"ok": True})
            if u.path == "/api/cache":
                k = ckey(q.get("key", [""])[0])
                m = store.load(k) if k else None
                if not m:
                    return self.reply(404, {"error": "not cached"})
                return self.reply(200, m)
            if u.path == "/api/structure_now":
                i = int(q.get("i", ["-1"])[0])
                if not (0 <= i < len(S["genes"])):
                    return self.reply(404, {"error": "no gene"})
                try:
                    return self.reply(200, store.resolve(S["genes"][i]))
                except Offline:
                    return self.reply(599, {"error": "No internet connection"})
                except Exception as e:
                    return self.reply(502, {"error": str(e)})
            if u.path == "/api/history":
                h = read_history()
                for e in h:
                    e["ok"] = all(os.path.isfile(f) for f in e.get("paths", []))
                return self.reply(200, h)
            if u.path == "/api/prepare_status":
                with store.lock:
                    j = dict(store.job)
                j["pictures"] = len(store.thumbs())
                j["mode"] = store.mode()
                return self.reply(200, j)
            if u.path == "/api/cache_info":
                n, b = store.size()
                return self.reply(200, {"count": n, "bytes": b, "mode": store.mode()})
            if u.path == "/api/bump":
                for x in reversed(q.get("i", [""])[0].split(",")):
                    if x.isdigit() and int(x) < len(S["genes"]):
                        store.bump(S["genes"][int(x)])
                return self.reply(200, {"ok": True})
            if u.path == "/api/needs_thumbs":
                return self.reply(200, store.needs_thumbs())
            if u.path == "/api/cached_keys":
                return self.reply(200, store.thumbs())
            if u.path == "/api/thumb":
                p = os.path.join(cache_dir, ckey(q.get("key", [""])[0]) + ".t5.webp")
                if not os.path.isfile(p):
                    return self.reply(404, {"error": "no image"})
                with open(p, "rb") as f:
                    return self.reply(200, f.read(), "image/webp")
            if u.path == "/api/project":
                st = load_settings()
                folder = st.get("input_folder", "")
                if not folder or not os.path.isdir(folder):
                    return self.reply(200, {"needs_setup": True, "missing": folder, "project": project,
                                            "suggest": os.path.join(project, "Input Sequences")})
                return self.reply(200, {"folder": folder, "files": folder_files(folder)})
            if u.path == "/api/locations":
                return self.reply(200, common_places())
            if u.path == "/api/settings":
                st = load_settings()
                return self.reply(200, {"input_folder": st.get("input_folder", ""), "output_folder": st.get("output_folder", ""),
                                        "tour_done": bool(st.get("tour_done")), "installed": installed,
                                        "structures": "offline" if st.get("structures") == "offline" else "online",
                                        "input_ok": os.path.isdir(st.get("input_folder", "")),
                                        "output_ok": os.path.isdir(st.get("output_folder", ""))})
            if u.path == "/api/folders":
                p = q.get("path", [""])[0] or project
                if p == "drives":
                    import string
                    ds = [d + ":\\" for d in string.ascii_uppercase if os.path.isdir(d + ":\\")] or ["/"]
                    return self.reply(200, {"path": "", "parent": None, "dirs": [{"name": d, "path": d} for d in ds]})
                p = os.path.abspath(p)
                if not os.path.isdir(p):
                    return self.reply(404, {"error": "That folder does not exist."})
                try:
                    ds = sorted([d for d in os.listdir(p) if os.path.isdir(os.path.join(p, d)) and not d.startswith((".", "$"))], key=str.lower)
                except PermissionError:
                    ds = []
                par = os.path.dirname(p)
                return self.reply(200, {"path": p, "parent": par if par != p else "drives",
                                        "dirs": [{"name": d, "path": os.path.join(p, d)} for d in ds],
                                        "files": len(folder_files(p)) if len(ds) < 200 else None})
            if u.path == "/api/gene":
                i = int(q.get("i", ["0"])[0])
                if not (0 <= i < len(S["genes"])):
                    return self.reply(404, {"error": "no gene"})
                g = S["genes"][i]
                return self.reply(200, {"seq": g.seq, "protein": translate(g.seq), "upstream": getattr(g, "upstream", ""),
                                        "fasta": ">" + g.header() + "\n" + g.seq + "\n"})
            if u.path == "/api/motif":
                m = re.sub(r"[^ACGT]", "", q.get("m", [""])[0].upper())
                if len(m) < 3:
                    return self.reply(200, [])
                return self.reply(200, [i for i, g in enumerate(S["genes"]) if m in g.seq or m in g.upstream])
            if u.path == "/api/proxy":
                code, body, ct = proxy_fetch(q.get("url", [""])[0])
                return self.reply(code, body, ct or "text/plain")
            if u.path == "/api/download_all":
                import io
                import zipfile
                if not S["genes"]:
                    return self.reply(400, {"error": "Analyse some files first."})
                org = organism_name(S["genome"], S["kinds"])
                top = run_folder_name(org)
                # names=a,b,c only zips the files of one section of the Export page
                want = [x for x in q.get("names", [""])[0].split(",") if x]
                part = re.sub(r'[\\/:*?"<>|]', "", q.get("part", [""])[0]).strip()[:40]
                if part:
                    top = top + " - " + part
                buf = io.BytesIO()
                with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                    for rel, key, text in result_files(S["genes"], S["st"], S["kinds"], org):
                        if want and key not in want:
                            continue
                        z.writestr(top + "/" + (rel.split("/")[-1] if want else rel), text)
                return self.reply(200, buf.getvalue(), "application/zip", fname=top + ".zip")
            if u.path == "/api/download":
                fn, txt = export(q.get("name", [""])[0])
                if not fn:
                    return self.reply(404, {"error": "unknown file"})
                return self.reply(200, txt, "text/plain; charset=utf-8", fname=fn)
            self.reply(404, {"error": "not found"})

        def do_POST(self):
            u = urlparse(self.path)
            n = int(self.headers.get("Content-Length", 0))
            if n > 200 * 1024 * 1024:
                return self.reply(413, {"error": "too big"})
            raw = self.rfile.read(n)
            # only the app's own window may change things: a web page in a normal browser
            # tab can also send requests to 127.0.0.1, so check where the request comes from
            if not os.environ.get("ORF_WEB"):
                host = (self.headers.get("Host") or "").split(":")[0]
                origin = self.headers.get("Origin")
                if host not in ("127.0.0.1", "localhost") or (origin and origin != "http://" + self.headers.get("Host", "")):
                    return self.reply(403, {"error": "Not allowed."})
            if u.path == "/api/add_input":
                st = load_settings()
                folder = st.get("input_folder", "")
                if not folder or not os.path.isdir(folder):
                    return self.reply(400, {"error": "Set up the input folder first."})
                name = os.path.basename(parse_qs(u.query).get("name", [""])[0].replace("\\", "/")).strip()
                name = "".join(c for c in name if c not in '<>:"/\\|?*' and ord(c) >= 32).strip(" .")
                if not name:
                    return self.reply(400, {"error": "That file has no usable name."})
                base, ext = os.path.splitext(name)
                dst, k = os.path.join(folder, name), 2
                while os.path.exists(dst):
                    dst = os.path.join(folder, "%s (%d)%s" % (base, k, ext))
                    k += 1
                with open(dst, "wb") as f:
                    f.write(raw)
                return self.reply(200, {"name": os.path.basename(dst)})
            if u.path == "/api/proxy":
                code, body, ct = proxy_fetch(parse_qs(u.query).get("url", [""])[0], raw)
                return self.reply(code, body, ct or "text/plain")
            if u.path == "/api/bye":
                # the window is closing (or reloading, then a ping comes back straight away)
                life["bye"] = time.time()
                return self.reply(200, {"ok": True})
            data = json.loads(raw or b"{}")
            try:
                if u.path == "/api/history_open":
                    e = next((x for x in read_history() if x.get("id") == data.get("id")), None)
                    if not e:
                        return self.reply(404, {"error": "That analysis is no longer in the history."})
                    paths = [f for f in e["paths"] if os.path.isfile(f)]
                    if len(paths) < len(e["paths"]):
                        return self.reply(200, {"error": "Some files of this analysis were moved or deleted: " + ", ".join(os.path.basename(f) for f in e["paths"] if f not in paths)})
                    return self.reply(200, analyse_paths(paths))
                if u.path == "/api/history_delete":
                    if data.get("id") == life.get("hist") and S.get("genes"):
                        return self.reply(200, {"error": "This analysis is open right now, so it can't be removed."})
                    import shutil
                    for x in read_history():
                        if x.get("id") == data.get("id"):
                            for f in x.get("paths", []):
                                if os.path.dirname(os.path.dirname(f)) == hist_dir:
                                    shutil.rmtree(os.path.dirname(f), ignore_errors=True)
                    h = [x for x in read_history() if x.get("id") != data.get("id")]
                    with open(hist_file, "w", encoding="utf-8") as f:
                        json.dump(h, f, indent=1)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/analyze_project":
                    paths = [f for f in data.get("paths", []) if os.path.isfile(f)]
                    return self.reply(200, analyse_paths(paths))
                if u.path == "/api/analyze":
                    tmp = tempfile.mkdtemp(prefix="orfsorter_")
                    paths, names = [], {}
                    for k, f in enumerate(data.get("files", [])):
                        p = os.path.join(tmp, "%d_%s" % (k, os.path.basename(f["name"])))
                        with open(p, "w", encoding="utf-8") as fh:
                            fh.write(f["text"])
                        paths.append(p)
                        names[p] = f["name"]
                    return self.reply(200, analyse_paths(paths, names))
                if u.path == "/api/cache":
                    import base64
                    k = ckey(data.get("key", ""))
                    if not k:
                        return self.reply(400, {"error": "no key"})
                    os.makedirs(cache_dir, exist_ok=True)
                    png = data.pop("png", "")
                    if png.startswith(("data:image/webp;base64,", "data:image/png;base64,")):
                        with open(os.path.join(cache_dir, k + ".t5.webp"), "wb") as f:
                            f.write(base64.b64decode(png.split(",", 1)[1]))
                    if data.get("pdb") and not store.has(k):
                        store.save(k, data)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/setup":
                    import shutil
                    kind = "output" if data.get("kind") == "output" else "input"
                    folder = os.path.abspath(data.get("path", ""))
                    if data.get("create"):
                        try:
                            os.makedirs(folder, exist_ok=True)
                        except OSError as e:
                            return self.reply(400, {"error": "Could not create the folder: %s" % e})
                    if not os.path.isdir(folder):
                        return self.reply(400, {"error": "That folder does not exist."})
                    copied = []
                    if kind == "input" and data.get("copy"):
                        for p, t in find_project_files(project):
                            if p.startswith(folder + os.sep):
                                continue
                            dst = os.path.join(folder, os.path.basename(p))
                            if not os.path.exists(dst):
                                shutil.copy2(p, dst)
                                copied.append(os.path.basename(p))
                    st = load_settings()
                    st[kind + "_folder"] = folder
                    save_settings(st)
                    return self.reply(200, {"folder": folder, "kind": kind, "copied": copied})
                if u.path == "/api/tour_done":
                    st = load_settings()
                    st["tour_done"] = True
                    save_settings(st)
                    return self.reply(200, {"ok": True})
                if u.path == "/api/prefs":
                    st = load_settings()
                    if data.get("structures") in ("online", "offline"):
                        st["structures"] = data["structures"]
                        save_settings(st)
                        if st["structures"] == "offline":
                            if S["genes"]:
                                store.start(S["genes"], organism_name(S["genome"], S["kinds"]) or "")
                        else:
                            store.stop()
                    return self.reply(200, {"ok": True, "structures": st.get("structures", "online")})
                if u.path == "/api/cache_clear":
                    store.clear()
                    if S["genes"]:
                        store.start(S["genes"], organism_name(S["genome"], S["kinds"]) or "")
                    return self.reply(200, {"ok": True})
                if u.path == "/api/open_folder":
                    folder = load_settings().get(("output" if data.get("kind") == "output" else "input") + "_folder", "")
                    sub = os.path.abspath(data.get("path") or "")
                    if folder and sub.startswith(os.path.abspath(folder)) and os.path.isdir(sub):
                        folder = sub
                    if os.path.isdir(folder):
                        import subprocess
                        if sys.platform.startswith("win"):
                            os.startfile(folder)
                        elif sys.platform == "darwin":
                            subprocess.Popen(["open", folder])
                        else:
                            subprocess.Popen(["xdg-open", folder])
                    return self.reply(200, {"ok": True})
                if u.path == "/api/subset":
                    ids = [i for i in data.get("ids", []) if 0 <= i < len(S["genes"])]
                    return self.reply(200, fasta_text([S["genes"][i] for i in ids]), "text/plain; charset=utf-8")
                if u.path == "/api/save":
                    if not S["genes"]:
                        return self.reply(400, {"error": "Analyse some files first."})
                    out = data.get("folder") or load_settings().get("output_folder") or os.path.join(project, "4. Results")
                    os.makedirs(out, exist_ok=True)
                    folder, made = save_results(S["genes"], S["st"], S["kinds"], out, organism_name(S["genome"], S["kinds"]))
                    return self.reply(200, {"folder": folder, "name": os.path.basename(folder), "files": [os.path.relpath(m, folder) for m in made]})
            except Exception as e:
                return self.reply(500, {"error": str(e)})
            self.reply(404, {"error": "not found"})

    # the website runs this same file in the browser and only needs the request handler
    if os.environ.get("ORF_WEB"):
        return Handler, S, store
    srv = None
    if not port:
        try:
            class OnePort(ThreadingHTTPServer):
                # on Windows reuse_address lets two apps share a port, so turn it off here
                allow_reuse_address = False
            srv = OnePort(("127.0.0.1", 47310), Handler)
        except OSError:
            srv = None
    if srv is None:
        srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    url = "http://127.0.0.1:%d/" % srv.server_address[1]
    print("ORF Sorter is running at " + url)
    print("Closing the ORF Sorter window stops the app.")

    def watchdog():
        # app window sends a ping every few seconds, stop when it is closed
        started = time.time()
        while True:
            time.sleep(1)
            now = time.time()
            bye = life.get("bye")
            if bye and (life["last"] or 0) <= bye and now - bye > 4:
                os._exit(0)
            # a minimised window only pings about once a minute, so allow for that
            if life["last"] and now - life["last"] > 150:
                os._exit(0)
            if not life["last"] and time.time() - started > 180:
                os._exit(0)

    if open_browser:
        threading.Thread(target=watchdog, daemon=True).start()
        if not installed:
            threading.Thread(target=lambda: ensure_shortcut(here, common_places().get("desktop")), daemon=True).start()
        threading.Timer(0.4, lambda: open_window(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


CHROMIUM = ("msedge.exe", "chrome.exe", "brave.exe", "vivaldi.exe", "chromium.exe")


def default_browser():
    # the user's default browser on Windows, but only if it can open app windows (Chromium based)
    try:
        import winreg
        k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice")
        prog = winreg.QueryValueEx(k, "ProgId")[0]
        k = winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, prog + r"\shell\open\command")
        cmd = winreg.QueryValueEx(k, "")[0]
    except Exception:
        return None
    m = re.match(r'\s*"([^"]+)"', cmd) or re.match(r"\s*(\S+)", cmd)
    exe = m and m.group(1)
    if exe and os.path.basename(exe).lower() in CHROMIUM and os.path.isfile(exe):
        return exe
    return None


def open_window(url):
    import subprocess
    import webbrowser
    # open as its own app window (no tabs or address bar). Edge comes with every Windows 10
    # and 11, so use it first and the app looks the same on every PC, then any other
    # Chromium browser (default one, Chrome)
    pf = [os.environ.get(k, "") for k in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")]
    cands = []
    for base in pf:
        if base:
            cands.append(os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"))
    d = default_browser()
    if d:
        cands.append(d)
    for base in pf:
        if base:
            cands.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    cands += ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
    for exe in cands:
        if exe and os.path.isfile(exe):
            # each browser gets its own window profile, they can't share one folder
            name = os.path.basename(exe).lower().replace(".exe", "")
            profile = os.path.join(os.path.expanduser("~"), ".orf_sorter_window" + ("" if name == "msedge" else "_" + name))
            # the window profile remembers the last window size, which beats --start-maximized, so forget it
            try:
                import json as _j
                pf_file = os.path.join(profile, "Default", "Preferences")
                with open(pf_file, encoding="utf-8") as f:
                    pr = _j.load(f)
                br = pr.get("browser", {})
                if br.pop("window_placement", None) is not None or br.pop("app_window_placement", None) is not None:
                    with open(pf_file, "w", encoding="utf-8") as f:
                        _j.dump(pr, f)
            except Exception:
                pass
            try:
                subprocess.Popen([exe, "--app=" + url, "--start-maximized", "--user-data-dir=" + profile,
                                  "--no-first-run", "--no-default-browser-check", "--disable-background-mode"])
                return
            except Exception:
                pass
    webbrowser.open(url)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and (a[0] in ("-h", "--help") or "-o" in a or "--cli" in a):
        sys.exit(run_cli([x for x in a if x != "--cli"]))
    port = 0
    if "--port" in a:
        port = int(a[a.index("--port") + 1])
    run_app(port, open_browser="--no-browser" not in a)
