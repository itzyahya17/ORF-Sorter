"""Codon and amino acid constants."""

STANDARD = "ATG"
ALTERNATIVE = ["GTG", "TTG", "CTG", "ATT", "ATC", "ATA"]
STOPS = ["TAA", "TAG", "TGA"]
SD_MOTIFS = ("GGAG", "GAGG", "AGGA", "GGAGG", "AGGAG")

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
