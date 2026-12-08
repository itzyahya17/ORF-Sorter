# ORF Sorter

> **ORF Sorter is now part of BioLoom**, a free bioinformatics workbench with 36 tools (ORF Sorter, BLAST, alignment, primer design, gene prediction, protein and RNA structure and more). It runs in your browser: **[bioloom.pages.dev](https://bioloom.pages.dev)**

Sort predicted bacterial genes by their start codon, and explore the genome while you're at it.

Most genes start with **ATG**, but bacteria also start genes with **GTG**, **TTG** and a few rarer codons. ORF Sorter takes gene predictions from GeneMark (or NCBI), cuts every gene out of the genome, reads its first three bases and writes the standard (ATG) and alternative start genes into separate FASTA files. Around that it gives you a full desktop app: a genome map, a searchable gene table, start codon statistics and the real 3D structure of each protein.

**Use it in the browser:** [orf-sorter.pages.dev](https://orf-sorter.pages.dev) (nothing to install)  
**Windows app:** [Download the setup](https://orf-sorter.pages.dev/download)

![Overview](screenshots/overview.png)

Full write-up: [ORF Sorter product report (PDF)](docs/ORF%20Sorter%20-%20Product%20Report.pdf)

## What it does

- **Sorts genes by start codon** into `1 - Standard start genes (ATG).fasta`, `2 - Alternative start genes (GTG, TTG and others).fasta` and `3 - Incomplete genes (no clear start).fasta`, plus protein versions, one file per start codon, a gene table for Excel and a plain text summary.
- **Handles both strands.** Minus strand genes are reverse complemented before the start codon is read. Start codons follow the bacterial genetic code (NCBI translation table 11).
- **Genome map** with both strands, GC content and GC skew, so you can see the origin and terminus of replication. Zoom in and click any gene.
- **Gene table** with search (by name, product or DNA motif), filters and sorting. Each gene opens with its DNA, upstream region, Shine-Dalgarno site, protein and details.
- **3D protein structures.** For each gene the app finds the protein on UniProt and shows a lab solved structure from the RCSB PDB if one exists, otherwise the AlphaFold model, otherwise an ESMFold prediction. In Online mode a structure is fetched when you open its gene. In Offline mode (desktop app) every structure downloads in the background so all of them work without internet.
- **Start codon statistics**: counts, gene lengths, Shine-Dalgarno rates and stop codon use for each group.
- **History** of past analyses, so you can reopen one in a click.
- **Settings** page for the theme (light, dark or match the computer), the 3D structure mode and saved structures, and the input and output folders.
- **First-time setup** that asks a few questions (folders, online or offline, theme) and then shows how to use the app.

![3D structure of a gene](screenshots/gene-3d.png)

## Input files

Any of these work:

| What you have | Files to give it |
|---|---|
| NCBI annotation | GFF3 file + genome FASTA |
| GeneMark LST output | `.lst` file + genome FASTA |
| GeneMark gene sequences | the gene nucleotide FASTA (`.fnn`) on its own |

The app works out which file is which by itself. Sample data for *Mycobacterium tuberculosis* strain TDR188 (NCBI `NZ_CP154657.1`) is in `sample_data`, with more examples, including *Thermus aquaticus*, in `sample_data/More examples`.

## Running it

**Website:** open [orf-sorter.pages.dev](https://orf-sorter.pages.dev). The same Python program runs inside the browser (Pyodide), files are never uploaded.

**Windows app:** run `ORF-Sorter-Setup.exe` from the website. It installs for your account only, bundles its own Python and adds Start menu and Desktop shortcuts. Windows may warn about an unknown publisher the first time because the setup is not code signed.

**From the source:** you need **Python 3.8 or newer**. Nothing else to install: it only uses the Python standard library.

**Windows:** double click `Run ORF Sorter.bat`. The app opens in its own window, using your default browser if it is Chromium based (Brave, Chrome, Vivaldi), otherwise Edge and adds an ORF Sorter shortcut to your Desktop for next time. A short walkthrough helps you pick an input and output folder.

**macOS / Linux:**

```bash
python3 app/orf_sorter.py
```

Closing the window stops the app.

**Command line only** (no window, just the files):

```bash
python3 app/orf_sorter.py genes.gff3 genome.fasta -o results
```

## How it works

ORF Sorter is two files. `app/orf_sorter.py` holds all the logic and a small web server that only listens on your own computer (`127.0.0.1`). `app/orf_sorter_ui.html` is the interface, which opens in a browser app window and talks to that server.

1. The files are read and each gene's position is taken from the GFF3 or LST file (or straight from the gene FASTA).
2. Each gene is cut out of the genome. Minus strand genes are reverse complemented.
3. The first codon decides the group: ATG is standard; GTG, TTG, CTG, ATT, ATC and ATA are alternative; genes cut by the sequence edge and pseudogenes are kept apart as incomplete.
4. Everything is counted (GC, GC3, Shine-Dalgarno, stop codons, lengths, GC skew) and sent to the window, which draws the charts and tables.
5. 3D structures are looked up through UniProt, RCSB PDB, AlphaFold DB and ESMFold (when a gene is opened, or all in the background in Offline mode) and stored in `app/structure_cache`.

![Genome map](screenshots/genome-map.png)

## Project layout

```
ORF-Sorter/
├── Run ORF Sorter.bat        start the app on Windows
├── app/
│   ├── orf_sorter.py         program and local server
│   ├── orf_sorter_ui.html    interface
│   ├── 3Dmol-min.js          3D viewer (3Dmol.js, BSD licence)
│   ├── structure_map.json    UniProt links for the sample genome
│   └── icons/
├── web/                      the website (Cloudflare Pages). Deploy it together with the files from app/
├── installer/                NSIS script for the Windows setup
├── docs/                     product report (PDF)
├── sample_data/              example genome and gene predictions
└── screenshots/
```

## Credits

- 3D viewer: [3Dmol.js](https://3dmol.csb.pitt.edu/) (BSD 3-Clause licence, see `app/3Dmol-LICENSE.txt`)
- Structures and protein data: [RCSB PDB](https://www.rcsb.org/), [AlphaFold DB](https://alphafold.ebi.ac.uk/), [ESMFold](https://esmatlas.com/), [UniProt](https://www.uniprot.org/)
- Sample genome and annotation: [NCBI](https://www.ncbi.nlm.nih.gov/nuccore/NZ_CP154657.1), gene predictions by GeneMarkS-2+ in the NCBI PGAP pipeline

## Licence

MIT. © Yahya Automation
