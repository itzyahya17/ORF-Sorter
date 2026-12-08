export type ToolSection =
  | "Search"
  | "Sequences"
  | "Alignment"
  | "Proteins"
  | "Genomes"
  | "RNA"
  | "Learn";

export type ToolDef = {
  id: string;
  name: string;
  section: ToolSection;
  icon: string;
  status: "ready" | "soon";
  route: string;
  blurb: string;
  /** Data this tool can open from another tool (see lib/handoff.ts). */
  accepts?: DataKind[];
  /** Well-known tools that do the same job, shown under the tool's name. */
  like?: { name: string; url: string }[];
};

export type DataKind = "dna" | "protein" | "structure" | "alignment";

/** Tools register here. Adding a tool should not require editing the shell layout. */
export const tools: ToolDef[] = [
  {
    id: "search",
    name: "Search",
    section: "Search",
    icon: "/brand/icons/search.svg",
    status: "ready",
    route: "/tools/search",
    blurb: "NCBI, UniProt, PDB, AlphaFold and Ensembl in one place.",
    like: [{ name: "NCBI Entrez", url: "https://www.ncbi.nlm.nih.gov/search/" }, { name: "UniProt", url: "https://www.uniprot.org/" }, { name: "RCSB PDB", url: "https://www.rcsb.org/" }],
  },
  {
    id: "ncbi-databases",
    name: "NCBI databases",
    section: "Search",
    icon: "/brand/icons/ncbi-databases.svg",
    status: "ready",
    route: "/tools/ncbi-databases",
    blurb: "Hit counts for one search in every NCBI database.",
    like: [{ name: "NCBI All databases", url: "https://www.ncbi.nlm.nih.gov/search/" }],
  },
  {
    id: "pubmed",
    name: "PubMed",
    section: "Search",
    icon: "/brand/icons/pubmed.svg",
    status: "ready",
    route: "/tools/pubmed",
    blurb: "Articles with authors, journal, year and abstract.",
    like: [{ name: "PubMed", url: "https://pubmed.ncbi.nlm.nih.gov/" }],
  },
  {
    id: "species-genomes",
    name: "Species genomes",
    section: "Search",
    icon: "/brand/icons/species-genomes.svg",
    status: "ready",
    route: "/tools/species-genomes",
    blurb: "Chromosomes, genome size and gene locations from Ensembl.",
    like: [{ name: "Ensembl", url: "https://www.ensembl.org/" }],
  },
  {
    id: "reverse-complement",
    name: "Reverse complement",
    section: "Sequences",
    icon: "/brand/icons/reverse-complement.svg",
    status: "ready",
    route: "/tools/reverse-complement",
    accepts: ["dna"],
    blurb: "Flip and complement a DNA sequence.",
    like: [{ name: "SMS Reverse Complement", url: "https://www.bioinformatics.org/sms2/rev_comp.html" }],
  },
  {
    id: "translate",
    name: "Translate",
    section: "Sequences",
    icon: "/brand/icons/translate.svg",
    status: "ready",
    route: "/tools/translate",
    accepts: ["dna"],
    blurb: "All six frames with a genetic code picker.",
    like: [{ name: "Expasy Translate", url: "https://web.expasy.org/translate/" }],
  },
  {
    id: "find-orfs",
    name: "Find ORFs",
    section: "Sequences",
    icon: "/brand/icons/find-orfs.svg",
    status: "ready",
    route: "/tools/find-orfs",
    accepts: ["dna"],
    blurb: "Open reading frames in a sequence you paste or open.",
    like: [{ name: "NCBI ORFfinder", url: "https://www.ncbi.nlm.nih.gov/orffinder/" }],
  },
  {
    id: "gc-content",
    name: "GC content",
    section: "Sequences",
    icon: "/brand/icons/gc-content.svg",
    status: "ready",
    route: "/tools/gc-content",
    accepts: ["dna"],
    blurb: "Overall GC and a sliding window chart.",
    like: [{ name: "EMBOSS geecee", url: "https://www.bioinformatics.nl/cgi-bin/emboss/geecee" }],
  },
  {
    id: "codon-usage",
    name: "Codon usage",
    section: "Sequences",
    icon: "/brand/icons/codon-usage.svg",
    status: "ready",
    route: "/tools/codon-usage",
    accepts: ["dna"],
    blurb: "Codon table for one or many coding sequences.",
    like: [{ name: "SMS Codon Usage", url: "https://www.bioinformatics.org/sms2/codon_usage.html" }],
  },
  {
    id: "restriction-sites",
    name: "Restriction sites",
    section: "Sequences",
    icon: "/brand/icons/restriction-sites.svg",
    status: "ready",
    route: "/tools/restriction-sites",
    accepts: ["dna"],
    blurb: "Common cutters on a sequence map.",
    like: [{ name: "NEBcutter", url: "https://nc3.neb.com/NEBcutter/" }],
  },
  {
    id: "primer-design",
    name: "Primer design",
    section: "Sequences",
    icon: "/brand/icons/primer-design.svg",
    status: "ready",
    route: "/tools/primer-design",
    accepts: ["dna"],
    blurb: "Primers for a region, with Tm and dimer checks.",
    like: [{ name: "Primer3", url: "https://primer3.ut.ee/" }, { name: "Primer-BLAST", url: "https://www.ncbi.nlm.nih.gov/tools/primer-blast/" }],
  },
  {
    id: "sequence-stats",
    name: "Sequence stats",
    section: "Sequences",
    icon: "/brand/icons/sequence-stats.svg",
    status: "ready",
    route: "/tools/sequence-stats",
    accepts: ["dna", "protein"],
    blurb: "Length, composition and simple summaries.",
    like: [{ name: "SMS DNA Stats", url: "https://www.bioinformatics.org/sms2/dna_stats.html" }, { name: "Expasy ProtParam", url: "https://web.expasy.org/protparam/" }],
  },
  {
    id: "pairwise-align",
    name: "Pairwise align",
    section: "Alignment",
    icon: "/brand/icons/pairwise-align.svg",
    status: "ready",
    route: "/tools/pairwise-align",
    accepts: ["dna", "protein"],
    blurb: "Global or local alignment of two sequences.",
    like: [{ name: "EMBOSS Needle", url: "https://www.ebi.ac.uk/jdispatcher/psa/emboss_needle" }, { name: "EMBOSS Water", url: "https://www.ebi.ac.uk/jdispatcher/psa/emboss_water" }],
  },
  {
    id: "multiple-align",
    name: "Multiple align",
    section: "Alignment",
    icon: "/brand/icons/multiple-align.svg",
    status: "ready",
    route: "/tools/multiple-align",
    accepts: ["dna", "protein", "alignment"],
    blurb: "Clustal Omega, MUSCLE, T-Coffee or a quick aligner in the browser.",
    like: [{ name: "Clustal Omega", url: "https://www.ebi.ac.uk/jdispatcher/msa/clustalo" }, { name: "MUSCLE", url: "https://www.ebi.ac.uk/jdispatcher/msa/muscle" }, { name: "T-Coffee", url: "https://www.ebi.ac.uk/jdispatcher/msa/tcoffee" }],
  },
  {
    id: "blast",
    name: "BLAST",
    section: "Alignment",
    icon: "/brand/icons/blast.svg",
    status: "ready",
    route: "/tools/blast",
    accepts: ["dna", "protein"],
    blurb: "Search NCBI or EBI databases with your sequence.",
    like: [{ name: "NCBI BLAST", url: "https://blast.ncbi.nlm.nih.gov/Blast.cgi" }],
  },
  {
    id: "tree",
    name: "Tree",
    section: "Alignment",
    icon: "/brand/icons/tree.svg",
    status: "ready",
    route: "/tools/tree",
    accepts: ["alignment", "dna", "protein"],
    blurb: "Neighbour joining tree from an alignment, with bootstrap.",
    like: [{ name: "Simple Phylogeny", url: "https://www.ebi.ac.uk/jdispatcher/phylogeny/simple_phylogeny" }, { name: "MEGA", url: "https://www.megasoftware.net/" }],
  },
  {
    id: "dot-plot",
    name: "Dot plot",
    section: "Alignment",
    icon: "/brand/icons/dot-plot.svg",
    status: "ready",
    route: "/tools/dot-plot",
    accepts: ["dna", "protein"],
    blurb: "Compare two sequences, or one with itself, as a picture.",
    like: [{ name: "EMBOSS dotmatcher", url: "https://www.bioinformatics.nl/cgi-bin/emboss/dotmatcher" }],
  },
  {
    id: "structure",
    name: "Structure",
    section: "Proteins",
    icon: "/brand/icons/structure.svg",
    status: "ready",
    route: "/tools/structure",
    accepts: ["structure", "protein"],
    blurb: "3D structures from PDB, AlphaFold or ESMFold, or your own file.",
    like: [{ name: "AlphaFold DB", url: "https://alphafold.ebi.ac.uk/" }, { name: "ESMFold", url: "https://esmatlas.com/resources?action=fold" }, { name: "AlphaFold Server", url: "https://alphafoldserver.com/" }],
  },
  {
    id: "protein-props",
    name: "Protein properties",
    section: "Proteins",
    icon: "/brand/icons/protein-props.svg",
    status: "ready",
    route: "/tools/protein-props",
    accepts: ["protein"],
    blurb: "Mass, pI, composition and a hydropathy plot.",
    like: [{ name: "Expasy ProtParam", url: "https://web.expasy.org/protparam/" }],
  },
  {
    id: "domains",
    name: "Domains",
    section: "Proteins",
    icon: "/brand/icons/domains.svg",
    status: "ready",
    route: "/tools/domains",
    accepts: ["protein"],
    blurb: "Domains and families from InterPro, drawn along the protein.",
    like: [{ name: "InterProScan", url: "https://www.ebi.ac.uk/interpro/search/sequence/" }, { name: "Pfam", url: "https://www.ebi.ac.uk/interpro/entry/pfam/" }, { name: "SMART", url: "https://smart.embl.de/" }, { name: "ScanProsite", url: "https://prosite.expasy.org/scanprosite/" }],
  },
  {
    id: "signal-peptide",
    name: "Signal peptide",
    section: "Proteins",
    icon: "/brand/icons/signal-peptide.svg",
    status: "ready",
    route: "/tools/signal-peptide",
    accepts: ["protein"],
    blurb: "Signal peptides and membrane helices, with Phobius.",
    like: [{ name: "Phobius", url: "https://phobius.sbc.su.se/" }, { name: "SignalP", url: "https://services.healthtech.dtu.dk/services/SignalP-6.0/" }],
  },
  {
    id: "orf-sorter",
    name: "ORF Sorter",
    section: "Genomes",
    icon: "/brand/icons/orf-sorter.svg",
    status: "ready",
    route: "/tools/orf-sorter",
    blurb: "Sort genes by start codon and explore structures. Takes Prodigal, GeneMark or NCBI files.",
  },
  {
    id: "gene-predict",
    name: "Gene prediction",
    section: "Genomes",
    icon: "/brand/icons/gene-predict.svg",
    status: "ready",
    route: "/tools/gene-predict",
    accepts: ["dna"],
    blurb: "Protein-coding genes in a bacterial genome, with Prodigal.",
    like: [{ name: "Prodigal", url: "https://github.com/hyattpd/Prodigal" }, { name: "GeneMark", url: "http://exon.gatech.edu/GeneMark/" }],
  },
  {
    id: "gene-reader",
    name: "Eukaryote genes",
    section: "Genomes",
    icon: "/brand/icons/gene-reader.svg",
    status: "ready",
    route: "/tools/gene-reader",
    blurb: "Read and explain GENSCAN or AUGUSTUS output: genes, exons, introns and proteins.",
    like: [{ name: "GENSCAN", url: "http://hollywood.mit.edu/GENSCAN.html" }, { name: "AUGUSTUS", url: "https://bioinf.uni-greifswald.de/augustus/" }],
  },
  {
    id: "trna",
    name: "tRNA",
    section: "Genomes",
    icon: "/brand/icons/trna.svg",
    status: "ready",
    route: "/tools/trna",
    accepts: ["dna"],
    blurb: "tRNA and tmRNA genes, with ARAGORN.",
    like: [{ name: "ARAGORN", url: "https://www.trna.se/ARAGORN/" }, { name: "tRNAscan-SE", url: "https://lowelab.ucsc.edu/tRNAscan-SE/" }],
  },
  {
    id: "crispr",
    name: "CRISPR",
    section: "Genomes",
    icon: "/brand/icons/crispr.svg",
    status: "ready",
    route: "/tools/crispr",
    accepts: ["dna"],
    blurb: "CRISPR arrays and their repeats, with PILER-CR.",
    like: [{ name: "PILER-CR", url: "https://www.drive5.com/pilercr/" }, { name: "CRISPRCasFinder", url: "https://crisprcas.i2bc.paris-saclay.fr/" }],
  },
  {
    id: "resistance",
    name: "Resistance",
    section: "Genomes",
    icon: "/brand/icons/resistance.svg",
    status: "ready",
    route: "/tools/resistance",
    accepts: ["dna"],
    blurb: "Known antibiotic resistance genes, with AMRFinderPlus.",
    like: [{ name: "AMRFinderPlus", url: "https://github.com/ncbi/amr" }, { name: "CARD RGI", url: "https://card.mcmaster.ca/analyze/rgi" }],
  },
  {
    id: "compare-genomes",
    name: "Compare genomes",
    section: "Genomes",
    icon: "/brand/icons/compare-genomes.svg",
    status: "ready",
    route: "/tools/compare-genomes",
    accepts: ["dna"],
    blurb: "Shared and unique genes and start codons of two to six genomes.",
    like: [{ name: "Roary", url: "https://sanger-pathogens.github.io/Roary/" }, { name: "OrthoVenn", url: "https://orthovenn3.bioinfotoolkits.net/" }],
  },
  {
    id: "rna-structure",
    name: "RNA structure",
    section: "RNA",
    icon: "/brand/icons/rna-structure.svg",
    status: "ready",
    route: "/tools/rna-structure",
    accepts: ["dna"],
    blurb: "Fold an RNA with ViennaRNA RNAfold and see its structure and pair probabilities.",
    like: [{ name: "RNAfold web server", url: "http://rna.tbi.univie.ac.at/cgi-bin/RNAWebSuite/RNAfold.cgi" }, { name: "mfold", url: "http://www.unafold.org/mfold/applications/rna-folding-form.php" }],
  },
  {
    id: "ncrna",
    name: "ncRNA search",
    section: "RNA",
    icon: "/brand/icons/ncrna.svg",
    status: "ready",
    route: "/tools/ncrna",
    blurb: "Find microRNAs, tRNAs, rRNAs and other non-coding RNAs in RNAcentral and miRBase.",
    like: [{ name: "RNAcentral", url: "https://rnacentral.org/" }, { name: "miRBase", url: "https://mirbase.org/" }],
  },
  {
    id: "scoring-matrix",
    name: "Scoring matrices",
    section: "Learn",
    icon: "/brand/icons/scoring-matrix.svg",
    status: "ready",
    route: "/tools/scoring-matrix",
    blurb: "See BLOSUM and PAM scores and what they mean.",
    like: [{ name: "NCBI BLAST matrices", url: "https://www.ncbi.nlm.nih.gov/blast/html/sub_matrix.html" }],
  },
  {
    id: "align-algorithms",
    name: "Alignment step by step",
    section: "Learn",
    icon: "/brand/icons/align-algorithms.svg",
    status: "ready",
    route: "/tools/align-algorithms",
    blurb: "Fill a Needleman-Wunsch or Smith-Waterman table cell by cell.",
    like: [{ name: "EMBOSS Needle", url: "https://www.ebi.ac.uk/jdispatcher/psa/emboss_needle" }, { name: "EMBOSS Water", url: "https://www.ebi.ac.uk/jdispatcher/psa/emboss_water" }],
  },
  {
    id: "guides",
    name: "Reading results",
    section: "Learn",
    icon: "/brand/icons/guides.svg",
    status: "ready",
    route: "/tools/guides",
    blurb: "Short guides to dot plots, alignments, BLAST and gene predictions.",
  },
];

export const SECTION_ORDER: ToolSection[] = [
  "Search",
  "Sequences",
  "Alignment",
  "Proteins",
  "Genomes",
  "RNA",
  "Learn",
];

export function toolsBySection(): Record<ToolSection, ToolDef[]> {
  const out = Object.fromEntries(SECTION_ORDER.map((s) => [s, [] as ToolDef[]])) as Record<
    ToolSection,
    ToolDef[]
  >;
  for (const t of tools) out[t.section].push(t);
  return out;
}

export function getTool(id: string): ToolDef | undefined {
  return tools.find((t) => t.id === id);
}

export function toolFromPath(pathname: string): ToolDef | undefined {
  const m = pathname.match(/^\/tools\/([^/]+)/);
  if (!m) return undefined;
  return getTool(m[1]);
}

export function toolsAccepting(kind: DataKind): ToolDef[] {
  return tools.filter((t) => t.accepts?.includes(kind));
}
