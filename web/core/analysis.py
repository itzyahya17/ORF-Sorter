"""Counts, motifs, tracks and UI payloads."""
import csv
import io
import os

from core.constants import STANDARD, ALTERNATIVE, STOPS, AA_NAME, SD_MOTIFS
from core.sequence import gc_percent, revcomp, translate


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
    # Late imports avoid cycles with core.export / core.structures
    from core.export import organism_name
    from core.structures import gene_key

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
