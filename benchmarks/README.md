# Accuracy checks

These checks compare BioLoom's results with the standard tool for each job, on public test data. They are the evidence for the accuracy section of a paper (NAR Web Server issue or a Bioinformatics Application Note).

One command runs them all and writes a table and figures to `report/`.

## Run

From the repository root, once:

```powershell
python -m venv .venv-bench
.venv-bench\Scripts\pip install -r benchmarks/requirements.txt
docker build -t bioloom-bench benchmarks
docker pull ncbi/amr:4.2.7-2026-10-29.1
```

Then each time:

```powershell
.venv-bench\Scripts\python benchmarks/run_all.py
```

It takes about 6 minutes. To redraw the figures from the last run without running the checks again, add `--figures-only`.

Needs Node 22.6 or newer, because the checks run the app's own TypeScript and WebAssembly code, not a copy of it. Without Docker the comparisons with Clustal Omega, MAFFT, EMBOSS, native Prodigal and ARAGORN, and AMRFinderPlus are skipped and the rest still runs. The ExPASy ProtParam replies are saved in `tools/proteins/testdata/expasy/`, so only a run without those files needs the internet.

## What is compared

| BioLoom tool | Standard tool | Test data |
|---|---|---|
| Gene prediction (Prodigal, WebAssembly) | NCBI RefSeq annotation (PGAP); native Prodigal 2.6.3 | 4 bacterial genomes: M. tuberculosis TDR188 (NZ_CP154657.1), E. coli K-12 MG1655 (NC_000913.3), B. subtilis 168 (NC_000964.3), S. aureus NCTC 8325 (NC_007795.1) |
| tRNA genes (ARAGORN, WebAssembly) | tRNAscan-SE (in the NCBI annotation); native ARAGORN 1.2.41 | Same 4 genomes |
| CRISPR finder (PILER-CR) | NCBI annotation | Same 4 genomes |
| Resistance genes (AMRFinderPlus steps, WebAssembly) | Full AMRFinderPlus 4.2.7 with its HMMs | Same 4 genomes |
| Find ORFs, Translate, Reverse complement, GC content, Codon usage, Restriction sites, Sequence stats | Biopython 1.88 | M. tuberculosis genome (4.43 Mb) |
| Primer design | Primer3 2.4.0 | 300 random oligos |
| Pairwise alignment | Biopython PairwiseAligner; EMBOSS needle and water 6.6.0 | Globins, DnaA, RecA (Swiss-Prot); mutated DNA |
| Multiple alignment (in the browser) | Clustal Omega 1.2.4, MAFFT 7.505, FAMSA; the true alignment of simulated families | Globins, DnaA, RecA, FtsZ (Swiss-Prot); 2 simulated DNA families; 1 simulated protein family |
| Trees and distances | Biopython; formulas written again | Simulated alignment; random trees |
| BLAST (reading results) | EBI's own result table | Saved EBI BLAST reply |
| Protein properties | ExPASy ProtParam web server; Biopython ProteinAnalysis | 20 UniProt proteins; 3,994 M. tuberculosis proteins and 300 random proteins |
| RNA structure (RNAfold, WebAssembly) | Native RNAfold 2.7.2 | miR-21 hairpin, tRNA-Phe, 40 random RNAs |

The Search tools (NCBI, UniProt, PDB, Ensembl and others) show what those databases return, so they have no accuracy check of their own. Their reply readers are covered by the unit tests in `frontend/tests/`.

## Files

- `run_all.py`: runs every `tools/*/crosscheck.py`, then makes the table and figures.
- `record.py`: the small helper each check uses to write its result rows.
- `Dockerfile`: the standard tools, at fixed Ubuntu 24.04 package versions.
- `requirements.txt`: the Python packages.
- `report/`: the output (`results.md`, `results.csv`, `results.json`, `figures/`, `logs/`, `environment.txt`).
- `RESULTS-explained.md`: what the results mean, in plain words.
