"""
Make the two folders that go to Cloudflare Pages for a release.

  build/site/             The BioLoom site (new Pages project). The built shell from
                          frontend/dist, plus ORF Sorter's web build at /orf-embed/ and
                          the files it asks for at the site root, the sample genome,
                          the product reports and the Windows setup.
  build/site-orf-sorter/  The old orf-sorter.pages.dev project. Every address sends the
                          visitor to the ORF Sorter tool inside BioLoom; /report,
                          /download and the old setup file go to their new places.

Usage, from the repo root:
  python build/make_site.py                    build the frontend and web/ first
  python build/make_site.py --no-build         use the current frontend/dist and web/
  python build/make_site.py --host my.pages.dev   address of the BioLoom site

Deploy (asks for a Cloudflare login the first time):
  npx wrangler pages deploy build/site --project-name bioloom --branch main
  npx wrangler pages deploy build/site-orf-sorter --project-name orf-sorter --branch main
"""
from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DIST = ROOT / "frontend" / "dist"
SITE = ROOT / "build" / "site"
OLD = ROOT / "build" / "site-orf-sorter"

# Cloudflare Pages refuses files over 25 MiB and projects over 20,000 files.
MAX_FILE = 25 * 1024 * 1024
MAX_FILES = 20000

# Files and folders ORF Sorter's page asks for at the site root (see frontend/src/lib/orf-legacy.ts).
ORF_FILES = ["sw.js", "py-worker.js", "web_glue.py", "orf_sorter.py", "py-packages.json",
             "structure_map.json", "3Dmol-min.js", "preview.png"]
ORF_DIRS = ["icons", "core", "api", "desktop"]
SAMPLE = "NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta"

SETUP = "BioLoom-Setup.exe"
REPORT = "BioLoom-Product-Report.pdf"
OLD_REPORT = "ORF-Sorter-Product-Report.pdf"


def run(cmd: list[str]) -> None:
    print(">", " ".join(cmd))
    subprocess.check_call(cmd, cwd=ROOT, shell=sys.platform == "win32")


def orf_headers() -> str:
    """ORF Sorter's own CSP rules from web/_headers, moved to /orf-embed/ and allowed in a BioLoom frame."""
    text = (WEB / "_headers").read_text(encoding="utf-8")
    blocks = re.split(r"\n(?=\S)", text.strip())
    rules = {b.splitlines()[0].strip(): b.splitlines()[1:] for b in blocks}

    def csp(path: str) -> str:
        line = next(l for l in rules[path] if "Content-Security-Policy" in l)
        return line.replace("frame-ancestors 'none'", "frame-ancestors 'self'")

    page = csp("/")
    out = [
        "",
        "# ORF Sorter (web build of the desktop app), shown inside BioLoom at /orf-embed/.",
        "/orf-embed/*",
        page,
        "  Cache-Control: no-cache",
        "/py-worker.js",
        csp("/py-worker.js"),
        "  Cache-Control: no-cache",
        "/sw.js",
        "  Cache-Control: no-cache",
        "/py-packages.json",
        "  Cache-Control: no-cache",
    ]
    for d in ("core", "api", "desktop"):
        out += [f"/{d}/*", "  Cache-Control: no-cache"]
    out += [
        "/*.py",
        "  Cache-Control: no-cache",
        "",
        "# Hashed build files never change.",
        "/assets/*",
        "  Cache-Control: public, max-age=31536000, immutable",
        "",
        "# The download page has no script.",
        "/download",
        "  Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
        "/download.html",
        "  Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    ]
    return "\n".join(out) + "\n"


def make_site() -> list[str]:
    warnings: list[str] = []
    if SITE.exists():
        shutil.rmtree(SITE)
    shutil.copytree(DIST, SITE)

    # ORF Sorter: the page at /orf-embed/, its files at the root.
    (SITE / "orf-embed").mkdir()
    shutil.copy2(WEB / "index.html", SITE / "orf-embed" / "index.html")
    for name in ORF_FILES:
        shutil.copy2(WEB / name, SITE / name)
    for name in ORF_DIRS:
        shutil.copytree(WEB / name, SITE / name,
                        ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".pytest_cache"))

    # The Example genome button in the Genomes tools fetches this file.
    (SITE / "sample_data").mkdir()
    shutil.copy2(ROOT / "sample_data" / SAMPLE, SITE / "sample_data" / SAMPLE)

    # Reports and the Windows setup.
    report = ROOT / "docs" / "BioLoom - Product Report.pdf"
    if report.is_file():
        shutil.copy2(report, SITE / REPORT)
    else:
        warnings.append(f"Missing {report.relative_to(ROOT)}: /report will not work.")
    old_report = ROOT / "docs" / "ORF Sorter - Product Report.pdf"
    if old_report.is_file():
        shutil.copy2(old_report, SITE / OLD_REPORT)
    setup = ROOT / "build" / SETUP
    page = SITE / "download.html"
    if setup.is_file():
        shutil.copy2(setup, SITE / SETUP)
        size = f"{setup.stat().st_size / 1e6:.0f} MB"
    else:
        size = "One setup file"
        warnings.append(f"Missing build/{SETUP}: the Download button will not work until it is built.")
    page.write_text(page.read_text(encoding="utf-8").replace("__SETUP_SIZE__", size), encoding="utf-8")

    # Headers: BioLoom's own, then ORF Sorter's.
    headers = (DIST / "_headers").read_text(encoding="utf-8").rstrip() + "\n" + orf_headers()
    (SITE / "_headers").write_text(headers, encoding="utf-8")

    # Redirects. No "/* /index.html 200" line: Pages already sends unknown paths to
    # index.html when there is no 404.html, and a catch-all rule here would also catch real files.
    (SITE / "_redirects").write_text(
        "/report /" + REPORT + " 302\n"
        "/orf-sorter-report /" + OLD_REPORT + " 302\n"
        "/ORF-Sorter-Setup.exe /" + SETUP + " 302\n",
        encoding="utf-8",
    )
    if (SITE / "404.html").exists():
        warnings.append("404.html in the site turns off the single page fallback.")
    return warnings


def make_old_site(host: str) -> None:
    if OLD.exists():
        shutil.rmtree(OLD)
    OLD.mkdir(parents=True)
    new = f"https://{host}"
    # First matching rule wins. /sw.js serves a worker that removes the old one from returning visitors.
    (OLD / "_redirects").write_text(
        "/sw.js /sw-remove.js 200\n"
        f"/report {new}/report 302\n"
        f"/download {new}/download 302\n"
        f"/download.html {new}/download 302\n"
        f"/ORF-Sorter-Setup.exe {new}/{SETUP} 302\n"
        f"/ORF-Sorter-Product-Report.pdf {new}/orf-sorter-report 302\n"
        f"/* {new}/tools/orf-sorter 302\n",
        encoding="utf-8",
    )
    (OLD / "sw-remove.js").write_text(
        "// ORF Sorter moved into BioLoom. This removes the old ORF Sorter worker.\n"
        "self.addEventListener('install', () => self.skipWaiting());\n"
        "self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister()));\n",
        encoding="utf-8",
    )
    (OLD / "_headers").write_text(
        "/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n"
        "/sw-remove.js\n  Cache-Control: no-cache\n",
        encoding="utf-8",
    )
    (OLD / "index.html").write_text(
        "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">"
        f"<meta http-equiv=\"refresh\" content=\"0; url={new}/tools/orf-sorter\">"
        "<title>ORF Sorter is now part of BioLoom</title></head><body>"
        f"<p>ORF Sorter is now part of BioLoom: <a href=\"{new}/tools/orf-sorter\">open it here</a>.</p>"
        "</body></html>\n",
        encoding="utf-8",
    )


def check(folder: Path) -> list[str]:
    problems = []
    files = [p for p in folder.rglob("*") if p.is_file()]
    if len(files) > MAX_FILES:
        problems.append(f"{folder.name}: {len(files)} files, Pages allows {MAX_FILES}.")
    for p in files:
        if p.stat().st_size > MAX_FILE:
            problems.append(f"{p.relative_to(ROOT)} is {p.stat().st_size / 2**20:.1f} MiB, Pages allows 25 MiB.")
    size = sum(p.stat().st_size for p in files)
    print(f"{folder.relative_to(ROOT)}: {len(files)} files, {size / 2**20:.1f} MiB")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--no-build", action="store_true", help="use the current frontend/dist and web/")
    ap.add_argument("--host", default="bioloom.pages.dev", help="address of the BioLoom site")
    args = ap.parse_args()

    if not args.no_build:
        run([sys.executable, "build/build.py"])
        run(["npm", "--prefix", "frontend", "run", "build"])
    if not (DIST / "index.html").is_file():
        print("frontend/dist is missing. Run without --no-build.")
        return 1

    warnings = make_site()
    make_old_site(args.host)
    problems = check(SITE) + check(OLD)
    for w in warnings:
        print("Note:", w)
    for p in problems:
        print("Problem:", p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
