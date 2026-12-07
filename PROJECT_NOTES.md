# ORF Sorter - project notes

Read this first before changing anything.

## Progress

- Current chat step: Chat 2 done. Next: Chat 3 (Windows desktop app and installer for BioLoom).
- Done: Chat 0, Chat 1, Chat 1b, Chat 2 (BioLoom workbench shell website).
- Chat order ahead: 3 (Windows desktop) → **3b (mobile + Google Play)** → 4…12.
- Chat 2 delivered:
  - Svelte shell in `frontend/`: Home tool cards by section, sidebar, Settings (theme), Projects (IndexedDB), app + ORF Sorter walkthroughs.
  - ORF Sorter under Genomes embeds legacy `web/` at `/orf-embed/` (same origin; Pyodide loads only then). Save to project + Open full page.
  - Vite plugin `frontend/vite-plugin-orf-legacy.ts` serves `web/` assets and repo `sample_data/`.
  - Fixes found while wiring the embed: SW no longer relays `/api/*.py` package files; Pyodide `indexURL` pinned; missing Chat 1b symbols restored (`SD_MOTIFS`, `organism_name`/`gene_key` wiring, `translate` in structures).
- Checks this step: `pytest` 9 passed, E. coli payload 4318 genes OK, `npm --prefix frontend run check` OK, Playwright `e2e/bioloom-shell.spec.ts` 4 passed, browser sample genome in `/orf-embed/` OK (Overview with 3876 ATG / 424 alternative).
- Autopilot decisions (do not re-ask): keep teal/amber and ORF Sorter look; agent picks logo and structure; browser/WASM first; tool name "ORF Sorter" under Genomes; ask before Cloudflare login / deploy / push / delete; public APIs + optional NCBI key later; user tests Windows; do not skip tools; Learn = tips + teaching; stay on `*.pages.dev`; phone-friendly from now on.
- Run shell locally: `npm --prefix frontend run dev` then http://127.0.0.1:5173

## Brand (BioLoom)

- Publisher: Yahya Automation. Copyright: `© Yahya Automation`.
- Colours: teal `#0E7C74`, amber `#C9820A`, sidebar `#0F3B39` (same family as ORF Sorter).
- Chosen logo: `brand/logos/bioloom.svg` (helix weave). App tile: `brand/logos/bioloom-app.svg`.
- Also kept: `option-a-helix-weave.svg`, `option-b-loom-grid.svg`, `option-c-twisted-ribbon.svg`.
- Exports: PNG 16/32/64/192/256/512, `favicon.ico`, `bioloom.ico`, `favicon.png`.
- Icon style: 24x24 viewBox, 1.75 stroke, round caps, teal main / amber accent. See `brand/icons/ICON_STYLE.md`.
- Tool icons: search, home, settings, projects, walkthrough, reverse-complement, translate, find-orfs, gc-content, codon-usage, restriction-sites, primer-design, sequence-stats, pairwise-align, multiple-align, blast, tree, structure, protein-props, domains, signal-peptide, orf-sorter, gene-predict, trna, crispr, resistance, compare-genomes, rna-structure, ncrna, scoring-matrix, align-algorithms, dot-plot, pubmed, coming-soon.

## What it is

ORF Sorter takes GeneMark gene predictions (GFF3, LST or gene sequence FASTA) plus the genome FASTA of a bacterium and sorts every gene by its start codon (ATG vs GTG, TTG and others). It shows a genome map, a gene table, start codon stats and sequence logos, and the real 3D protein structure of any gene (RCSB PDB, AlphaFold DB, or ESMFold).

Published as "Yahya Automation". Copyright line is always `© Yahya Automation` (no year).

Live:
- Website: https://orf-sorter.pages.dev
- Product report: https://orf-sorter.pages.dev/report
- Windows app download page: https://orf-sorter.pages.dev/download

## Project structure (approved)

Simple words: science in `core`, HTTP in `api`, window/CLI in `desktop`, UI in `frontend`, each tool as a plugin under `tools/`. The old ORF Sorter site in `web/` stays until BioLoom replaces it.

**UI framework: Svelte + Vite + TypeScript.** Why: smaller JS than React for a fast home screen, less boilerplate for a design system and per-tool folders, and Pyodide already does the heavy science so the UI should stay thin.

```
core/                 Python science only (no UI). pytest in tests/
api/                  Shared HTTP Handler (desktop + Pyodide)
desktop/              CLI, Chromium window, shortcuts
frontend/             BioLoom shell (Svelte). Chat 2 filled this out
tools/orf_sorter/     Plugin manifest for ORF Sorter
brand/                Logos and tool icons
app/                  Legacy UI assets + thin orf_sorter.py entry
  orf_sorter.py       Compatibility barrel (desktop, CLI, Pyodide import this)
  orf_sorter_ui.html  Current ORF Sorter UI (kept working)
  3Dmol-min.js        3D viewer
  structure_map.json
  icons/
web/                  Built legacy site (do not edit index.html by hand)
  core/, api/, desktop/   Copied by build.py for Pyodide
  py-packages.json
  py-worker.js, web_glue.py, sw.js, download.html
tests/                Unit tests for core
e2e/                  Playwright smoke tests (desktop + bioloom-shell)
.github/workflows/ci.yml
build/                build.py, installer.nsi, webhead/webtail
sample_data/
```

Chat 3 wires desktop/installer to BioLoom. Chat 3b makes phone/tablet/PWA/Play Store packaging.

## How the two versions work

Desktop app: `python app/orf_sorter.py` starts a server on 127.0.0.1 (port 47310 or a free one) and opens the UI in an Edge app window (`--app=` mode, maximised). Settings, history and the structure cache live next to the app. POST requests are refused unless they come from the app's own page (Host and Origin check).

Website: the same `orf_sorter.py` runs inside the browser with Pyodide. `index.html` registers `sw.js`, which sends every `/api/...` request to the page, which passes it to `py-worker.js`, which calls `web_glue.handle()`. Nothing is uploaded: files stay in the browser. The UI checks `window.ORF_WEB` to hide desktop-only parts (folders, Settings > Folders).

Structure lookups: UniProt -> RCSB PDB first, then AlphaFold DB, then ESMFold prediction from the protein sequence.

BioLoom shell: Svelte SPA at `/`. ORF Sorter tool page iframes `/orf-embed/` (legacy web app on the same origin). Projects are stored in IndexedDB in the browser for now (Chat 3 moves them to a folder on desktop).

## Building the website

`index.html` is made from three parts: `app/orf_sorter_ui.html` + a web head (web-only meta tags, boot screen, service worker setup, download handler) + a web tail (web-only CSS and the NCBI sample loader). Run `python build/build.py` from the repo root (it uses `build/webhead.html` and `build/webtail.html`). It also writes `_headers` with SHA-256 hashes of the inline scripts for the CSP, so any change to inline script means rebuilding.

After building, the `web/` folder is deployed as is.

Deploying: Cloudflare Pages project `orf-sorter`, direct upload (Workers & Pages > orf-sorter > Create deployment > Production > upload the web folder or a zip of it). Keep `_redirects` with the `/report` line. Ask before deploying BioLoom.

## Windows installer

NSIS script `build/installer.nsi` (makensis). It expects a `stage/` folder next to it and `art/` bitmaps; rebuild those before running. It bundles a trimmed python-build-standalone 3.12 for Windows, `app/`, `sample_data/` and an `installed.txt` marker. Installs per user to `%LOCALAPPDATA%\Programs\ORF Sorter`, no admin needed. Shortcuts run `python\pythonw.exe app\orf_sorter.py`. Not code signed (needs a paid certificate; Microsoft Trusted Signing is not open to individuals in Pakistan yet), so Windows shows a SmartScreen warning.

The installed app skips the "App folder" option and the old desktop shortcut logic (it checks `installed.txt`).

## Rules for text in the UI and docs

- No em dashes. Capital letter after a colon.
- Plain words, no AI-sounding phrases.
- No teammate names in public material.
- Icons only where they help (download, refresh, folder, mouse hints), not on everything.

## Roadmap (next big step)

Grow ORF Sorter into BioLoom, a general bioinformatics workbench (any organism, but no heavy read assembly or RNA-seq). ORF Sorter becomes one Genomes tool.

Chat order: 2 shell (done) → 3 Windows desktop → **3b mobile app and Google Play** (PWA, TWA/Bubblewrap `.aab`, Play listing, privacy page, signing key outside the repo) → 4 Search → 5 Sequences → 6 Alignment → 7 Proteins → 8 gene prediction → 9 compare genomes → 9b coverage → 10 polish → 11 release → 12 accuracy checks for a paper.

Each step should be tested and released on its own.

Paper target later: NAR Web Server issue (free tool, no login) or a Bioinformatics Application Note. Needs accuracy checks against standard tools. Most journals ask authors to say how AI tools were used.
