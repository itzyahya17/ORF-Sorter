"""Command line entry for ORF Sorter."""
import argparse
import os
import re
import sys

from core.export import organism_name, report_text, save_results
from core.io import detect_type, load_files
from core.analysis import analyse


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
