# BioLoom accuracy checks

119 checks, 119 passed. 67 of 67 checks where the result should be identical to the standard tool were identical.

Agreement: the share of items where BioLoom and the standard tool give the same answer (for gene and tRNA checks, the share of NCBI's genes that BioLoom finds; for multiple alignments, the share of the other tool's aligned residue pairs that BioLoom's alignment also has).


## Gene prediction

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| NCBI genes found (same stop codon) | NCBI RefSeq annotation (PGAP) | M. tuberculosis TDR188 (NCBI RefSeq) | 3,914 | 96.2% | 3,766 of 3,914 genes |
| NCBI genes with the same start and stop | NCBI RefSeq annotation (PGAP) | M. tuberculosis TDR188 (NCBI RefSeq) | 3,914 | 76.2% | 2,981 of 3,914 genes (79.2% of those found) |
| Predicted genes that are NCBI genes | NCBI RefSeq annotation (PGAP) | M. tuberculosis TDR188 (NCBI RefSeq) | 4,102 | 91.8% | 3,766 of 4,102 predicted genes end at an NCBI gene's stop |
| WebAssembly Prodigal vs native Prodigal | Prodigal 2.6.3 (native Linux build) | M. tuberculosis TDR188 (NCBI RefSeq) | 4,102 | 100% | 4,102 genes, same positions, strands and scores |
| NCBI genes found (same stop codon) | NCBI RefSeq annotation (PGAP) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 4,300 | 96.0% | 4,128 of 4,300 genes |
| NCBI genes with the same start and stop | NCBI RefSeq annotation (PGAP) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 4,300 | 90.4% | 3,889 of 4,300 genes (94.2% of those found) |
| Predicted genes that are NCBI genes | NCBI RefSeq annotation (PGAP) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 4,319 | 95.6% | 4,128 of 4,319 predicted genes end at an NCBI gene's stop |
| WebAssembly Prodigal vs native Prodigal | Prodigal 2.6.3 (native Linux build) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 4,319 | 100% | 4,319 genes, same positions, strands and scores |
| NCBI genes found (same stop codon) | NCBI RefSeq annotation (PGAP) | Bacillus subtilis 168 (NCBI RefSeq) | 4,237 | 97.5% | 4,131 of 4,237 genes |
| NCBI genes with the same start and stop | NCBI RefSeq annotation (PGAP) | Bacillus subtilis 168 (NCBI RefSeq) | 4,237 | 88.4% | 3,744 of 4,237 genes (90.6% of those found) |
| Predicted genes that are NCBI genes | NCBI RefSeq annotation (PGAP) | Bacillus subtilis 168 (NCBI RefSeq) | 4,226 | 97.8% | 4,131 of 4,226 predicted genes end at an NCBI gene's stop |
| WebAssembly Prodigal vs native Prodigal | Prodigal 2.6.3 (native Linux build) | Bacillus subtilis 168 (NCBI RefSeq) | 4,226 | 100% | 4,226 genes, same positions, strands and scores |
| NCBI genes found (same stop codon) | NCBI RefSeq annotation (PGAP) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 2,767 | 92.7% | 2,565 of 2,767 genes |
| NCBI genes with the same start and stop | NCBI RefSeq annotation (PGAP) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 2,767 | 82.2% | 2,274 of 2,767 genes (88.7% of those found) |
| Predicted genes that are NCBI genes | NCBI RefSeq annotation (PGAP) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 2,631 | 97.5% | 2,565 of 2,631 predicted genes end at an NCBI gene's stop |
| WebAssembly Prodigal vs native Prodigal | Prodigal 2.6.3 (native Linux build) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 2,631 | 100% | 2,631 genes, same positions, strands and scores |

## tRNA genes

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| NCBI tRNAs found by ARAGORN | tRNAscan-SE (in the NCBI annotation) | M. tuberculosis TDR188 (NCBI RefSeq) | 45 | 100.0% | 45 of 45 found; ARAGORN finds 52 in all |
| WebAssembly ARAGORN vs native ARAGORN | ARAGORN 1.2.41 (native Linux build) | M. tuberculosis TDR188 (NCBI RefSeq) | 52 | 100% | 52 tRNAs, identical output |
| NCBI tRNAs found by ARAGORN | tRNAscan-SE (in the NCBI annotation) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 86 | 100.0% | 86 of 86 found; ARAGORN finds 88 in all |
| WebAssembly ARAGORN vs native ARAGORN | ARAGORN 1.2.41 (native Linux build) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 88 | 100% | 88 tRNAs, identical output |
| NCBI tRNAs found by ARAGORN | tRNAscan-SE (in the NCBI annotation) | Bacillus subtilis 168 (NCBI RefSeq) | 86 | 100.0% | 86 of 86 found; ARAGORN finds 87 in all |
| WebAssembly ARAGORN vs native ARAGORN | ARAGORN 1.2.41 (native Linux build) | Bacillus subtilis 168 (NCBI RefSeq) | 87 | 100% | 87 tRNAs, identical output |
| NCBI tRNAs found by ARAGORN | tRNAscan-SE (in the NCBI annotation) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 59 | 100.0% | 59 of 59 found; ARAGORN finds 62 in all |
| WebAssembly ARAGORN vs native ARAGORN | ARAGORN 1.2.41 (native Linux build) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 62 | 100% | 62 tRNAs, identical output |

## CRISPR finder

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| NCBI CRISPR regions found by PILER-CR | NCBI RefSeq annotation | M. tuberculosis TDR188 (NCBI RefSeq) | 2 | 100.0% | 2 of 2 regions; PILER-CR finds 3 arrays |

## Resistance genes

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| Genes called by full AMRFinderPlus | AMRFinderPlus 4.2.7 (with HMMs) | M. tuberculosis TDR188 (NCBI RefSeq) | 3 | 100.0% | app 3, AMRFinderPlus 3, same 3 |
| Genes called by full AMRFinderPlus | AMRFinderPlus 4.2.7 (with HMMs) | Escherichia coli K-12 MG1655 (NCBI RefSeq) | 0 | n/a | app 0, AMRFinderPlus 0, same 0 |
| Genes called by full AMRFinderPlus | AMRFinderPlus 4.2.7 (with HMMs) | Bacillus subtilis 168 (NCBI RefSeq) | 8 | 62.5% | app 5, AMRFinderPlus 8, same 5; HMM-only: bla, blaOXA, fosM |
| Genes called by full AMRFinderPlus | AMRFinderPlus 4.2.7 (with HMMs) | Staphylococcus aureus NCTC 8325 (NCBI RefSeq) | 1 | 100.0% | app 1, AMRFinderPlus 1, same 1 |

## Find ORFs

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| ORFs, whole genome, bacterial code | Independent ORF finder on Biopython codon tables | M. tuberculosis TDR188 genome (4.43 Mb) | 68,691 | 100% | 68,691 ORFs of 75 nt or more |
| ORFs, ATG only | Independent ORF finder on Biopython codon tables | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 48 ORFs |
| ORFs, any sense codon | Independent ORF finder on Biopython codon tables | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 131 ORFs |
| annotated genes found as ORFs | NCBI RefSeq annotation (PGAP) | M. tuberculosis TDR188 genome (4.43 Mb) | 3,895 | 100.0% | 3,895 of 3,895 genes share a stop codon with an ORF |
| ORF proteins | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 200 plus strand ORFs translated as CDS by Biopython |

## Translate

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| translation | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) | 78 | 100% | 6 frames x 13 genetic codes |
| translation with IUPAC codes | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 200 codons, 0 shown as X where Biopython gives B, Z or J |

## Reverse complement

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| reverse complement | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 12 kb slice |
| reverse complement IUPAC | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 600 nt with R, Y, S, W, K, M, B, D, H, V, N |

## GC content

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| GC of genome | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 65.6275% |
| GC with IUPAC codes | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 48.7805% |
| GC sliding windows | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 50 windows of 10 kb, largest difference 0.00e+00 |
| GC skew windows | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | (G-C)/(G+C) per window |

## Codon usage

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| codon counts | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 4000 codons |

## Restriction sites

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| restriction sites, linear genome | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) | 350,097 | 100% | 61 enzymes, 350,097 cuts |
| restriction sites, circular 5 kb | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | all enzymes match |

## Sequence stats

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| genome length | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 4,431,121 bp |
| DNA mass | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 618911.19 Da |
| dsDNA mass | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 1236132.67 Da |
| RNA mass | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 645818.34 Da |
| protein mass | Biopython 1.88 | M. tuberculosis TDR188 genome (4.43 Mb) |  | 100% | 20 random proteins, largest difference 8.00e-11 Da |

## Primer design

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| primer Tm | Primer3 2.4.0 | 300 random oligos, 15 to 35 nt | 300 | 100% | 300 oligos 15 to 35 nt, mean difference 0.000 °C, largest 0.000 °C |
| hairpin warning agrees with Primer3 | Primer3 2.4.0 | 300 random oligos, 15 to 35 nt | 300 | 95.0% | 95% of oligos |
| self dimer warning agrees with Primer3 | Primer3 2.4.0 | 300 random oligos, 15 to 35 nt | 300 | 94.3% | 94% of oligos, correlation of dG 0.79 |

## Pairwise alignment

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| score, BLOSUM62 global | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, BLOSUM62 global end gaps counted | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, BLOSUM62 local | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, PAM250 global | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, PAM250 global end gaps counted | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, PAM250 local | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, BLOSUM45 global | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, BLOSUM45 global end gaps counted | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, BLOSUM45 local | Biopython 1.88 PairwiseAligner | 86 protein pairs (globins, DnaA, RecA) | 86 | 100% | largest score difference 0 |
| score, NUC.4.4 global | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| score, NUC.4.4 global end gaps counted | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| score, NUC.4.4 local | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| score, simple global | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| score, simple global end gaps counted | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| score, simple local | Biopython 1.88 PairwiseAligner | 30 DNA pairs (M. tuberculosis, mutated) | 30 | 100% | largest score difference 0 |
| each alignment re-scores to its reported score | Independent re-scoring | All pairs above | 954 | 100% | 0 of 954 off |
| score, BLOSUM62 global | EMBOSS needle 6.6.0 | 86 protein pairs | 86 | 100% | 86 of 86 scores equal (to 1 decimal) |
| score, NUC.4.4 global | EMBOSS needle 6.6.0 | 30 DNA pairs | 30 | 100% | 30 of 30 scores equal (to 1 decimal) |
| score, BLOSUM62 local | EMBOSS water 6.6.0 | 86 protein pairs | 86 | 100% | 86 of 86 scores equal (to 1 decimal) |
| score, NUC.4.4 local | EMBOSS water 6.6.0 | 30 DNA pairs | 30 | 100% | 30 of 30 scores equal (to 1 decimal) |

## Multiple alignment

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| globins: pairs shared with Clustal Omega | Clustal Omega 1.2.4 | globins, 12 proteins | 9,386 | 97.7% | 97.7% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| globins: pairs shared with MAFFT | MAFFT 7.505 | globins, 12 proteins | 9,381 | 98.7% | 98.7% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| globins: pairs shared with FAMSA | FAMSA (pyfamsa 0.7.0) | globins, 12 proteins |  | 98.5% | 98.5% of FAMSA's pairs found |
| DnaA: pairs shared with Clustal Omega | Clustal Omega 1.2.4 | DnaA, 25 proteins | 132,738 | 86.3% | 86.3% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| DnaA: pairs shared with MAFFT | MAFFT 7.505 | DnaA, 25 proteins | 135,018 | 85.5% | 85.5% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| DnaA: pairs shared with FAMSA | FAMSA (pyfamsa 0.7.0) | DnaA, 25 proteins |  | 84.4% | 84.4% of FAMSA's pairs found |
| RecA: pairs shared with Clustal Omega | Clustal Omega 1.2.4 | RecA, 25 proteins | 104,005 | 95.8% | 95.8% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| RecA: pairs shared with MAFFT | MAFFT 7.505 | RecA, 25 proteins | 104,716 | 95.3% | 95.3% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| RecA: pairs shared with FAMSA | FAMSA (pyfamsa 0.7.0) | RecA, 25 proteins |  | 93.9% | 93.9% of FAMSA's pairs found |
| FtsZ (held out): pairs shared with Clustal Omega | Clustal Omega 1.2.4 | FtsZ (held out), 25 proteins | 110,585 | 89.2% | 89.2% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| FtsZ (held out): pairs shared with MAFFT | MAFFT 7.505 | FtsZ (held out), 25 proteins | 111,304 | 88.4% | 88.4% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| FtsZ (held out): pairs shared with FAMSA | FAMSA (pyfamsa 0.7.0) | FtsZ (held out), 25 proteins |  | 87.2% | 87.2% of FAMSA's pairs found |
| simulated DNA: pairs shared with Clustal Omega | Clustal Omega 1.2.4 | simulated DNA, 12 DNA sequences | 31,956 | 54.4% | 54.4% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| simulated DNA: pairs shared with MAFFT | MAFFT 7.505 | simulated DNA, 12 DNA sequences | 32,109 | 78.4% | 78.4% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| simulated DNA: true pairs found | True alignment (simulation) | simulated DNA, 12 DNA sequences | 31,452 | 82.8% | BioLoom 82.8%, FAMSA 85.1%, Clustal Omega 55.6%, MAFFT 82.1% |
| simulated DNA 2 (held out): pairs shared with Clustal Omega | Clustal Omega 1.2.4 | simulated DNA 2 (held out), 20 DNA sequences | 148,758 | 55.4% | 55.4% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| simulated DNA 2 (held out): pairs shared with MAFFT | MAFFT 7.505 | simulated DNA 2 (held out), 20 DNA sequences | 148,441 | 72.9% | 72.9% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| simulated DNA 2 (held out): true pairs found | True alignment (simulation) | simulated DNA 2 (held out), 20 DNA sequences | 145,897 | 76.9% | BioLoom 76.9%, FAMSA 83.4%, Clustal Omega 60.7%, MAFFT 80.5% |
| simulated protein (held out): pairs shared with Clustal Omega | Clustal Omega 1.2.4 | simulated protein (held out), 16 proteins | 28,393 | 88.1% | 88.1% of Clustal Omega's aligned residue pairs are in BioLoom's alignment |
| simulated protein (held out): pairs shared with MAFFT | MAFFT 7.505 | simulated protein (held out), 16 proteins | 29,063 | 87.5% | 87.5% of MAFFT's aligned residue pairs are in BioLoom's alignment |
| simulated protein (held out): true pairs found | True alignment (simulation) | simulated protein (held out), 16 proteins | 28,371 | 86.4% | BioLoom 86.4%, FAMSA 88.9%, Clustal Omega 83.9%, MAFFT 94.5% |

## Trees and distances

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| p-distance | Formula written again in Python | Simulated DNA alignment, 12 sequences | 66 | 100% | largest difference 0 |
| Jukes-Cantor distance | Formula written again in Python | Simulated DNA alignment, 12 sequences | 66 | 100% | largest difference 1.11e-16 |
| Kimura 2-parameter distance | Formula written again in Python | Simulated DNA alignment, 12 sequences | 66 | 100% | largest difference 5.55e-17 |
| Neighbour joining, 8 leaves | Biopython 1.88 DistanceTreeConstructor | Distances from a random tree | 8 | 100% | same groups as Biopython yes, largest leaf branch difference 4.5e-07, total length 2.005218 vs 2.005218 |
| Neighbour joining, 15 leaves | Biopython 1.88 DistanceTreeConstructor | Distances from a random tree | 15 | 100% | same groups as Biopython yes, largest leaf branch difference 4.7e-07, total length 5.155443 vs 5.155442 |
| Neighbour joining, 30 leaves | Biopython 1.88 DistanceTreeConstructor | Distances from a random tree | 30 | 100% | same groups as Biopython yes, largest leaf branch difference 4.9e-07, total length 8.684762 vs 8.684763 |

## BLAST

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| Reading BLAST results | EBI BLAST's own table | Saved EBI BLAST reply (blast_ebi_hba.json) | 5 | 100% | 5 of 5 hits match (EBI's table (order, accession, identity, E-value)) |

## Protein properties

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| mass (Da) | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 1.2e-08 |
| monoisotopic mass (Da) | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 7.86e-09 |
| pI | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 0 |
| charge at pH 7 | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 5.68e-14 |
| instability index | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 0 |
| GRAVY | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 5e-15 |
| aromaticity | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 2.78e-17 |
| extinction coefficients | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 0 |
| hydropathy (window 9) | Biopython 1.88 ProteinAnalysis | 3,994 M. tuberculosis proteins + 300 random proteins | 4,294 | 100% | largest difference 8.22e-15 |
| mass vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | mass: 0 of 20 identical to 0.01 Da, all 9.6 to 12.7 ppm apart (ExPASy uses slightly different atomic masses), 20 within 20 ppm |
| pI vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | pI: 19 of 20 identical as shown, 20 within 0.05, largest difference 0.01 |
| extinction coefficient, cystines vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | extinction coefficient, cystines: 20 of 20 identical as shown, 20 within 0, largest difference 0 |
| extinction coefficient, reduced vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | extinction coefficient, reduced: 20 of 20 identical as shown, 20 within 0, largest difference 0 |
| instability index vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | instability index: 17 of 20 identical as shown, 20 within 0.01, largest difference 0.01 |
| aliphatic index vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | aliphatic index: 20 of 20 identical as shown, 20 within 0.01, largest difference 0 |
| GRAVY vs ExPASy ProtParam | ExPASy ProtParam (web server) | 20 UniProt proteins, 51 to 2,386 aa | 20 | 100.0% | GRAVY: 20 of 20 identical as shown, 20 within 0.001, largest difference 0 |

## RNA structure

| Check | Compared with | Test data | Items | Agreement | Result |
|---|---|---|---:|---:|---|
| MFE structure and energy | RNAfold 2.7.2 (native build) | 42 RNAs: miR-21 hairpin, tRNA-Phe, 40 random (20 to 400 nt) | 42 | 100% | 42 of 42 identical, largest energy difference 0.00 kcal/mol |
| Full output (ensemble, centroid, MEA) | RNAfold 2.7.2 (native build) | 42 RNAs: miR-21 hairpin, tRNA-Phe, 40 random (20 to 400 nt) | 42 | 100% | 42 of 42 outputs identical line by line |
