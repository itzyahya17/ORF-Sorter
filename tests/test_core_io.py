from pathlib import Path

from core.analysis import analyse
from core.io import detect_type, load_files

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "sample_data"
GFF = SAMPLE / "NZ_CP154657.1_GeneMarkS-2+_annotation (NCBI PGAP).gff3"
FA = SAMPLE / "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta"


def test_detect_types():
    assert detect_type(str(GFF)) == "gff"
    assert detect_type(str(FA)) == "genome_fasta"


def test_load_sample_genome():
    genes, genome, glen, kinds = load_files([str(GFF), str(FA)])
    assert len(genes) > 1000
    assert glen > 1_000_000
    st = analyse(genes, glen)
    assert st["groups"]["Standard"] > 0
    assert st["groups"]["Alternative"] > 0
    assert genes[0].seq
