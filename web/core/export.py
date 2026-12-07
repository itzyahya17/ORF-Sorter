"""Write result folders and reports."""
import csv
import os
import re
from datetime import datetime

from core.constants import STANDARD, ALTERNATIVE, AA_NAME
from core.sequence import translate
from core.analysis import analyse, fasta_text, csv_text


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
