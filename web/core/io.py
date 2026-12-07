"""File readers for GeneMark / GFF / FASTA."""
import re

from core.constants import STANDARD  # noqa: F401  kept for clarity
from core.gene import Gene
from core.sequence import revcomp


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
        # Prodigal: partial=10 means cut at the left end, 01 at the right end
        pt = at.get("partial", "")
        if len(pt) == 2 and pt in ("10", "01", "11"):
            five_cut = pt[0] == "1" if strand == "+" else pt[1] == "1"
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
