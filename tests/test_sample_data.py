"""The desktop server serves the sample genome that the Example genome buttons fetch, and nothing outside sample_data."""
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLE = "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def server():
    if not os.path.isfile(os.path.join(ROOT, "frontend", "dist", "index.html")):
        pytest.skip("frontend/dist is not built")
    port = free_port()
    proc = subprocess.Popen([sys.executable, os.path.join(ROOT, "app", "orf_sorter.py"), "--port", str(port), "--no-browser"],
                            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    base = f"http://127.0.0.1:{port}"
    for _ in range(60):
        try:
            urllib.request.urlopen(base + "/api/env", timeout=1)
            break
        except OSError:
            time.sleep(0.25)
    yield base
    proc.kill()
    proc.wait()


def get(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def test_serves_sample_genome(server):
    code, body = get(f"{server}/sample_data/{SAMPLE}")
    assert code == 200
    assert body.startswith(b">") and len(body) > 4_000_000


def test_refuses_paths_outside_sample_data(server):
    for path in ("/sample_data/..%2FLICENSE", "/sample_data/%2E%2E/LICENSE", "/sample_data/nothing.fa"):
        code, _ = get(server + path)
        assert code == 404, path
