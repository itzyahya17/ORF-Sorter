# Cursor prompts for BioLoom (bioinformatics workbench)

How to use this:
- One prompt = one new chat in Cursor (Agent mode). Run them in order.
- Wait for each chat to finish, test the result yourself, then start the next one.
- If a chat gets long and starts making mistakes, start a fresh chat and say: "Read PROJECT_NOTES.md and AGENTS.md, then continue the current step."
- Every chat ends by updating PROJECT_NOTES.md and committing, so nothing is lost between chats.
- Use the strongest model for chats 1 to 10 (and 1b). Use Auto for small fixes.
- From chat 4 on, every new tool must follow the structure set up in chat 1b: logic in core with tests, UI in its own tool folder.

Before chat 0, do this yourself once:
1. Open the folder `C:\Users\itzya\OneDrive\Desktop\ORF-Sorter (GitHub)` in Cursor.
2. Open the terminal (Ctrl + `) and run `npx wrangler login`, then sign in to Cloudflare in the browser that opens.

---

## Autopilot mode (use this instead of pasting each chat)

Cursor can't open new chats by itself, but it can work through all the steps in one go and keep its place in PROJECT_NOTES.md. When a chat gets too long, you only open a new chat and type `continue`.

Paste this once, in a new Agent chat, after chat 0 is done:

```
Read PROJECT_NOTES.md, AGENTS.md and "Cursor prompts - BioLoom.md".

Work through the chats in that file in order, starting from the first one not marked done in PROJECT_NOTES.md. Do them yourself one after another without waiting for me between steps.

Keep a "Progress" section at the top of PROJECT_NOTES.md: which chat you are on, what is done, what is next. Update it and commit after every finished step, so a new chat can pick up exactly where you stopped.

Only stop and ask me when:
- a step in the file says to wait for my choice (name, logo, structure plan, which option to use),
- something needs me (signing in, testing on Windows, money, anything outside this PC),
- you would deploy, push to GitHub, or delete files,
- you are stuck after trying two different fixes.
Ask all your questions together in one message, then wait.

If this chat gets long or you start losing track, update the Progress section, commit, and tell me: "Start a new chat and type continue."
```

When a chat fills up, start a new one and type only:

```
continue
```

(AGENTS.md tells every new chat to read PROJECT_NOTES.md first, so it finds its place.)

To approve less often: in Cursor Settings, turn on auto-run for terminal commands, but keep `git push`, `wrangler`, `rm` and `del` on the deny list, so it still asks before pushing, deploying or deleting.

---

## Chat 0: Rules and check-up

```
Read PROJECT_NOTES.md fully.

1. Create AGENTS.md in the repo root with the standing rules for every future chat:
   - Read PROJECT_NOTES.md at the start of every chat.
   - No em dashes in any text. Capital letter after a colon. Plain, simple wording, no marketing words.
   - No teammate names anywhere. Publisher is "Yahya Automation", copyright line "© Yahya Automation" (no year).
   - Icons only where they help understanding, not on everything.
   - Never edit web/index.html by hand; rebuild with python build/build.py.
   - Never deploy, push, or delete anything without asking me first.
   - Test every change in the browser (and the desktop app when it is affected) before telling me it is done.
   - Quality bar for every tool: easy to use without reading docs, clean layout, works in light and dark mode, fast. No lag when typing, scrolling, switching tools or opening the app; long jobs run in a worker with a progress bar and never freeze the page; big results load in pages or virtual lists. Sharp icons and images (SVG or high resolution), nothing blurry.
   - Everything works on phones and tablets too: responsive layout, touch friendly controls, no hover-only features, and heavy tools warn before large downloads on mobile data.
   - Every tool has its own small icon, in one consistent icon style across the app.
   - Every tool has a short walkthrough that plays the first time it is opened (general tips on how to use it, not settings). It can always be replayed.
   - At the end of every chat, update PROJECT_NOTES.md (what was done, what is next) and make a git commit.
   - If my message is just "continue", read the Progress section of PROJECT_NOTES.md and carry on from there using "Cursor prompts - BioLoom.md".
2. Check the project runs: start the desktop app with python app/orf_sorter.py, and build the website with python build/build.py and serve the web folder locally. Tell me if anything is broken.
3. Do not change any features in this chat.
```

## Chat 1: Name and logo

```
Read PROJECT_NOTES.md and AGENTS.md.

The project is growing from ORF Sorter into a general bioinformatics workbench (scope and roadmap are in PROJECT_NOTES.md). ORF Sorter becomes one tool inside it.

1. The name I picked is: BioLoom. Check it is not already used by a known bioinformatics tool and whether a .com, .app or .dev domain looks free. If there is a real clash, tell me and suggest 3 close alternatives, then wait for my choice.
3. Then make 3 logo ideas as SVG files and show them to me. Simple, works at 16px and large, fits a teal and amber colour palette like the current app.
4. Wait for me to choose. Then export the chosen logo as SVG, PNG sizes 16, 32, 64, 192, 256, 512, a favicon, and a Windows .ico.
5. Design the icon style for the tools (line weight, corner style, colours) so every tool icon looks like part of one set, and make the icons for all tools planned in this file.
6. Update PROJECT_NOTES.md with the name, logo and icon files, and commit.
```

## Chat 1b: Proper project structure

```
Read PROJECT_NOTES.md and AGENTS.md.

Right now ORF Sorter is two big files (orf_sorter.py and orf_sorter_ui.html). Before building the workbench, plan a proper structure the way a real software team would, so every part is separate and can be tested and changed on its own. Plan it, explain it to me in simple words, and wait for my OK before moving any code.

What I want:
1. core: the science code as a Python package (parsing files, sorting genes, statistics, and later every tool's logic). No UI code in it. Unit tests for it with pytest.
2. api: one thin layer that turns requests into calls to core. The same api code is used by the desktop app's local server and by the browser (Pyodide worker), so there is one backend, not two copies.
3. frontend: TypeScript with Vite and a component framework (pick Svelte or React and tell me why). A shared design system (colours, buttons, icons, layout) and one folder per tool, so tools do not depend on each other.
4. desktop: the launcher, local server and window code, plus the installer files.
5. tools are plugins: each tool registers itself (name, icon, section, page, core functions), so adding a new tool does not mean editing the whole app.
6. tests and checks: unit tests for core, a few end-to-end tests of the UI (Playwright), linting and formatting, and a GitHub Actions workflow that runs them on every push.
7. A clear folder tree in PROJECT_NOTES.md, and short README files only where they help.

After I approve: move the ORF Sorter code into this structure without changing what it does, make sure every test passes, check the website and desktop app still work exactly as before, update PROJECT_NOTES.md and AGENTS.md (add "follow the project structure in PROJECT_NOTES.md" as a rule), and commit.
```

## Chat 2: The new app shell (website first)

```
Read PROJECT_NOTES.md and AGENTS.md.

Build the new workbench shell as a website, in a new folder (keep the current ORF Sorter site and files working, do not delete them).

1. Home screen with tool cards grouped by section: Search, Sequences, Alignment, Proteins, Genomes, RNA, Learn. Tools that do not exist yet show as "Coming soon".
2. Sidebar with the sections, a Settings page (theme light, dark, match computer), and the app name and logo.
3. A Projects layer: the user can create a project, and any tool can save files and results into it and open files from it. Store it in the browser (IndexedDB). Show project files in a panel that every tool can use.
4. Move ORF Sorter in as the first tool under Genomes, keeping every feature it has now (sample genome, genome map, gene table, 3D structures, start codon stats, downloads). Its results should save into the current project.
5. Same look and quality as the current ORF Sorter: clean, no scrolling on pages that fit on one screen, works in dark mode.
6. Walkthroughs: a short general walkthrough of the app the first time it opens (choices first, then tips, full screen, like ORF Sorter's), and a short walkthrough for each tool the first time that tool is opened. A "Walkthrough" button always in the left sidebar replays the walkthrough for whatever is on screen. Settings stay on the Settings page, not in walkthroughs.
7. Speed: the home screen shows in under a second on a normal laptop, Pyodide and big libraries load in the background and only when a tool needs them, and switching tools is instant.
8. Follow the project structure from chat 1b (core, api, frontend, desktop, tools as plugins). Keep the science in Python through Pyodide, a service worker, and strict security headers. Add tests for anything new.
9. Test it locally in the browser, including ORF Sorter with the sample genome, then show me screenshots.
10. Update PROJECT_NOTES.md and commit.
```

## Chat 3: The desktop app and installer

```
Read PROJECT_NOTES.md and AGENTS.md.

Make the new workbench run as a Windows desktop app, the same way ORF Sorter does now (local Python server, Edge app window opened full screen, first-time setup that covers the full screen and asks for choices first then gives tips).

1. The desktop app keeps the Projects layer in a projects folder the user picks, instead of the browser.
2. The input folder must start empty. Add files and Open in File Explorer buttons, and a refresh icon.
3. Settings: theme, 3D structures online or offline (with the red warning about download time and disk space), folders.
4. Update the NSIS installer in build/ for the new name and logo, with sharp setup images, a licence page, optional desktop shortcut, and "Open now" at the end.
5. Keep the safety check that refuses requests not coming from the app's own window.
6. Test what you can here and tell me exactly what I need to test on Windows.
7. Update PROJECT_NOTES.md and commit.
```

## Chat 3b: Mobile app and Google Play

```
Read PROJECT_NOTES.md and AGENTS.md.

Make BioLoom work as a proper mobile app and prepare it for the Google Play Store.

1. Check every page on phone sizes (360x800 and 412x915) and tablet size. Fix layout, touch targets, menus (sidebar becomes a drawer), and the 3D viewer controls for touch.
2. Make the website a full installable PWA: manifest, icons, offline app shell, install prompt.
3. Package it for Android as a Trusted Web Activity (Bubblewrap or PWABuilder), producing a signed .aab. Set up Digital Asset Links on the website so it opens without a browser bar.
4. Keep the signing key safe: store it outside the repo, add it to .gitignore, and tell me where it is and that I must back it up (losing it means I can never update the app).
5. Prepare the Play Store listing: short and full description, feature graphic, phone and tablet screenshots, privacy policy page on the website, content rating answers, data safety answers (files stay on the device).
6. Check memory use on a mid-range phone and make heavy tools load only when used.
7. Write the exact steps I must do myself in PROJECT_NOTES.md (Play Console account, closed testing, uploading the .aab).
8. Update PROJECT_NOTES.md and commit.
```

## Chat 4: Search hub

```
Read PROJECT_NOTES.md and AGENTS.md.

Build the Search tool: one search box that searches NCBI (Gene, Nucleotide, Protein, Genome), UniProt, RCSB PDB, AlphaFold DB and Ensembl at the same time, through their public APIs.

1. Results grouped by source with the useful fields shown clearly (name, organism, length, IDs), not raw data.
2. Clicking a result opens a detail view, with buttons to save the sequence or structure into the current project and to open it in other tools.
3. Handle slow or failed sources without breaking the page, and respect each API's rate limits.
4. Add the needed domains to the security headers only for what is used.
5. Test with searches like "dnaA", "insulin human", "P69905", "1A3N".
6. Update PROJECT_NOTES.md and commit.
```

## Chat 5: Sequence tools

```
Read PROJECT_NOTES.md and AGENTS.md.

Build the Sequences section. Each tool takes a sequence pasted in, loaded from a file, or opened from the project, and can save its output to the project.

Tools: reverse complement, translate (all 6 frames, choose genetic code), find ORFs, GC content with a sliding window chart, codon usage table, restriction sites with a map (common enzymes), primer design for a chosen region (Tm, GC, hairpin and dimer checks), and sequence stats.

1. Check results against known values or standard tools and tell me what you checked.
2. Clean layout for each tool, no clutter.
3. Update PROJECT_NOTES.md and commit.
```

## Chat 6: Alignment, BLAST and trees

```
Read PROJECT_NOTES.md and AGENTS.md.

Build the Alignment section.

1. Pairwise alignment (global and local) that runs in the browser.
2. Multiple sequence alignment: use a WebAssembly build of a standard aligner if one runs well in the browser, otherwise use the EBI Job Dispatcher REST API (Clustal Omega or MUSCLE). Tell me which you chose and why.
3. BLAST through the NCBI BLAST API, with job status shown while it runs and clear results (hits, identity, E-value, alignment view).
4. Phylogenetic tree from an alignment (neighbour joining), with a tree viewer and export to Newick and image.
5. Check results against the standard tools on a small test set and tell me what you checked.
6. Update PROJECT_NOTES.md and commit.
```

## Chat 7: Proteins

```
Read PROJECT_NOTES.md and AGENTS.md.

Build the Proteins section.

1. Structure viewer (reuse the 3D viewer from ORF Sorter, with the same controls, legend and source info).
2. Protein properties: molecular weight, isoelectric point, amino acid composition, hydropathy plot.
3. Domains and families from the InterPro API, drawn as a domain map along the sequence.
4. Signal peptides and transmembrane regions only if there is a reliable free method that can run in the browser or a public API. Check first and tell me.
5. Update PROJECT_NOTES.md and commit.
```

## Chat 8: Gene prediction and genome features

```
Read PROJECT_NOTES.md and AGENTS.md.

Upgrade the Genomes section so a user can start from just a genome FASTA.

1. Gene prediction with pyrodigal (Prodigal) running in Pyodide. Check first that it can run in the browser; if not, tell me the options before building.
2. Feed the predicted genes into ORF Sorter, so it no longer needs GeneMark output (GeneMark files still work).
3. Check what else can run in the browser for: tRNA genes, CRISPR arrays, antibiotic resistance genes (CARD). Tell me what is possible before building those.
4. Show every feature on the genome map.
5. Compare the gene predictions with the NCBI annotation of the sample genome and tell me how close they are.
6. Update PROJECT_NOTES.md and commit.
```

## Chat 9: Comparing genomes

```
Read PROJECT_NOTES.md and AGENTS.md.

Add a Compare genomes tool: load two or more genomes (with genes predicted or loaded), find shared and unique genes, show start codon use side by side, and draw a comparison view of the genomes. Export results as CSV and FASTA.

Keep it fast enough to run in the browser for bacterial genomes. Test with two E. coli strains.
Update PROJECT_NOTES.md and commit.
```

## Chat 9b: Coverage check (the everyday bioinformatics toolkit)

```
Read PROJECT_NOTES.md and AGENTS.md.

The workbench should cover the everyday work people do in bioinformatics, from beginners to researchers, so nobody has to jump between a dozen websites. Check each item below. If the app already does it, test it. If not, build it where it naturally belongs (Search, Sequences, Alignment, Proteins, Genomes, RNA, Learn), following the project structure.

Databases and retrieval:
1. NCBI search across all its databases with hit counts per database (E-utilities), and PubMed articles with title, authors, journal, year and abstract, filterable by year.
2. Proteins from UniProt: entry details, related proteins, PROSITE motifs.
3. DNA and genes from GenBank, ENA and DDBJ: description, IDs, symbol, type, organism, chromosome, length, and going from a protein to its gene.
4. Structures from PDB: method, resolution, macromolecule content, function, molecular weight, pI, classification, sequence, 3D view.
5. Genomes from Ensembl: chromosome counts and statistics for any species, gene location and details.
6. Non-coding RNA from RNAcentral and miRBase.

Analysis:
7. ORF finding and translation, with an optional step-by-step view (codons, genetic code table, lengths).
8. Gene prediction for prokaryotes (with start codon counts, largest and smallest gene) and, if any method can run in the browser or through a free API, for eukaryotes. If not, at least read and explain pasted GENSCAN or AUGUSTUS output.
9. Structure prediction: AlphaFold DB and ESMFold for proteins, RNA secondary structure (check if ViennaRNA can run in the browser), and a link to AlphaFold Server for full predictions.
10. Pairwise alignment (global and local), multiple sequence alignment (Clustal Omega, MUSCLE, T-Coffee), BLAST, and dot plots with window and threshold settings.
11. Protein analysis: molecular weight, pI, hydrophilic and hydrophobic %, domains and motifs (InterPro, Pfam, SMART).
12. Basic calculations with the working shown when asked: fragment size, GC content, translation, alignment scores.

Learn section:
13. Scoring matrices (PAM and BLOSUM viewer), alignment algorithms (Needleman-Wunsch and Smith-Waterman) with the scoring matrix filled in step by step, and short guides for reading dot plots, alignments and gene predictions.

Also:
14. Every tool names the well-known tool or database it matches (for example "same method as NCBI ORFfinder") and links to it.

Each of these is a proper tool held to the quality bar in AGENTS.md, with its own icon and walkthrough. Make a coverage table in PROJECT_NOTES.md (item, where it is in the app, tested yes or no). Update PROJECT_NOTES.md and commit.
```

## Chat 10: Polish and review

```
Read PROJECT_NOTES.md and AGENTS.md.

Go through the whole app as a careful reviewer:
1. Every page in light and dark mode, at 1366x768 and 1920x1080: no broken layout, no needless scrolling, consistent buttons and icons.
2. All text follows the rules in AGENTS.md.
3. Security: CSP is strict, nothing user-provided is inserted as HTML unescaped, outside APIs only where needed.
4. Speed: first load, big genomes, 3D structures.
5. Make a list of every problem found, fix them, and show me before and after screenshots of the important ones.
6. Update PROJECT_NOTES.md and commit.
```

## Chat 11: Release

```
Read PROJECT_NOTES.md and AGENTS.md.

Prepare the release. Ask me before each deploy.

1. Create a new Cloudflare Pages project for the workbench with wrangler and deploy it. The workbench replaces ORF Sorter: make orf-sorter.pages.dev redirect to the ORF Sorter tool inside the new app (keep /report working), and replace the old Windows app download with the new one.
2. Download page for the Windows app, fitting on one screen, like the current one.
3. Update the product report for the whole workbench (same style as the ORF Sorter report, PDF), MIT licence mentioned only in the report.
4. Short LinkedIn post text and a 20 to 30 second feature video plan.
5. Update PROJECT_NOTES.md and commit.
```

## Chat 12: Accuracy checks for a paper

```
Read PROJECT_NOTES.md and AGENTS.md.

I want to publish a paper about the workbench later (NAR Web Server issue or a Bioinformatics Application Note). Set up accuracy checks:
1. For each main tool, compare its results with the standard tool on public test data (for example, gene prediction against NCBI annotations, alignments against Clustal Omega, protein properties against ExPASy ProtParam).
2. Write a script that runs all checks and makes a results table and figures.
3. Explain the results to me in plain words so I understand them.
Update PROJECT_NOTES.md and commit.
```

For the paper itself: write it yourself with your teacher, using the results from chat 12. Ask the AI to help check and improve your draft, not to write it from scratch. Most journals ask you to state how AI tools were used, so mention it.
