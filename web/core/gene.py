"""Gene model."""
from core.constants import STANDARD, ALTERNATIVE, STOPS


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
