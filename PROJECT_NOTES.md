# ORF Sorter - project notes

Read this first before changing anything.

## Progress

- Current chat step: Chat 11 (release) prepared, waiting for the user. Everything that needs no sign-in or download is done; the deploys, the Cloudflare login and the Windows installer build wait for the user's OK (see "Chat 11 still to do" below). Next after that: Chat 12 (accuracy checks).
- Chat 11 (release prep, 2026-12-08):
  - `build/make_site.py` makes the two folders for Cloudflare Pages. `build/site/` (new project, planned name `bioloom`, so `bioloom.pages.dev`): `frontend/dist` plus ORF Sorter's web build at `/orf-embed/` with its root files (`sw.js`, `py-worker.js`, `core/`, `api/`, `icons/` and so on), the sample M. tuberculosis genome, `BioLoom-Product-Report.pdf`, the old `ORF-Sorter-Product-Report.pdf` and `BioLoom-Setup.exe` when built. `_headers` joins BioLoom's headers with ORF Sorter's CSP (now `frame-ancestors 'self'`, so the embed works; the old `web/_headers` said `'none'`). `_redirects`: `/report`, `/orf-sorter-report`, `/ORF-Sorter-Setup.exe`. The `/* /index.html 200` line is left out on purpose: Pages already falls back to `index.html` when there is no `404.html`. The script stops on files over 25 MiB or over 20,000 files (Pages limits). Today: 227 files, 43.8 MiB, largest 12.7 MB (BLAST).
  - `build/site-orf-sorter/` (the old `orf-sorter` project): every address goes to `https://bioloom.pages.dev/tools/orf-sorter` (302, so it can still be changed); `/report`, `/download`, the old setup file and the old report go to their new places; `/sw.js` serves a worker that removes the old ORF Sorter worker from returning visitors. Pass `--host` if the new site gets another address.
  - Download page `frontend/public/download.html` (served at `/download`), same layout as the ORF Sorter one, one screen at 1366x768, no sideways scroll at 360 wide. The size chip is filled in by `make_site.py` from the setup file.
  - Product report: `docs/report/report.html` (A4 pages, same style as the ORF Sorter report), pictures from `docs/report/shots.mjs` (runs against a served site), PDF from `docs/report/make_pdf.mjs` into `docs/BioLoom - Product Report.pdf` (12 pages). The MIT licence is mentioned only there, with the licences of the bundled programs.
  - LinkedIn: only a rough base, `docs/release/linkedin-post-draft.md`. The user will finish the post later, once everything is built and the UI is final. No video plan for now (user's choice, 2026-12-08).
  - Tested: `wrangler pages dev build/site` (the Pages emulator, so `_headers` and `_redirects` behave as live): all routes, the SPA fallback, `/.well-known/assetlinks.json`, the sample genome, `/report`; ORF Sorter boots inside BioLoom in Chromium (Playwright, `build/site-check.mjs`) with no console errors. The redirect site sends every old address to the right new one. The Claude browser pane blocks service workers, so ORF Sorter cannot be tested there; use Playwright.
  - Chat 11 still to do (needs the user):
    1. Windows installer: needs NSIS (makensis) and a python-build-standalone 3.12 in `build/stage/python/`; neither is on this PC. Then `python build/stage_installer.py`, `makensis build/installer.nsi`, copy `BioLoom-Setup.exe` to `build/`, rerun `make_site.py`. Pages refuses files over 25 MiB: if the setup is bigger, host it on GitHub Releases and point the Download button there.
    2. Cloudflare: `npx wrangler login`, then `npx wrangler pages project create bioloom --production-branch main`, then `npx wrangler pages deploy build/site --project-name bioloom --branch main`. Check the live site, then deploy `build/site-orf-sorter` to the `orf-sorter` project.
    3. Android: the TWA in `android/twa-manifest.json` points at `orf-sorter.pages.dev`, which will now redirect. Change `host`, `iconUrl`, `maskableIconUrl` and `webManifestUrl` to the new address and rebuild with `python android/build_aab.py` before the first Play upload.
- Done: Chat 0, Chat 1, Chat 1b, Chat 2 (shell), Chat 3 (Windows desktop app and installer), Chat 3b (mobile + Play prep), Chat 4 (Search), Chat 5 (Sequences), Chat 6 (Alignment), Chat 7 (Proteins), Chat 8 (Genomes: gene prediction, tRNA, CRISPR, resistance), Chat 9 (Compare genomes), Chat 9b (coverage), Chat 10 (review).
- Chat order ahead: 11 release → 12 accuracy checks for a paper.
- Chat 10 (review of the whole app, 2026-12-08). How: a Playwright sweep opened all 37 pages (Home, Settings, Projects, Privacy and 33 tools) at 1366x768, 1920x1080 and 360x800, light and dark (222 page views), checked for sideways overflow, off-screen elements, clipped text, console errors and scrolling, and made contact sheets that were checked by eye. A second pass loaded each tool's example and ran the local tools, then checked contrast (WCAG ratio of every text against its background) and light boxes in dark mode. Before and after pictures of the main fixes: `screenshots/chat10/`.
  - Problems found and fixed:
    1. Dark mode: white text on the bright teal buttons (Search, Align, Next cell, selected segment buttons and more) was 2.5:1, hard to read. New theme colours `--on-std` and `--on-danger` (white in light mode, deep teal and deep red ink in dark mode, about 7:1) used by every filled button.
    2. Dark mode: the Eukaryote genes text box stayed white (it had no own style); now styled like the other sequence boxes.
    3. Dark mode: the Projects Rename button stayed white (no class); now a ghost button like its neighbours.
    4. ORF Sorter inside BioLoom: `/3Dmol-min.js` and `/icons/...` gave 404, because `build/build.py` never copied them into `web/` (3D structures in the web ORF Sorter and its boot icon would fail on a fresh build). `build.py` now copies `app/3Dmol-min.js` and `app/icons/` into `web/`; both are in `.gitignore` there since they are copies.
    5. Needless scrolling at 1366x768: Settings (17 px), Pairwise align and Dot plot settings (about 100 px), Alignment step by step (47 px). Pages with two or more sequence boxes use a shorter box (`compact` on `SequenceInput`), Settings has less space between sections, and Alignment step by step shows only the note for the chosen method. Compare genomes still scrolls its last help sentence by 25 px, with the Compare button on screen; left as is.
    6. Text: em dashes were used as empty table cells in ORF Sorter (`app/orf_sorter_ui.html`); now a plain hyphen. 30 sentences had a small letter after a colon (Privacy, Dot plot, Reading results, Eukaryote genes column notes, Codon usage, GC content, Scoring matrices, examples on empty pages, one walkthrough tip); all fixed. Search syntax examples (`prodigal[Title]`), program names (`blastp: ...`) and file paths keep their case on purpose.
    7. Stale text: the welcome tour and Home still said "more are on the way" and "Coming soon tools are marked clearly", but every tool is ready since Chat 9b. Now: "Pick a tool on Home to start." and Home lists what the tools cover.
    8. Security headers: the BioLoom site had no headers file, so nothing stopped other sites from framing it (`frame-ancestors` does not work in a meta CSP). New `frontend/public/_headers` for Cloudflare Pages: `frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`, `nosniff`, a referrer policy and a permissions policy. The desktop server (`api/server.py`) now sends `nosniff` and `X-Frame-Options: SAMEORIGIN` too.
  - Checked and fine: no sideways overflow on any page at any size; no console errors (after fix 4); no clipped labels; phone layout at 360 wide. Security: the production CSP is strict (`default-src 'self'`, scripts only from the site plus hashed inline script and `wasm-unsafe-eval`, no `unsafe-eval`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`), and `connect-src` lists only the 11 science services the tools call. All 10 places that insert SVG as HTML build it from numbers and escaped text (`esc`), RNA letters are cleaned to A, C, G, U, N first. The ORF Sorter legacy page escapes names, organisms and history entries.
  - Speed (production build, 1366x768): Home shows its heading in 0.15 s, 2.0 s on slow 4G with a 4x slower CPU (main script 144 KB, 49 KB compressed; each tool loads on its own, 3 to 9 KB compressed). 4HHB from RCSB shown in 3D in 3.5 s. Gene prediction on the 4.4 Mb M. tuberculosis example: 13.6 s, and the page never stalled more than 21 ms while it ran (all work in the worker). Big inputs (over 200 KB) show as a file card, so typing never lags.
  - Decided (autopilot): dark text on bright teal in dark mode instead of a darker teal button, because it keeps the brand colour and reads at about 7:1. En dashes in number ranges (70–90) stay; the rule is about em dashes.
  - Checks: unit tests 82 passed, svelte-check 0 errors, build OK, pytest 18 passed, Playwright 40 passed (one test looked for the old "Example: human" text and was updated). Checked in the browser at 1366x768, 1920x1080 and 360 wide, light and dark.
- Chat 9b part 4 (smaller items):
  - Every tool shows "Like:" with links to the well-known tools it matches (`like` in `lib/tools.ts`, shown by `SeqTool.svelte`); a unit test checks every ready tool has one (ORF Sorter and Reading results are BioLoom's own).
  - Find ORFs: "Show the steps" for a picked ORF (strand, frame, start codon, codon by codon with the amino acid, stop, counts).
  - Gene prediction: largest, smallest and average complete gene, each one tap away on the map (start codon counts were already there).
  - Eukaryote genes (`genomes/GeneReaderPage.svelte`, `euk.ts`, new icon `gene-reader`): reads pasted GENSCAN text or AUGUSTUS GFF/GTF, with tiles, a gene table, an exon and intron picture, each part explained, proteins (open in Protein properties), and GFF3, FASTA and CSV export. Decided: GENSCAN cannot be shipped (its licence is for non-profit use only and the source is not public) and AUGUSTUS needs large species models, so BioLoom reads their output and links to their web servers. The examples are made up, in each program's exact layout, and the page says so.
  - Multiple align: T-Coffee at EBI (`tcoffee`, stype, fasta_aln, input order).
  - Protein properties: hydrophobic (A I L M F W V), hydrophilic (R N D Q E H K S T Y C) and G/P shares.
  - The working shown: GC content (the formula with the counts), Restriction sites (fragment sizes from the cut positions, linear or round the circle), Pairwise align (pair scores minus gap costs, with the first columns; `scoreWorking` in `align.ts`, checked equal to the score). Translation steps are in Find ORFs; alignment scores cell by cell are in Alignment step by step.
  - Checks: `frontend/tests/coverage.test.ts` (5). Full run at the end of Chat 9b: unit tests 82 passed, svelte-check 0 errors, build OK, Playwright 40 passed (the home test now checks that no tool says Coming soon), pytest 18 passed. Live: all of the above at 1366 and 360 wide, light and dark; a real T-Coffee job at EBI (14 s).
- Chat 9b coverage table (the everyday bioinformatics toolkit):

  | # | Item | Where in BioLoom | Tested |
  |---|------|------------------|--------|
  | 1 | NCBI search across all databases with hit counts; PubMed with title, authors, journal, year, abstract, year filter | Search > NCBI databases; Search > PubMed | Yes (unit, e2e, live) |
  | 2 | UniProt entry details, related proteins, PROSITE motifs | Search > UniProt result details (UniRef, ScanProsite) | Yes (unit, live) |
  | 3 | GenBank, ENA, DDBJ: description, IDs, symbol, type, organism, chromosome, length; protein to gene | Search > NCBI Nucleotide and Protein details (ENA record, DDBJ link, ELink to Gene) | Yes (unit, live) |
  | 4 | PDB: method, resolution, macromolecules, function, mass, pI, classification, sequence, 3D view | Search > RCSB PDB details; Proteins > Structure for 3D | Yes (unit, live) |
  | 5 | Ensembl: chromosome counts and statistics for any species, gene location and details | Search > Species genomes | Yes (unit, e2e, live) |
  | 6 | RNAcentral and miRBase | RNA > ncRNA search | Yes (unit, e2e, live) |
  | 7 | ORF finding and translation, step by step | Sequences > Find ORFs (Show the steps), Translate | Yes (live) |
  | 8 | Prokaryote gene prediction with start codon counts, largest and smallest gene; eukaryote output read and explained | Genomes > Gene prediction; Genomes > Eukaryote genes | Yes (unit, live) |
  | 9 | AlphaFold DB, ESMFold, RNA secondary structure (ViennaRNA), AlphaFold Server link | Proteins > Structure; RNA > RNA structure | Yes (unit, e2e, live; RNAfold equal to native) |
  | 10 | Pairwise, MSA (Clustal Omega, MUSCLE, T-Coffee), BLAST, dot plots with window and threshold | Alignment section | Yes (unit, e2e, live T-Coffee) |
  | 11 | Protein analysis: MW, pI, hydrophilic and hydrophobic %, domains (InterPro, Pfam, SMART) | Proteins > Protein properties; Proteins > Domains (InterProScan covers Pfam, SMART, PROSITE) | Yes (unit, live) |
  | 12 | Basic calculations with the working shown | GC content, Restriction sites, Pairwise align, Find ORFs, Alignment step by step | Yes (unit, live) |
  | 13 | Learn: PAM/BLOSUM viewer, NW/SW step by step, reading guides | Learn section | Yes (unit, e2e) |
  | 14 | Every tool names and links the well-known tool it matches | "Like:" line under each tool name | Yes (unit test over all tools) |

- Chat 9b part 3 (RNA, `frontend/src/tools/rna/`, manifest `tools/rna/plugin.json`):
  - RNAfold from the ViennaRNA Package 2.7.2 compiled to WebAssembly (`tools/rna/build_wasm.py` and `build_wasm.sh`, same emsdk 3.1.74 image; 1.8 MB wasm, committed in `frontend/src/tools/rna/wasm/`). Approved by the user on 2026-12-08. Licence: free to share with credit; a paid product needs the authors' permission, and the NAView layout code says the same (copies not for commercial purposes). Credited in Settings > About, licence text in `frontend/public/licenses/ViennaRNA-COPYING.txt`.
  - RNA structure (`RnaStructurePage.svelte`, `rna.worker.ts`, `rnafold.ts`, `draw.ts`): temperature, no lonely pairs (on, like the web server), circular RNA, pair probabilities (on up to 1,500 nt, max 4,000 nt). Tiles: MFE, base pairs by type, stems and loops, share of the MFE structure and ensemble diversity. Views: the NAView layout from RNAfold's own plot file, bases coloured by how sure the fold is (tap a base for its partner); pair probability plot; dot-bracket with MFE, centroid and MEA. Exports: dot-bracket, CT, SVG, PNG, pair probabilities TSV and plot SVG. Links to the RNAfold web server and AlphaFold Server (3D).
  - ncRNA search (`NcrnaPage.svelte`, `ncrna.ts`): RNAcentral through EBI Search (the RNAcentral API and EBI dbfetch have no CORS or no RNAcentral), with RNA type and species filters, links to RNAcentral, miRBase, Rfam and Ensembl, CSV export, and "Fold in RNA structure" for RNAs with an Ensembl gene (sequence from Ensembl REST).
  - Checks: `frontend/tests/rna.test.ts` (4) runs the WebAssembly RNAfold on 42 RNAs (`rnafold_cases.fa`: miR-21 hairpin, yeast tRNA-Phe, 40 random RNAs of 20 to 400 nt) and every output line equals native RNAfold 2.7.2 built in Docker on Ubuntu 24.04 (`rnafold_native.txt`), including energies, centroid, MEA, ensemble frequency and diversity. `e2e/bioloom-rna.spec.ts` (2). Checked at 1366 (light, dark) and 360 wide; the exported tRNA PNG checked by eye.
- Chat 9b part 2 (Search additions, `frontend/src/tools/search/`):
  - NCBI databases (`NcbiDatabasesPage.svelte`, `ncbi.ts`): hit counts in 28 E-utilities databases (like NCBI "All databases"), grouped, with bars, links to the same search on the NCBI site and CSV export. A second, slower pass asks again for databases NCBI turned away. `popset` is not a valid E-utilities database and was left out.
  - PubMed (`PubmedPage.svelte`): year range, newest first or best match, 20 articles at a time, tap a title for the abstract (sections and keywords), links to PubMed, DOI and PMC, exports CSV, RIS and a reference list.
  - Species genomes (`SpeciesGenomesPage.svelte`, `ensembl.ts`): Ensembl species of any group, chromosome count, genome size, N50, largest and smallest chromosome, chromosome bar chart, gene lookup by symbol or Ensembl ID with a marker on its chromosome; CSV and SVG export. Switching groups while a species loads now picks it again.
  - Result details in Search (`details.ts`, `loadDetails` in `client.ts`, shown in `ResultDetail.svelte`): UniProt adds family, location, keywords, InterPro, Pfam, SMART and PROSITE entries, NCBI Gene and Ensembl gene links, related proteins (UniRef 100/90/50) and a ScanProsite scan (up to 3,000 aa). NCBI Protein adds its gene (ELink to NCBI Gene). NCBI Nucleotide shows type, replicon, completeness, strain, and for GenBank records the ENA record and ENA and DDBJ links (RefSeq records have none). PDB adds classification, enzyme number, UniProt links, function, mass and pI per chain (same code as Protein properties) and the chain sequences. `https://prosite.expasy.org` added to the allowed origins. The RNAcentral API and DDBJ getentry send no CORS headers, so only links go there.
  - Checks: `tests/ncbi.test.ts` (4), `tests/ensembl.test.ts` (3), `tests/details.test.ts` (3), `e2e/bioloom-search-more.spec.ts` (3); unit tests 73 passed, svelte-check 0 errors. Live: P69905, NP_000549, U00096 and 4HHB at 1366 (light and dark) and 360 wide.
- Chat 9b part 1 (dot plot and Learn):
  - Dot plot (Alignment section, `alignment/dotplot.ts`, `dotdraw.ts`, `DotPlotPage.svelte`, op `dotplot` in `align.worker.ts`): window and threshold like EMBOSS dotmatcher, both strands for DNA (reverse complement in amber), one sequence against itself for repeats. Up to 400 million letter pairs compared one by one; longer DNA uses exact words (like EMBOSS dottup) with a packed, sorted word index, and words seen over 1,000 times are left out. The grid matches the screen's pixels. Tap the plot to read positions. PNG export. Two whole E. coli genomes (K-12 against BL21, window 20): 12 s in Node.
  - Learn (`frontend/src/tools/learn/`, manifest `tools/learn/plugin.json`): Scoring matrices (BLOSUM45/62/80, PAM30/70/250, grouped by property, tap a cell for its meaning, CSV), Alignment step by step (`dp.ts`: Needleman-Wunsch or Smith-Waterman, linear gap, Next cell, Play, Fill all, the working for each cell, arrows, traceback; scores equal Pairwise align on 80 random cases), Reading results (guides to dot plots, alignments, BLAST and gene predictions). The old "PubMed tips" placeholder became the guides; PubMed search goes to Search. New icon `guides` in `brand/make_icons.py`.
  - Checks: `frontend/tests/learn.test.ts` (5), `e2e/bioloom-learn.spec.ts` (4). Checked at 1366 and 360 wide, light and dark.
- Chat 9 delivered (Compare genomes, `frontend/src/tools/genomes/CompareGenomesPage.svelte`, `compare.ts`, `comparemap.ts`, op `compare` in `genomes.worker.ts`):
  - Two to six genomes (FASTA or GenBank). Genes are found with Prodigal, or loaded per genome from a GFF3 file (NCBI or Prodigal; pseudogenes left out, proteins translated from the genome).
  - Same gene = reciprocal best BLAST hit (the WebAssembly blastp from Chat 8, blastp-fast, e-value 1e-5), at least 60% coverage and a chosen identity (30, 50 default, 70 or 90%). Identical proteins found once in each genome are paired without BLAST. Pairs are joined into gene families across all genomes.
  - Results: tiles (in all, in some, only in each genome), comparison picture (one bar per genome on one scale, bands for stretches whose genes keep their order, amber when turned round, red for genes no other genome has), start codon table (ATG, GTG, TTG, other, complete genes only) and a start codon matrix for the shared genes of any genome pair, with how many proteins start at a different place. Paged family table with filters (in all, only in one genome, different start codons, start moved).
  - Exports: gene families CSV, start codons CSV, protein FASTA of unique genes and of core genes, picture SVG and PNG.
  - Pasted genomes are named after their first FASTA record; two genomes never share a name.
- Checks Chat 9: `tools/genomes/compare_check.ts` with E. coli K-12 MG1655 (sample data) and BL21(DE3) (NC_012971.2, downloaded from NCBI, not committed), NCBI genes: 4,300 and 4,142 genes, 3,798 pairs (2,164 identical proteins, 1,634 by BLAST) in 8.7 s in Node. Of the 3,536 gene names found once in each genome, 3,527 (99.7%) are paired with the gene of the same name, 3 with another gene, 6 not paired. ompT (deleted in BL21) and the T7 RNA polymerase gene of the DE3 prophage (ECD_RS03710) come out as unique, lacZ as shared. 53 stretches line up, 7 turned round, the largest 378 genes. Start codons: 3,708 of 3,798 pairs (97.6%) start at the same place. In the browser: 10 s with the NCBI gene files, 26 s with Prodigal (3,844 shared, 475 and 429 unique). Unit tests 58 passed (`compare.test.ts`), svelte-check 0 errors, build OK, Playwright 31 passed (new compare test), pytest 18 passed. Checked at 1366 and 360 wide, light and dark; the exported PNG checked by eye (the second genome's name used to sit on the bands, fixed).
- Chat 8 delivered (Gene prediction and genome features): gene prediction, tRNA, CRISPR, resistance genes, genome map, ORF Sorter link, NCBI comparison.
  - Decided by the user on 2026-12-08: compile Prodigal to WebAssembly (option A) with Docker; use ARAGORN, PILER-CR and AMRFinderPlus (not CARD, whose data needs a licence for commercial use). pyrodigal has no browser build (not in Pyodide, no WebAssembly wheel on PyPI).
  - `tools/genomes/build_wasm.py` downloads Prodigal 2.6.3, ARAGORN 1.2.41 and PILER-CR 1.06 (SHA-256 pinned) and compiles them with Emscripten 3.1.74 in Docker (`emscripten/emsdk:3.1.74`, about 2.8 GB on disk; delete the image to free the space). Output is committed in `frontend/src/tools/genomes/wasm/` (Prodigal 11 MB, 0.6 MB compressed; the others about 0.1 MB compressed), so normal builds need no Docker. PILER-CR builds as C++14 without its Linux, Unix and Windows utility files.
  - Frontend (`frontend/src/tools/genomes/`): one worker (`genomes.worker.ts`, `wasm.ts`) runs the programs; `GenomeFeaturesPage.svelte` is shared by Gene prediction, tRNA and CRISPR (each page can also find the other features). Under 20 kb Prodigal switches to its short-sequence mode by itself. Genome map (`map.ts`, `GenomeMap.svelte`): ruler, lanes for genes on each strand, tRNA, CRISPR and resistance genes; drag, Ctrl and scroll, pinch, keys; tap or a table row shows details; a gene shows its protein and opens it in Protein properties, Domains or Structure. Exports: all features GFF3, proteins, gene sequences, Prodigal GFF, TSV, map SVG and PNG.
  - ORF Sorter: "Open in ORF Sorter" saves the genome and the Prodigal GFF3 to the project and ORF Sorter analyses them at once (postMessage `bioloom-analyse`, confirmed by `bioloom-received`; the session key `bioloom-orf-open` stays until confirmed). `core/io.py` reads Prodigal's partial=10/01 as a cut 5' end. ORF Sorter texts no longer say GeneMark only.
  - CSP: `script-src` now has `'wasm-unsafe-eval'` (WebAssembly only, no JavaScript eval). Settings > About lists the programs inside BioLoom with licences and source links; `frontend/public/licenses/GPL-3.0.txt`.
  - Resistance (`ResistancePage.svelte`, also an "Also find" option on Gene prediction): Prodigal finds the genes, BLAST compares their proteins with the AMRFinderPlus database, then AMRFinderPlus's own `amr_report` (4.2.7) makes the calls, with the same settings as `amrfinder -p` (blastp-fast, word size 5, e-value 1e-10, coverage 0.5, core genes). Not done in the browser, and said on the page: matches found only by the HMM family models (that library is 230 MB) and point mutations (need the species). Results: tile, drug classes, map lane, table, picked panel (method in plain words, identity, coverage, link to the NCBI reference protein, protein hand-off), AMRFinderPlus TSV export.
    - Build: `build_wasm.py` also compiles `amr_report` from the pinned AMR source (patches: a member named `stderr` clashes with musl's macro, a stub `execinfo.h`, and the 64-bit `size_t` assert removed, since WebAssembly is 32-bit; output checked equal below). BLAST is the biowasm build of BLAST 2.17.0 (MIT build of public domain NCBI code), pinned by SHA-256 and turned into an ES module (`wasm/blastp.mjs`, 12.7 MB, 4.5 MB compressed). The user approved shipping this biowasm build on 2026-12-08.
    - Database 2026-10-29.1 from the official `ncbi/amr:4.2.7-2026-10-29.1` image, in `frontend/public/amr/` (about 6 MB, 1.3 MB compressed). The BLAST index is rebuilt as format 4: the default format 5 has an LMDB file that 32-bit WebAssembly cannot read. BLAST, `amr_report` and the database load only when the step runs; on phones or mobile data the page asks first ("up to 20 MB"), once. With `core.autocrlf` a Windows checkout may turn the database text files to CRLF, so the worker, `run_wasm.mjs` and the test turn them back to LF before `amr_report` reads them.
    - `.d.mts` type files next to each program replace the `@ts-expect-error` lines.
  - For the release (Chat 11): the deployed site must also serve `web/` (ORF Sorter) and `sample_data/NZ_CP154657.1_Mycobacterium_tuberculosis_TDR188.fasta` (the Example genome button fetches it); today only the Vite dev and preview servers serve them. `web/_headers` has `frame-ancestors 'none'` and `X-Frame-Options: DENY`, which would block the embedded ORF Sorter on the live site.
  - Checks: the WebAssembly Prodigal gives byte-identical GFF to a native gcc build of the same source on all four sample genomes (M. tuberculosis 4,102 genes, E. coli 4,319, B. subtilis 4,226, S. aureus 2,631), 3 to 13 s each in Node, about 20 s for M. tuberculosis in the browser. `tools/genomes/crosscheck.py` against the NCBI RefSeq annotation (pseudogenes left out): same stop codon for 96.2% / 96.0% / 97.5% / 92.7% of NCBI genes (95.9% of all 15,218), same start and stop 76.2% / 90.4% / 88.4% / 82.2% (84.7%). ARAGORN finds every NCBI tRNA (tRNAscan-SE) in all four (45/45, 86/86, 86/86, 59/59) plus a few more. PILER-CR finds both NCBI CRISPR regions in M. tuberculosis and the two known CRISPR loci of E. coli K-12 (not marked in that NCBI file). Resistance: the WebAssembly BLAST plus `amr_report` give byte-identical reports to native `blastp` plus `amr_report` (no HMM) on all four genomes; against the full native AMRFinderPlus (with HMMs) `crosscheck.py` finds the same 3 / 0 / 5 / 1 genes, and only B. subtilis has 3 more (bla, blaOXA, fosM), all HMM-only. About 30 s for M. tuberculosis in the browser (genes 10 s, BLAST 24 s). Unit tests 52 passed (`genomes.test.ts` runs the committed WebAssembly, BLAST and AMRFinderPlus too), pytest 18 passed, Playwright `e2e/bioloom-genomes.spec.ts` 4 passed, build OK and WebAssembly runs under the production CSP. Checked in the browser at 1366 and 360 wide, light and dark; the map PNG export checked by eye.
- Chat 7 delivered (Proteins section, `frontend/src/tools/proteins/`, manifest `tools/proteins/plugin.json`):
  - Structure: the ORF Sorter 3D viewer ported to Svelte (`StructureView.svelte`, 3Dmol.js from `app/3Dmol-min.js`, loaded by `mol3d.ts`), same controls (wheel zoom at the pointer, left drag moves, right drag turns, touch), styles, surfaces, legend (pLDDT, chains or N to C) and source card. Gets a structure by PDB ID (RCSB mmCIF), UniProt accession (AlphaFold DB model), from a sequence (ESMFold, up to 400 aa), or from a file (.pdb, .ent, .cif, .mmcif). Asks before big entries (over 120,000 atoms, or 20,000 on mobile data). Exports the file and a PNG picture with a white background, caption and colour key.
  - Protein properties: mass (average and monoisotopic), pI, charge at pH 7, extinction coefficients, instability, aliphatic index, GRAVY, aromaticity, composition bars, Kyte-Doolittle hydropathy plot (window 5, 9, 13 or 19; stretches that could cross a membrane are shaded at 19). Many proteins at once give a paged table. Exports CSV, SVG, PNG. Same methods as ExPASy ProtParam (`protparam-data.ts` generated from Biopython by `tools/proteins/make_tables.py`).
  - Domains: a UniProt accession is looked up in the InterPro API (instant); any other sequence is scanned with InterProScan at EBI (2 to 5 minutes). Domain map with one lane per kind, member database matches optional, click a bar for details. Exports TSV, GFF3, SVG, PNG.
  - Signal peptide: Phobius at EBI, up to 100 proteins. Why Phobius: it is free, public, well cited, and predicts signal peptides and membrane helices together so the two are not mixed up. SignalP 6 and DeepTMHMM have no free public API (licence or sign-in needed), and no reliable method runs in the browser. Shows a sentence, a topology picture (outside, membrane, inside), the n, h and c regions. Exports TSV, GFF3, SVG, PNG.
  - Each tool has its own walkthrough. `connect-src` now also allows `https://api.esmatlas.com` (`TOOL_ORIGINS` in `vite.config.ts`). EBI jobs share `alignment/jobs.ts` (now also `iprscan5` and `phobius`) and the new `EbiStatus.svelte` card.
  - Fixed: a missing space in the EBI status line ("Job ID" ran into the ID) on Multiple align and BLAST; on phones, links inside sentences got the 44 px button height and spread the lines apart.
- Checks Chat 7: `tools/proteins/crosscheck.py` against Biopython 1.88 on 3,994 sample genome proteins plus 300 random ones: mass, monoisotopic mass, pI, charge at pH 7, instability, GRAVY, aromaticity, extinction coefficients and the hydropathy profile all equal (largest difference 1.2e-8 Da). Frontend unit tests 46 passed (new `proteins.test.ts` with saved live replies: InterPro for p53, InterProScan for haemoglobin alpha, Phobius for glycophorin A), Playwright `e2e/bioloom-proteins.spec.ts` 6 passed (services mocked, 360 wide check), svelte-check no errors in app code (2 errors inside `node_modules/esrap` types, already there), production build OK. Live in the browser: 4HHB from RCSB, P69905 from AlphaFold, ESMFold for glycophorin A (average pLDDT 59.2), InterPro for p53 (9 entries, 13 member matches), Phobius for glycophorin A (signal 1-19, helix 92-114, the same as UniProt). Checked at 1366 wide and 360 wide, light and dark. Exported domain map and topology pictures measured at 360 and 1000 wide: no clipped or overlapping labels.
- EBI contact email (decided by the user on 2026-12-07): jobs send `bioloom.app@gmail.com`, set once as `EBI_DEFAULT_EMAIL` in `frontend/src/lib/config.ts`. Settings > Online jobs has an optional "Contact email for EBI jobs" field (saved in localStorage `bioloom-ebi-email`); a valid saved address is used instead. Live tests on 2026-12-08: Clustal Omega and MUSCLE aligned the 12 globins in the app, EBI BLAST of HBA_HUMAN against Swiss-Prot returned 50 hits (P69905 at 100%, E 2.1e-100). The earlier EBI block had lifted.
- Chat 6 delivered (Alignment section, `frontend/src/tools/alignment/`, manifest `tools/alignment/plugin.json`):
  - Pairwise align: global (Needleman-Wunsch) or local (Smith-Waterman) with affine gaps (Gotoh), in the worker. Matrices BLOSUM45/62/80, PAM30/70/250, NUC.4.4, or match/mismatch (`matrices.ts` is generated from Biopython). Defaults as EMBOSS needle and water (gap 10/0.5, free end gaps for global). Up to 60 million cells. Exports an EMBOSS-style report and aligned FASTA.
  - Multiple align: Clustal Omega or MUSCLE at EBI (default), or a quick progressive aligner in the browser that works offline (k-mer UPGMA guide tree, second pass with corrected distances, profile alignment with cheaper gaps in gappy columns; up to 500 sequences of 10,000 letters). Why not WebAssembly: no browser build of Clustal Omega or MUSCLE exists; Kalign has one (biowasm), but shipping a third-party binary needs the user's OK first. Viewer: wrapped blocks drawn only when visible, Clustal colours, Clustal marks, conservation bar, identity table. Exports aligned FASTA, Clustal, PHYLIP (unique 10-letter names), guide tree; opens in Tree.
  - BLAST: NCBI BLAST URL API (nr, core_nt, RefSeq, Swiss-Prot, PDB; organism filter) or EBI's NCBI BLAST+ (UniProt, UniRef, PDBe, AlphaFold DB, ENA). NCBI sends no CORS header, so NCBI only works in the desktop app: `/api/proxy` now allows `https://blast.ncbi.nlm.nih.gov/Blast.cgi` and nothing else on that host (https only). NCBI is checked once a minute, as NCBI asks. Status, request ID, timer, Cancel; the last search is kept for a day and can be reopened. Results: hit map, paged hit table, alignments; exports CSV, text alignments, FASTA of hit regions (opens in Multiple align).
  - Tree: neighbour joining or UPGMA from aligned FASTA, Clustal or PHYLIP (unaligned input is aligned in the browser first), or draws a pasted Newick tree. Distances p, Jukes-Cantor, Kimura 2-parameter, Poisson, Kimura protein (gaps skipped pair by pair). Bootstrap 100 to 1,000 with a fixed seed. Midpoint or outgroup root. Exports Newick, SVG, PNG, distance matrix (CSV, PHYLIP).
  - Tree pictures: labels are measured so nothing runs past the edges (the user saw a clipped "100" in an export); the support of a two-way root is shown once; numbers on very short branches move right of the node. `frontend/tests/alignment.test.ts` fails if any label leaves the picture.
  - Shared: `createRunner(makeWorker)` takes the worker file; each `SequenceInput` has its own job channel (two boxes on one page used to cancel each other's summary); `ResultActions` takes Blob outputs (PNG). New handoff kind `alignment`.
  - Fixed: the desktop server's `/api/locations` crashed (KeyError "projects") whenever a Desktop folder existed, so the projects folder suggestions never loaded.
- Checks Chat 6: `tools/alignment/crosscheck.py` (needs a venv with `biopython pyfamsa`):
  - Pairwise scores identical to Biopython PairwiseAligner on 954 alignments (86 protein pairs x 3 matrices x 3 modes, 30 DNA pairs x 2 schemes x 3 modes); every returned alignment re-scores to its score.
  - Multiple align (in-browser) against FAMSA: globins 98.5%, RecA 93.9%, DnaA 84.4%, FtsZ 87.2% (held out) of FAMSA's aligned pairs. Simulated DNA with a known true alignment: 82.8% of true pairs (FAMSA 85.1%); held-out simulation 76.9% (FAMSA 83.4%). So the quick aligner trails on hard, indel-rich DNA; the page says so and Clustal Omega is the default. A MUSCLE-style refinement pass was tried and made results worse, so it was removed.
  - Distances identical to the formulas written again in Python; neighbour joining gives the same groups and branch lengths as Biopython (8, 15 and 30 leaves, differences under 1e-6 from Newick rounding).
  - BLAST parsing: unit tests on NCBI JSON2_S and EBI JSON shapes. A live NCBI reply could not be saved: NCBI left three test searches on WAITING for over an hour on 2026-12-07. The cross-check compares a saved `frontend/tests/fixtures/blast_ncbi_*.json` with NCBI's tabular output (`.tsv`) when those files exist, and the saved live EBI reply `blast_ebi_hba.json` with EBI's own table (`blast_ebi_hba.tsv`): 5 of 5 hits match.
  - Other checks: pytest 18 passed (new `tests/test_proxy.py`), frontend unit tests 36 passed (new `alignment.test.ts`), svelte-check 0 errors, Playwright `e2e/bioloom-alignment.spec.ts` 5 passed (EBI replies mocked). Tried in the browser at 1366x768 and 375 wide, light and dark; tree PNG export opened and checked by eye; NCBI submission through the desktop server works (request accepted, status shown).
- Chat 5 delivered (Sequences section, `frontend/src/tools/sequences/`, manifest `tools/sequences/plugin.json`):
  - Eight tools, all marked ready: Reverse complement, Translate (6 frames or coding sequence, all NCBI genetic codes), Find ORFs (like NCBI ORFfinder: start codon mode, minimum length, strands, map, paged table, protein view), GC content (sliding window chart, GC skew, cumulative skew), Codon usage (classic 4x16 table: per 1000, count, fraction, RSCU), Restriction sites (61 common enzymes incl. BsaI, BsmBI, SapI; linear or circular; map; fragments), Primer design (design a pair around a region, or check pasted primers: Tm, GC, hairpin, dimers, reaction conditions), Sequence stats (DNA, RNA or protein; N50/L50; composition; mass).
  - Science is pure TypeScript: `dna.ts`, `enzymes.ts`, `primers.ts`. Every job runs in a web worker (`seq.worker.ts`, `runner.ts`, `job.svelte.ts`) with a progress bar and Cancel, so the page never freezes. A 4.4 Mb genome: parse 33 ms, all ORFs under 1 s.
  - Shared UI: `SeqTool.svelte` (layout and shared styles), `SequenceInput.svelte` (paste, Load file, From project, Example, record picker; inputs over 200 KB show as a file card instead of a text box), `ResultActions.svelte` (Copy, Download, Save to project, Open in another tool). Examples come from the sample M. tuberculosis genome (`examples.ts`).
  - Each tool has its own walkthrough (`sequenceWalkthroughs` in `lib/walkthrough.ts`).
  - Shell fix: the open tool is no longer rebuilt when the app finishes its start-up check (`routeKey` in `App.svelte`), which used to wipe text typed in the first moment.
- Checks Chat 5 (what was compared, all passed): `tools/sequences/crosscheck.py` runs the app's code on the sample M. tuberculosis genome (4,431,121 bp) and compares with Biopython 1.88 and Primer3 2.4:
  - Reverse complement (with IUPAC codes), translation in 6 frames for 13 genetic codes, GC (65.6275%) and GC skew windows, DNA, RNA and protein mass, codon counts: identical to Biopython.
  - Restriction sites: 61 enzymes, 350,097 cuts on the linear genome and all enzymes on a circular 5 kb piece: identical to Bio.Restriction.
  - ORFs: 68,691 ORFs (bacterial code, 75 nt or more) identical to an independent finder; all 3,895 annotated genes in the sample GFF3 share their stop codon with a found ORF; ORF proteins identical to Biopython's CDS translation. The longest ORF (4,151 aa) matches the known size of pks12.
  - Primer Tm: 300 random oligos, identical to Primer3 calc_tm (largest difference 0.000 °C). Hairpin and self dimer warnings agree with Primer3 for 95% and 94% of oligos (BioLoom's values are simpler estimates, said so in the UI).
  - Hemoglobin alpha (P69905): 142 aa, 15,257.36 Da (UniProt lists 15,258).
  - To rerun: make a venv with `biopython primer3-py`, then run `tools/sequences/crosscheck.py` with that venv's Python.
- Other checks Chat 5: pytest 15 passed, frontend unit tests 23 passed (new `frontend/tests/sequences.test.ts`), svelte-check 0 errors, Playwright 15 passed (new `e2e/bioloom-sequences.spec.ts`, includes a 360 wide phone check of all eight tools). Tried in the browser at 1366x768 and 375 wide, light and dark, the full genome in Find ORFs and GC content, the production build (CSP allows the worker), and the desktop server (save asks for a projects folder when none is set).
- Chat 4 delivered (Search hub, `frontend/src/tools/search/`, manifest `tools/search/plugin.json`):
  - One search box queries NCBI Gene, Protein, Nucleotide and Genome (assembly), UniProt, RCSB PDB, AlphaFold DB and Ensembl at the same time. Each source loads on its own with a spinner, count chip, "Show more" paging and a "Try again" button when it fails.
  - `sources.ts`: query parsing (species words like human, mouse, E. coli; UniProt, PDB, Ensembl and NCBI IDs), request URLs and reply parsers, all pure and unit tested (`frontend/tests/search-sources.test.ts`, fixtures in `frontend/tests/fixtures/`, run `npm --prefix frontend test`).
  - `client.ts`: fetch with timeouts and cancel, NCBI spaced to under 3 calls a second with retry (NCBI's rate limit reply has no CORS header), Ensembl spaced too.
  - UniProt fallback: when rest.uniprot.org does not answer in 8 s (it timed out from this PC during Chat 4), results come from EBI Search (ranking) plus the EBI Proteins API (entries), and the app skips rest.uniprot.org for 5 minutes.
  - AlphaFold DB has no text search, so its results are the models for the top UniProt hits. Ensembl knows gene symbols only, so name searches use the symbols NCBI Gene found. Ensembl here has no bacteria, and the page says so.
  - Detail panel (full screen on phones): fields, function text (UniProt), Save to project (FASTA, mmCIF or PDB) with a size warning for big downloads or mobile data, "Open in" for tools that accept that data (`lib/handoff.ts`, `accepts` in `lib/tools.ts`), link to the source site.
  - Genome downloads list sequences with NCBI Datasets (NCBI ELink for assemblies was failing) and fetch them from E-utilities (up to 200 pieces).
  - Shell: tool pages load through `lib/tool-pages.ts`, tool walkthroughs come from a table in `lib/walkthrough.ts` and show the tool's own icon. Home lists the ready tools.
  - Security: the production build adds a CSP meta tag (`cspPlugin` in `frontend/vite.config.ts`) with the inline script hash and only the search domains in `connect-src` (list in `SEARCH_ORIGINS`).
- Checks Chat 4: pytest 15 passed, frontend unit tests 11 passed, svelte-check 0 errors, Playwright 11 passed (new `e2e/bioloom-search.spec.ts` replays saved replies, one source failing on purpose). Live tests in the browser: "dnaA" (E. coli dnaA gene saved: 1,404 bp, GTG start, minus strand), "insulin human" (INS first in NCBI Gene, P01308 first in UniProt), "P69905" (UniProt FASTA 142 aa, AlphaFold PDB saved), "1A3N" (X-ray 1.80 Å, mmCIF 561 KB saved), GCF_000005845.2 genome saved (5 MB). Checked at 1366x768 and 375 wide, light and dark, in the production build and through the desktop server.
- Chat 3b delivered:
  - Phone and tablet layout: sidebar becomes a drawer ("Open menu"), pages fit 360, 412 and 768 wide. Tests in `e2e/bioloom-mobile.spec.ts`.
  - PWA: `frontend/public/manifest.webmanifest`, maskable icons, offline shell worker `bioloom-sw.js`, install prompt (`InstallPrompt.svelte`).
  - ORF Sorter waits for a tap before its 12 MB download on phones or mobile data (`lib/network.ts`).
  - Privacy page at `/privacy`, linked from Settings. No cookie banner or "accept" step is needed: BioLoom sets no cookies and has no analytics or sign-in, only on-device storage of settings and projects (2026-12-08: page now says so, and lists InterPro, Phobius and ESMFold).
  - Android TWA: `android/build_aab.py` makes the upload key in `%USERPROFILE%\.bioloom\android\` (outside the repo), writes `frontend/public/.well-known/assetlinks.json`, and builds `android/BioLoom.aab` with Bubblewrap. The Android project is built in `%USERPROFILE%\.bioloom\android\twa` because Gradle breaks on the brackets in the repo path.
  - Play listing text, content rating and data safety answers: `play/STORE_LISTING.md`. Graphics: `play/graphics/`.
  - Fixed: opening a tool link straight away showed the welcome tour under the tool's key.
- Checks Chat 3b: `pytest` 15 passed, svelte-check 0 errors, Playwright 9 passed (shell, mobile, tablet, legacy embed), checked in the browser at 375 wide in light and dark.
- Steps you must do yourself (Google Play):
  1. Back up `%USERPROFILE%\.bioloom\android\bioloom-upload.keystore` and `keystore-password.txt` somewhere safe (USB stick and a password manager). Losing them means you cannot update the app.
  2. Done: `android/BioLoom.aab` is built and signed with the upload key. To rebuild later (raise `appVersionCode` in `android/twa-manifest.json` first), run `python android/build_aab.py`. The script clears the `NoDefaultCurrentDirectoryInExePath` setting and puts Bubblewrap's JDK on PATH for the build, because Gradle and jarsigner failed without that.
  3. Deploy the BioLoom site to orf-sorter.pages.dev (it must serve `/.well-known/assetlinks.json` and `/privacy`). Until then the app opens the old ORF Sorter site with a browser bar. Ask the agent to deploy.
  4. Create a Google Play Console developer account (one-time 25 USD fee, identity check).
  5. Create the app "BioLoom", fill the listing from `play/STORE_LISTING.md`, upload graphics from `play/graphics/`.
  6. Testing > Closed testing: create a track, add testers by email, upload `android/BioLoom.aab`. New personal accounts need 12 testers for 14 days before production.
  7. After the first upload, copy the App signing SHA-256 from Play Console into `assetlinks.json` next to the upload key, and redeploy.
- Chat 3 delivered:
  - Desktop launcher serves the built BioLoom shell from `frontend/dist` (Edge app window, ping/bye watchdog, Host/Origin check kept).
  - ORF Sorter embed on desktop uses native `app/orf_sorter_ui.html` at `/orf-embed/` (same Python API, no Pyodide).
  - Projects on desktop live in a user-picked folder (`.bioloom.json` per project); browser still uses IndexedDB.
  - Projects UI: Add files, Open in File Explorer, refresh. Folder starts empty (no auto-copy).
  - Settings (desktop): theme, 3D online/offline with red download warning, projects/input/output folders.
  - First-time desktop walkthrough: theme → projects folder → structures → tips.
  - NSIS `build/installer.nsi` renamed to BioLoom; art in `build/art/`; stage with `python build/stage_installer.py`.
  - Helpers: `Run BioLoom.bat`, `api/projects_fs.py`, `api/ui_files.py`, `tests/test_projects_fs.py`.
- Checks this step: `pytest` 12 passed, `npm --prefix frontend run check` OK, frontend production build OK, desktop server on :47311 served shell + `/api/env` + disk projects + Origin 403 + Settings/Projects in browser.
- Autopilot decisions (do not re-ask): keep teal/amber and ORF Sorter look; agent picks logo and structure; browser/WASM first; tool name "ORF Sorter" under Genomes; ask before Cloudflare login / deploy / push / delete; public APIs + optional NCBI key later; user tests Windows; do not skip tools; Learn = tips + teaching; stay on `*.pages.dev`; phone-friendly from now on.
- Run shell (web): `npm --prefix frontend run dev` then http://127.0.0.1:5173
- Run desktop: build once with `npm --prefix frontend run build`, then `Run BioLoom.bat` or `python app/orf_sorter.py`

## Brand (BioLoom)

- Publisher: Yahya Automation. Copyright: `© Yahya Automation`.
- Colours: teal `#0E7C74`, amber `#C9820A`, sidebar `#0F3B39` (same family as ORF Sorter).
- Logo (chosen by the user on 2026-12-08): "Bloom", six white and mint petals around an amber centre on a teal `#0E7C74` tile, flat and bold like the ORF Sorter icon. `python brand/make_logo.py` writes the SVG masters (`bioloom-app.svg`, `bioloom-app-small.svg` for 16 to 32 px, `bioloom.svg` flower only for light backgrounds, `bioloom-maskable.svg` for Android) and renders every PNG (16 to 1024), `favicon.png`, `favicon.ico`, `bioloom.ico` and `app/icons/bioloom.ico` with Chromium (`brand/render_svg.mjs`). Then run `python play/make_graphics.py` (Play feature graphic) and `python build/make_installer_art.py` (installer bitmaps).
- The Android app bundle still has the old icon until `android/BioLoom.aab` is rebuilt, which needs the new icons online first (bubblewrap reads `iconUrl` from the deployed site).
- Tool icons: small tiles (48 viewBox, a gradient tile in the section colour, one bold white picture with a pale tint for second parts and one gold `#FFD15C` cue), made by `python brand/make_icons.py`. Section colours are in `SECTIONS` and the tool to section map in `TOOL_SECTION` there; a new tool must be added to both GLYPHS and TOOL_SECTION. ORF Sorter keeps a solid teal tile with its ring. Shown at 34 px on cards and tool headers, 64 px in walkthroughs. Check them with `node brand/icon_sheet.mjs brand/icons out.png`. See `brand/icons/ICON_STYLE.md`.
- Sidebar icons (home, projects, settings, walkthrough) and coming-soon stay thin line icons from `python brand/make_brand.py`.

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
frontend/             BioLoom shell (Svelte). Chat 2 filled this out; Chat 3 desktop mode
  src/tools/<tool>/   One folder per tool UI (orf-sorter, search, sequences, alignment, proteins, genomes). Register in lib/tools.ts and lib/tool-pages.ts
                      Browser-only science lives in the tool folder as pure TS with unit tests (sequences/dna.ts)
  tests/              Frontend unit tests (node --test) and saved API replies
tools/<tool>/         Plugin manifest per tool (orf_sorter, search, sequences, alignment, proteins, genomes); crosscheck.py files check against Biopython (alignment/testdata/ holds the test sets)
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
build/                build.py, installer.nsi, stage_installer.py, art/, webhead/webtail
sample_data/
```

Chat 3b makes phone/tablet/PWA/Play Store packaging.

## How the two versions work

Desktop app: `python app/orf_sorter.py` (after `npm --prefix frontend run build`) starts a server on 127.0.0.1 (port 47310 or a free one) and opens the BioLoom shell in an Edge app window (`--app=` mode, maximised). Settings live in `app/bioloom_settings.json`. Projects live in the folder the user picks. ORF Sorter inside the shell uses the native UI at `/orf-embed/`. POST requests are refused unless they come from the app's own page (Host and Origin check).

Website: the same science code runs inside the browser with Pyodide for ORF Sorter. The BioLoom shell is the Svelte SPA; Projects stay in IndexedDB until Chat 3b/later. The UI checks `/api/env` (desktop false on the site) so folder and offline-structure settings stay desktop-only.

Structure lookups: UniProt -> RCSB PDB first, then AlphaFold DB, then ESMFold prediction from the protein sequence.

BioLoom shell: Svelte SPA at `/`. ORF Sorter tool page iframes `/orf-embed/`.

## Building the website

`index.html` is made from three parts: `app/orf_sorter_ui.html` + a web head (web-only meta tags, boot screen, service worker setup, download handler) + a web tail (web-only CSS and the NCBI sample loader). Run `python build/build.py` from the repo root (it uses `build/webhead.html` and `build/webtail.html`). It also writes `_headers` with SHA-256 hashes of the inline scripts for the CSP, so any change to inline script means rebuilding.

After building, the `web/` folder is deployed as is.

Deploying (from Chat 11): run `python build/make_site.py`, then deploy `build/site` to the Pages project `bioloom` and `build/site-orf-sorter` to the old project `orf-sorter` (it only redirects now). Commands are at the top of `build/make_site.py`. Do not deploy the bare `web/` folder any more. Ask before every deploy.

## Windows installer

NSIS script `build/installer.nsi` (makensis). Run `python build/make_installer_art.py` then `python build/stage_installer.py`. Put a trimmed python-build-standalone 3.12 for Windows in `build/stage/python/`, then from `build/` run `makensis installer.nsi`. Output: `BioLoom-Setup.exe`.

Stage includes `app/`, `core/`, `api/`, `desktop/`, `tools/`, `brand/`, `frontend/dist/`, `web/`, `sample_data/`, `installed.txt`, `LICENSE.txt`, and `app/icons/bioloom.ico`. Installs per user to `%LOCALAPPDATA%\Programs\BioLoom`, no admin needed. Shortcuts run `python\pythonw.exe app\orf_sorter.py`. Finish page: optional desktop shortcut and "Open BioLoom now". Not code signed (needs a paid certificate; Microsoft Trusted Signing is not open to individuals in Pakistan yet), so Windows shows a SmartScreen warning.

The installed app skips the "App folder" option for file places (it checks `installed.txt`).

## Rules for text in the UI and docs

- No em dashes. Capital letter after a colon.
- Plain words, no AI-sounding phrases.
- No teammate names in public material.
- Icons only where they help (download, refresh, folder, mouse hints), not on everything.

## Roadmap (next big step)

Grow ORF Sorter into BioLoom, a general bioinformatics workbench (any organism, but no heavy read assembly or RNA-seq). ORF Sorter becomes one Genomes tool.

Chat order: 2 shell (done) → 3 Windows desktop (done) → 3b mobile app and Google Play (PWA, TWA/Bubblewrap `.aab`, Play listing, privacy page, signing key outside the repo) → 4 Search → 5 Sequences → 6 Alignment → 7 Proteins → 8 gene prediction → 9 compare genomes → 9b coverage → 10 polish → 11 release → 12 accuracy checks for a paper.

Each step should be tested and released on its own.

Paper target later: NAR Web Server issue (free tool, no login) or a Bioinformatics Application Note. Needs accuracy checks against standard tools. Most journals ask authors to say how AI tools were used.
