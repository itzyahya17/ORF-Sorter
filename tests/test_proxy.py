"""The desktop proxy only passes on the allowed sites, and on the NCBI host only BLAST."""
from core.structures import proxy_fetch


def test_refuses_other_hosts():
    code, body, _ = proxy_fetch("https://example.com/")
    assert code == 403


def test_refuses_plain_http():
    code, _, _ = proxy_fetch("http://rest.uniprot.org/uniprotkb/P69905.fasta")
    assert code == 403


def test_ncbi_only_blast():
    code, body, _ = proxy_fetch("https://blast.ncbi.nlm.nih.gov/other.cgi")
    assert code == 403 and body == b"path not allowed"
