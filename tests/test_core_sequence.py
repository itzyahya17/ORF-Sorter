from core.sequence import revcomp, gc_percent, translate


def test_revcomp():
    assert revcomp("ATGC") == "GCAT"
    assert revcomp("A") == "T"


def test_gc_percent():
    assert gc_percent("ATGC") == 50.0
    assert gc_percent("") == 0.0


def test_translate_atg():
    assert translate("ATGGGGTAA") == "MG"


def test_translate_alternative_start_as_met():
    assert translate("GTGGGGTAA") == "MG"
