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
  /** Tools that usually come next, offered under the results with the data passed on. */
  next?: string[];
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
    id: "sequence-stats",
    name: "Sequence stats",
    section: "Sequences",
    icon: "/brand/icons/sequence-stats.svg",
    status: "ready",
    route: "/tools/sequence-stats",
    accepts: ["dna", "protein"],
    blurb: "Length, composition and simple summaries.",
    next: ["gc-content", "find-orfs", "protein-props"],
    like: [{ name: "SMS DNA Stats", url: "https://www.bioinformatics.org/sms2/dna_stats.html" }, { name: "Expasy ProtParam", url: "https://web.expasy.org/protparam/" }],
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
    next: ["find-orfs", "translate", "gc-content"],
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
    next: ["protein-props", "blast", "domains", "structure"],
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
    next: ["translate", "protein-props", "blast", "domains"],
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
    next: ["find-orfs", "gene-predict"],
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
    next: ["translate", "gc-content"],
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
    next: ["primer-design"],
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
    next: ["blast"],
    like: [{ name: "Primer3", url: "https://primer3.ut.ee/" }, { name: "Primer-BLAST", url: "https://www.ncbi.nlm.nih.gov/tools/primer-blast/" }],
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
    next: ["multiple-align", "tree"],
    like: [{ name: "NCBI BLAST", url: "https://blast.ncbi.nlm.nih.gov/Blast.cgi" }],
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
    next: ["dot-plot", "multiple-align"],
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
    next: ["tree", "sequence-logo"],
    like: [{ name: "Clustal Omega", url: "https://www.ebi.ac.uk/jdispatcher/msa/clustalo" }, { name: "MUSCLE", url: "https://www.ebi.ac.uk/jdispatcher/msa/muscle" }, { name: "T-Coffee", url: "https://www.ebi.ac.uk/jdispatcher/msa/tcoffee" }],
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
    id: "sequence-logo",
    name: "Sequence logo",
    section: "Alignment",
    icon: "/brand/icons/sequence-logo.svg",
    status: "ready",
    route: "/tools/sequence-logo",
    accepts: ["alignment", "dna", "protein"],
    blurb: "Which letters are kept at each position of aligned sequences.",
    like: [{ name: "WebLogo", url: "https://weblogo.threeplusone.com/" }],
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
    next: ["pairwise-align"],
    like: [{ name: "EMBOSS dotmatcher", url: "https://www.bioinformatics.nl/cgi-bin/emboss/dotmatcher" }],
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
    next: ["domains", "signal-peptide", "structure", "blast"],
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
    next: ["structure", "signal-peptide"],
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
    next: ["domains", "structure"],
    like: [{ name: "Phobius", url: "https://phobius.sbc.su.se/" }, { name: "SignalP", url: "https://services.healthtech.dtu.dk/services/SignalP-6.0/" }],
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
    next: ["protein-props", "domains"],
    like: [{ name: "AlphaFold DB", url: "https://alphafold.ebi.ac.uk/" }, { name: "ESMFold", url: "https://esmatlas.com/resources?action=fold" }, { name: "AlphaFold Server", url: "https://alphafoldserver.com/" }],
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
    next: ["orf-sorter", "genome-map", "protein-props", "resistance", "trna", "crispr", "compare-genomes"],
    like: [{ name: "Prodigal", url: "https://github.com/hyattpd/Prodigal" }, { name: "GeneMark", url: "http://exon.gatech.edu/GeneMark/" }],
  },
  {
    id: "orf-sorter",
    name: "ORF Sorter",
    section: "Genomes",
    icon: "/brand/icons/orf-sorter.svg",
    status: "ready",
    route: "/tools/orf-sorter",
    accepts: ["dna"],
    next: ["start-codons", "genome-map", "sequence-logo", "structure", "protein-props"],
    blurb: "Sort a genome's genes by start codon: ATG, GTG, TTG and others.",
    like: [{ name: "ORF Sorter app", url: "https://orf-sorter.pages.dev" }],
  },
  {
    id: "start-codons",
    name: "Start and stop codons",
    section: "Genomes",
    icon: "/brand/icons/start-codons.svg",
    status: "ready",
    route: "/tools/start-codons",
    accepts: ["dna"],
    next: ["orf-sorter", "genome-map", "sequence-logo"],
    blurb: "Start and stop codon use, and how ATG and alternative start genes differ.",
    like: [{ name: "ORF Sorter app", url: "https://orf-sorter.pages.dev" }],
  },
  {
    id: "genome-map",
    name: "Genome map",
    section: "Genomes",
    icon: "/brand/icons/genome-map.svg",
    status: "ready",
    route: "/tools/genome-map",
    accepts: ["dna"],
    next: ["orf-sorter", "structure", "protein-props"],
    blurb: "A zoomable map of a genome's genes, coloured by start codon.",
    like: [{ name: "NCBI Genome Data Viewer", url: "https://www.ncbi.nlm.nih.gov/gdv/" }, { name: "DNA Features Viewer", url: "https://github.com/Edinburgh-Genome-Foundry/DnaFeaturesViewer" }],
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
    next: ["gene-predict", "crispr"],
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
    next: ["gene-predict", "trna"],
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
    next: ["protein-props", "blast"],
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
    next: ["protein-props", "domains"],
    like: [{ name: "Roary", url: "https://sanger-pathogens.github.io/Roary/" }, { name: "OrthoVenn", url: "https://orthovenn3.bioinfotoolkits.net/" }],
  },
  {
    id: "gene-reader",
    name: "Eukaryote genes",
    section: "Genomes",
    icon: "/brand/icons/gene-reader.svg",
    status: "ready",
    route: "/tools/gene-reader",
    blurb: "Read and explain GENSCAN or AUGUSTUS output: Genes, exons, introns and proteins.",
    next: ["protein-props", "domains"],
    like: [{ name: "GENSCAN", url: "http://hollywood.mit.edu/GENSCAN.html" }, { name: "AUGUSTUS", url: "https://bioinf.uni-greifswald.de/augustus/" }],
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
    next: ["blast"],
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

/** The section's own icon (a tile in the section colour), made by brand/make_icons.py. */
export function sectionIcon(section: ToolSection): string {
  return `/brand/icons/section-${section.toLowerCase()}.svg`;
}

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

/** The ready tools that usually follow this one. */
export function nextTools(id: string): ToolDef[] {
  return (getTool(id)?.next ?? []).map(getTool).filter((t): t is ToolDef => !!t && t.status === "ready");
}

/** Tools linked to this one, for the sidebar: where it leads, what leads to it, and the rest of its section. */
export function relatedTools(id: string): { next: ToolDef[]; before: ToolDef[]; section: ToolDef[] } {
  const me = getTool(id);
  const next = nextTools(id);
  const seen = new Set([id, ...next.map((t) => t.id)]);
  const before = tools.filter((t) => t.status === "ready" && t.next?.includes(id) && !seen.has(t.id));
  for (const t of before) seen.add(t.id);
  const section = tools.filter((t) => t.status === "ready" && t.section === me?.section && !seen.has(t.id));
  return { next, before, section };
}

export function toolsAccepting(kind: DataKind): ToolDef[] {
  return tools.filter((t) => t.accepts?.includes(kind));
}
