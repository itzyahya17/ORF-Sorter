"""Sequence helpers."""
from core.constants import STANDARD, ALTERNATIVE, CODON_AA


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
