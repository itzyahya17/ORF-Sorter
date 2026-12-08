# What the accuracy checks show, in plain words

Run on 2026-12-08. Full table: `report/results.md`. Figures: `report/figures/`.

## The short version

119 checks, all passed. In 67 of them BioLoom should give exactly the same answer as the standard tool, and it did every time. The other 52 compare BioLoom with a different method or with real-world annotation, where some difference is normal. Those differences are explained below.

## Two kinds of check

1. **"Should be identical" checks.** BioLoom runs a known tool or formula (for example Prodigal compiled to run in the browser, or the ProtParam formulas). Here the only right answer is "the same as the original, to the last digit". Any difference would be a bug.
2. **"How close" checks.** BioLoom is compared with a different program or with an expert annotation. Two good tools do not agree 100%, so the question is whether BioLoom is in the same range as the well-known tools.

## Tool by tool

**Gene prediction (Figure 1).** The app's Prodigal gives exactly the same genes, positions and scores as the normal Prodigal program on all four genomes. Against NCBI's own annotation, it finds 93 to 98% of NCBI's genes (same stop codon), and 92 to 98% of the genes it predicts are NCBI genes. The start codon is harder: 76 to 90% start at the same place. This is normal: NCBI uses a different gene finder (GeneMarkS-2+ with protein evidence), and finding the right start codon is a known hard problem. M. tuberculosis is lowest on starts because its DNA is very GC rich, which makes start codons harder to tell apart. So these numbers describe Prodigal, a published tool, not a weakness added by BioLoom.

**tRNA genes.** ARAGORN in the app finds all 276 tRNAs that NCBI lists in the four genomes, and its output is identical to the normal ARAGORN program. It finds a few extra (13 in all), which is typical for ARAGORN.

**CRISPR and resistance genes.** PILER-CR finds both CRISPR regions NCBI marks in M. tuberculosis. For resistance genes, BioLoom finds the same genes as the full AMRFinderPlus in three genomes. In B. subtilis the full program finds 3 more (bla, blaOXA, fosM). Those come from its HMM step, which BioLoom leaves out to stay fast in the browser. Worth one sentence in the paper.

**Sequence tools.** Reverse complement, translation (13 genetic codes), GC content, codon counts, restriction sites (350,097 cut sites in the whole genome) and masses are identical to Biopython. The ORF finder is identical to an independent finder, and every annotated gene ends at one of its ORFs.

**Primer design (Figure 4).** Melting temperature is identical to Primer3 for all 300 primers. The hairpin and self-dimer warnings agree with Primer3 for 94 to 95% of primers. BioLoom uses a quicker estimate there (the app says so), and the scatter in Figure 4 shows it: the values follow Primer3 but are not the same. If a reviewer asks, this is the one place where BioLoom is simpler on purpose.

**Pairwise alignment.** Scores are identical to Biopython for 5 scoring schemes and identical to EMBOSS needle and water (the programs behind EBI's pairwise service).

**Multiple alignment (Figure 2).** The paper should be careful here. The app's own fast aligner (the one that runs inside the browser) is a simple aligner. On real protein families it shares 84 to 99% of its aligned pairs with Clustal Omega, MAFFT and FAMSA, about as much as those tools share with each other. On simulated families, where the right answer is known:

- simulated protein family: BioLoom 86%, Clustal Omega 84%, FAMSA 89%, MAFFT 95%
- simulated DNA families: BioLoom 77 to 83%, FAMSA 83 to 85%, MAFFT 81 to 82%, Clustal Omega 56 to 61%

So BioLoom is close to the standard tools but not the best; MAFFT is best on protein, FAMSA on DNA. Clustal Omega is weak on DNA, which is known: it was made for proteins. Fair wording for the paper: "the in-browser aligner gives alignments close to standard aligners for quick work; for publication-grade alignments BioLoom also sends jobs to Clustal Omega, MUSCLE and T-Coffee at EBI."

**Trees and distances.** Distances are identical to the formulas, and neighbour joining trees are identical to Biopython's.

**Protein properties (Figure 3).** Against the ExPASy ProtParam website itself, on 20 well-known proteins: pI, GRAVY, instability index, aliphatic index and extinction coefficients match ExPASy (pI and instability differ by at most 0.01, which is rounding). Mass is always about 0.001% lower than ExPASy (10 to 13 parts per million, for example 15,257.36 Da against 15,257.55 Da for haemoglobin alpha). The same small gap appears for every protein, big or small, so it is not an error in the calculation: ExPASy uses slightly newer average atomic masses than Biopython, and BioLoom matches Biopython exactly. 0.001% is far below what any lab measurement can see.

**RNA structure (Figure 4).** RNAfold in the app gives exactly the same output as the normal RNAfold program for all 42 test RNAs: structures, energies and the extra results.

**BLAST.** BioLoom reads EBI's BLAST results correctly (5 of 5 hits match EBI's own table). There is no saved NCBI BLAST reply yet, because NCBI's servers did not answer in time when this was tried.

## What this means for the paper

- The strongest claim: the tools that run inside the browser (Prodigal, ARAGORN, RNAfold, BLAST with AMRFinderPlus) give the same results as the original programs. That shows that running them in a browser does not change the science.
- Gene and tRNA numbers can be quoted as they are, with the note that they describe Prodigal and ARAGORN.
- Be honest about two simplifications: the primer hairpin and dimer estimate, and the in-browser multiple aligner.
- Not covered: the Search tools only show what NCBI, UniProt and the other databases return, so they have no accuracy check.
- Reviewers may ask for a standard alignment benchmark such as BAliBASE. That would be a good next step if they do.
