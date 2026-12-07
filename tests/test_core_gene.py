from core.gene import Gene


def test_standard_group():
    g = Gene("1", "+", "1", "9", "", "ATGGGGTAA")
    assert g.start_codon == "ATG"
    assert g.group == "Standard"


def test_alternative_group():
    g = Gene("1", "+", "1", "9", "", "TTGGGGTAA")
    assert g.group == "Alternative"


def test_partial_is_incomplete():
    g = Gene("1", "+", "<1", "9", "", "ATGGGGTAA")
    assert g.partial
    assert g.group == "Incomplete"
