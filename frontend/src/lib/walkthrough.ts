import type { ThemePref } from "./theme";

export type WalkStep =
  | { id: string; kind: "info"; title: string; body: string; bullets?: { title: string; text: string }[] }
  | {
      id: string;
      kind: "level";
      title: string;
      body: string;
    }
  | {
      id: string;
      kind: "theme";
      title: string;
      body: string;
    }
  | {
      id: string;
      kind: "folder";
      title: string;
      body: string;
    }
  | {
      id: string;
      kind: "structures";
      title: string;
      body: string;
    }
  | {
      id: string;
      kind: "tips";
      title: string;
      body: string;
      steps: { title: string; text: string }[];
      note?: string;
    };

export const APP_TOUR_KEY = "bioloom-tour";

export function toolTourKey(toolId: string): string {
  return `bioloom-tour-${toolId}`;
}

export function hasSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markSeen(key: string): void {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

export function clearSeen(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export const appWalkthrough: WalkStep[] = [
  {
    id: "level",
    kind: "level",
    title: "Welcome to BioLoom",
    body: "How well do you know tools like these? This decides how many walkthroughs you see. You can change it later in Settings.",
  },
  {
    id: "theme",
    kind: "theme",
    title: "Light or dark?",
    body: "Pick how the app looks. You can change it later in Settings.",
  },
  {
    id: "welcome",
    kind: "info",
    title: "What is in BioLoom",
    body: "A bioinformatics workbench. Files stay on your device. Pick a tool on Home to start.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards, grouped by section." },
      { title: "Projects", text: "Save files and results into a project that every tool can use." },
      { title: "Walkthrough", text: "Replay tips any time from Walkthrough in the menu." },
    ],
  },
  {
    id: "tips",
    kind: "tips",
    title: "How BioLoom works",
    body: "A normal session:",
    steps: [
      { title: "Pick a project", text: "Create one on the Projects page, or use the default." },
      { title: "Open a tool", text: "Find data with Search, or sort genes with ORF Sorter under Genomes." },
      { title: "Save results", text: "Use Save to project on the tool page so files stay with your work." },
    ],
    note: "Theme and other choices live on the Settings page, not in this walkthrough.",
  },
];

export const desktopAppWalkthrough: WalkStep[] = [
  {
    id: "level",
    kind: "level",
    title: "Welcome to BioLoom",
    body: "How well do you know tools like these? This decides how many walkthroughs you see. You can change it later in Settings.",
  },
  {
    id: "theme",
    kind: "theme",
    title: "Light or dark?",
    body: "Pick how the app looks. You can change it later in Settings.",
  },
  {
    id: "folder",
    kind: "folder",
    title: "Where should projects live?",
    body: "Pick an empty folder (or create BioLoom Projects). You will add files yourself later.",
  },
  {
    id: "structures",
    kind: "structures",
    title: "How should 3D structures load?",
    body: "Every gene can show its real protein in 3D, from UniProt, RCSB PDB, AlphaFold or ESMFold.",
  },
  {
    id: "welcome",
    kind: "info",
    title: "What is in BioLoom",
    body: "A bioinformatics workbench on this computer. Files stay in folders you choose. Pick a tool on Home to start.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards, grouped by section." },
      { title: "Projects", text: "A folder on disk holds every project so tools can share files." },
      { title: "Walkthrough", text: "Replay tips any time from Walkthrough in the menu." },
    ],
  },
  {
    id: "tips",
    kind: "tips",
    title: "How BioLoom works",
    body: "A normal session:",
    steps: [
      { title: "Open Projects", text: "Add files with the button, or open the folder in File Explorer." },
      { title: "Open a tool", text: "Find data with Search, or sort genes with ORF Sorter under Genomes." },
      { title: "Save results", text: "Use Save to project on the tool page so files stay with your work." },
    ],
    note: "Theme, folders and 3D mode can be changed any time in Settings.",
  },
];

export const searchWalkthrough: WalkStep[] = [
  {
    id: "welcome",
    kind: "info",
    title: "Search",
    body: "One search box for NCBI, UniProt, RCSB PDB, AlphaFold DB and Ensembl. Results come back grouped by source.",
    bullets: [
      { title: "Search", text: "Type a gene, protein, organism or ID, for example dnaA, insulin human, P69905 or 1A3N." },
      { title: "Read", text: "Each result shows the name, organism, length and IDs. Tap one for details." },
      { title: "Save", text: "Save a sequence or structure into the current project, then open it in other tools." },
    ],
  },
  {
    id: "tips",
    kind: "tips",
    title: "Search tips",
    body: "Getting good results:",
    steps: [
      { title: "Add a species", text: "Words like human, mouse, yeast or E. coli narrow every source to that organism." },
      { title: "Use IDs", text: "A UniProt accession, PDB ID or Ensembl ID jumps straight to that entry." },
      { title: "Slow sources", text: "Each source loads on its own. If one fails, the others still show, and you can retry it." },
    ],
    note: "Searches go straight from your device to the public databases. BioLoom does not see them.",
  },
];

/** Sequences tools share the input box, so their tours share the first tip. */
function seqTour(
  title: string,
  body: string,
  bullets: { title: string; text: string }[],
  tips: { title: string; text: string }[],
  note: string,
): WalkStep[] {
  return [
    { id: "welcome", kind: "info", title, body, bullets },
    {
      id: "tips",
      kind: "tips",
      title: `How to use ${title}`,
      body: "A normal session:",
      steps: [
        { title: "Add a sequence", text: "Paste it, load a file, pick one from the project, or try the example." },
        ...tips,
      ],
      note,
    },
  ];
}

const SAVE_TIP = { title: "Keep the result, then go on", text: "Copy, download or Save to project. The Next step buttons under the results open a related tool with your data already in it." };
const LOCAL = "Everything runs on your device. Nothing is uploaded.";

export const sequenceWalkthroughs: Record<string, WalkStep[]> = {
  "reverse-complement": seqTour(
    "Reverse complement",
    "Turns a DNA sequence into the other strand, read 5' to 3'.",
    [
      { title: "Any input", text: "One sequence or a FASTA file with many." },
      { title: "Three outputs", text: "Reverse complement, reverse only, or complement only." },
    ],
    [{ title: "Pick the output", text: "Reverse complement is the usual one. Tick RNA to write U instead of T." }, SAVE_TIP],
    LOCAL,
  ),
  translate: seqTour(
    "Translate",
    "Turns DNA into protein in all six reading frames, with any NCBI genetic code.",
    [
      { title: "Six frames", text: "+1 to +3 on the sequence, -1 to -3 on its reverse complement." },
      { title: "Coding sequence", text: "Or read one gene from its start codon to its stop." },
    ],
    [
      { title: "Pick the genetic code", text: "Standard for most nuclear genes, 11 for bacteria, 2 for vertebrate mitochondria." },
      { title: "Read the frames", text: "Stops are marked. A long stretch without stops is a likely gene." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  "find-orfs": seqTour(
    "Find ORFs",
    "Lists open reading frames on both strands, like NCBI ORFfinder.",
    [
      { title: "Whole genomes", text: "Works on a full bacterial genome. Big jobs run in the background with a progress bar." },
      { title: "Map and table", text: "See where ORFs sit, then tap one for its protein." },
    ],
    [
      { title: "Set the rules", text: "Genetic code, which start codons count, and the shortest ORF to keep." },
      { title: "Explore", text: "Sort by position or length. Tap a row to see and copy the protein." },
      { title: "Export", text: "Proteins, ORF DNA or the table, to a file or the project." },
    ],
    LOCAL,
  ),
  "gc-content": seqTour(
    "GC content",
    "Overall GC percent and how it changes along the sequence.",
    [
      { title: "Sliding window", text: "GC percent in windows along the sequence, as a chart." },
      { title: "GC skew", text: "Shows the replication origin and terminus in many bacteria." },
    ],
    [
      { title: "Window size", text: "Picked for you from the length. Type your own window and step if you like." },
      { title: "Read the chart", text: "Point at it, or tap on a phone, to read one window." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  "codon-usage": seqTour(
    "Codon usage",
    "Counts codons in coding sequences, as a classic codon table.",
    [
      { title: "Many genes", text: "Paste one gene or a whole FASTA of genes." },
      { title: "Four views", text: "Per thousand, count, fraction and RSCU." },
    ],
    [
      { title: "Check the warnings", text: "Genes not a multiple of 3, or with stops inside, are flagged." },
      { title: "Compare codons", text: "Darker cells are the codons used most for each amino acid." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  "restriction-sites": seqTour(
    "Restriction sites",
    "Finds where 61 common enzymes cut, on both strands.",
    [
      { title: "Map", text: "Single cutters are drawn on a map of the sequence." },
      { title: "Fragments", text: "Each enzyme lists its cut positions and fragment sizes." },
    ],
    [
      { title: "Circular or linear", text: "Tick Circular for a plasmid so sites across the end are found." },
      { title: "Choose enzymes", text: "Filter by how often they cut, search by name, tick enzymes to put them on the map." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  "primer-design": seqTour(
    "Primer design",
    "Designs PCR primer pairs around a region, or checks primers you already have.",
    [
      { title: "Design", text: "Pick the region to amplify. You get the five best pairs." },
      { title: "Check", text: "Tm, GC, hairpins and dimers for any primers you paste." },
    ],
    [
      { title: "Set the region", text: "Type where the region starts and ends. Primers sit outside it." },
      { title: "Compare pairs", text: "Tap a pair to see both primers, their Tm and any warnings." },
      { title: "Conditions", text: "Salt, Mg2+ and primer amounts change the Tm. Open Reaction conditions to set them." },
    ],
    "Tm matches Primer3 with the same conditions. Everything runs on your device.",
  ),
  "sequence-stats": seqTour(
    "Sequence stats",
    "Length, composition, GC and mass for DNA, RNA or protein.",
    [
      { title: "One or many", text: "For many sequences you also get N50, L50 and the length range." },
      { title: "Composition", text: "Each letter as a count and a percent." },
    ],
    [{ title: "Read the tiles", text: "The main numbers sit at the top. The table lists every sequence." }, SAVE_TIP],
    LOCAL,
  ),
};

const ONLINE_EBI = "Clustal Omega and MUSCLE run at EBI, so your sequences are sent there. The in-browser aligner keeps them on your device.";

export const alignmentWalkthroughs: Record<string, WalkStep[]> = {
  "pairwise-align": seqTour(
    "Pairwise align",
    "Lines up two DNA or protein sequences to show where they match.",
    [
      { title: "Global", text: "Aligns the whole length of both, like EMBOSS needle." },
      { title: "Local", text: "Finds the best matching region only, like EMBOSS water." },
    ],
    [
      { title: "Add the second sequence", text: "Sequence A and B each take a paste, a file or a project file." },
      { title: "Read the result", text: "| means the same letter, : a similar one. Score, identity and gaps sit at the top." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  "multiple-align": seqTour(
    "Multiple align",
    "Aligns a set of related sequences column by column.",
    [
      { title: "Clustal Omega or MUSCLE", text: "Standard aligners, run for you at EBI." },
      { title: "In this browser", text: "A quick aligner that also works offline." },
    ],
    [
      { title: "Press Align", text: "EBI jobs show their status while they run. You can cancel any time." },
      { title: "Read the columns", text: "Colours group similar letters. The bar under each block shows how conserved a column is." },
      { title: "Make a tree", text: "Open the result in Tree to see how the sequences are related." },
    ],
    ONLINE_EBI,
  ),
  blast: seqTour(
    "BLAST",
    "Searches public databases for sequences like yours.",
    [
      { title: "NCBI or EBI", text: "NCBI for nr and core_nt (desktop app), EBI for UniProt, PDB and ENA." },
      { title: "Right program", text: "The program follows your query: blastn or blastx for DNA, blastp or tblastn for protein." },
    ],
    [
      { title: "Wait for the search", text: "It runs at NCBI or EBI. The page shows the status and keeps your last search." },
      { title: "Read the hits", text: "Lower E-values are better. Tap a hit to see its alignment." },
      { title: "Keep the hits", text: "Save the table, or send the matching parts to Multiple align." },
    ],
    "Your sequence is sent to NCBI or EBI to be searched.",
  ),
  "dot-plot": seqTour(
    "Dot plot",
    "Draws two sequences against each other, so matches, gaps, inversions and repeats show up as lines.",
    [
      { title: "One or two sequences", text: "Add two sequences, or only one to see its repeats. DNA and protein both work, up to whole bacterial genomes." },
      { title: "Window and threshold", text: "A window is drawn when enough of its letters match. Raise them to hide noise." },
    ],
    [
      { title: "Read the plot", text: "Teal lines are matches on the same strand, amber ones on the other strand. Tap the plot to read the positions." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  tree: seqTour(
    "Tree",
    "Draws how aligned sequences are related, with neighbour joining or UPGMA.",
    [
      { title: "Any alignment", text: "Aligned FASTA, Clustal or PHYLIP, or a Newick tree to draw." },
      { title: "Bootstrap", text: "Shows how well each group is supported." },
    ],
    [
      { title: "Pick a distance", text: "p-distance works for anything. Kimura is a good choice for close relatives." },
      { title: "Root it", text: "Midpoint rooting is the default. Pick an outgroup if you know one." },
      { title: "Export", text: "Download the tree as Newick, SVG or PNG." },
    ],
    LOCAL,
  ),
};

export const proteinWalkthroughs: Record<string, WalkStep[]> = {
  structure: [
    {
      id: "welcome",
      kind: "info",
      title: "Structure",
      body: "Shows a protein in 3D, the same viewer as in ORF Sorter.",
      bullets: [
        { title: "By ID", text: "A PDB ID such as 4HHB gives the lab structure. A UniProt accession gives the AlphaFold model." },
        { title: "From a sequence", text: "ESMFold predicts the structure in a few seconds, up to 400 amino acids." },
      ],
    },
    {
      id: "tips",
      kind: "tips",
      title: "How to use Structure",
      body: "A normal session:",
      steps: [
        { title: "Get a structure", text: "Type an ID, paste a sequence, or open a PDB or mmCIF file." },
        { title: "Turn it", text: "Drag to move, right-drag to rotate, scroll to zoom. On a phone: Drag to rotate, pinch to zoom." },
        { title: "Read the colours", text: "Predictions are coloured by confidence, lab structures by chain. N to C shows the chain from start to end." },
        { title: "Keep it", text: "Save the structure file, or a PNG picture of the view." },
      ],
      note: "Files you open stay on your device. IDs and sequences are sent to RCSB PDB, AlphaFold DB or ESMFold.",
    },
  ],
  "protein-props": seqTour(
    "Protein properties",
    "Mass, isoelectric point, composition and a hydropathy plot, like ExPASy ProtParam.",
    [
      { title: "One or many", text: "A single protein in full, and a table when the file has more." },
      { title: "Hydropathy", text: "Window 9 shows surface regions. Window 19 finds stretches that could cross a membrane." },
    ],
    [
      { title: "Read the tiles", text: "Mass, pI and GRAVY sit at the top. Everything else is in the Properties table." },
      { title: "Point at the chart", text: "Read the hydropathy of any residue." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  domains: seqTour(
    "Domains",
    "Finds domains and families in a protein and draws them along it.",
    [
      { title: "UniProt accession", text: "Instant: InterPro already has the matches." },
      { title: "Any sequence", text: "InterProScan at EBI scans it in a few minutes." },
    ],
    [
      { title: "Read the map", text: "Families, domains, sites and superfamilies each have their own colour. Tap a bar for details." },
      { title: "More detail", text: "Tick member database matches to see Pfam, CDD, PROSITE and the rest." },
      { title: "Keep it", text: "Save the matches as TSV or GFF3, or the map as SVG or PNG." },
    ],
    "Accessions are looked up at InterPro. Scanned sequences are sent to EBI.",
  ),
  "signal-peptide": seqTour(
    "Signal peptide",
    "Finds signal peptides and membrane helices with Phobius.",
    [
      { title: "Both at once", text: "Phobius tells a signal peptide apart from a membrane helix, which simpler methods mix up." },
      { title: "Many proteins", text: "Up to 100 proteins in one run." },
    ],
    [
      { title: "Press Predict", text: "The job runs at EBI and usually takes under a minute." },
      { title: "Read the picture", text: "The chain runs above the membrane outside the cell and below it inside. Helices cross it." },
      SAVE_TIP,
    ],
    "Your sequences are sent to EBI to be predicted.",
  ),
};

const MAP_TIP = { title: "Read the map", text: "Drag to move, Ctrl and scroll or pinch to zoom. Tap a feature, or a row in the table, for details." };

export const genomeWalkthroughs: Record<string, WalkStep[]> = {
  "gene-predict": seqTour(
    "Gene prediction",
    "Finds the protein-coding genes in a bacterial or archaeal genome with Prodigal.",
    [
      { title: "Just a FASTA", text: "Prodigal learns the genome's own codon and start codon patterns, so no other file is needed. Short contigs use its ready-made models." },
      { title: "More features", text: "tRNA genes and CRISPR arrays can be found in the same run." },
    ],
    [
      MAP_TIP,
      { title: "Sort by start codon", text: "Open in ORF Sorter sends the genome and the new genes there, without GeneMark." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  trna: seqTour(
    "tRNA",
    "Finds tRNA and tmRNA genes with ARAGORN.",
    [
      { title: "Fast", text: "A whole bacterial genome takes a few seconds." },
      { title: "Anticodons", text: "Each tRNA is named by its amino acid and anticodon." },
    ],
    [MAP_TIP, SAVE_TIP],
    LOCAL,
  ),
  crispr: seqTour(
    "CRISPR",
    "Finds CRISPR arrays with PILER-CR.",
    [
      { title: "Arrays", text: "Each array lists its repeat, the number of copies and the spacer length." },
      { title: "Not every genome has one", text: "Many bacteria have no CRISPR array at all." },
    ],
    [MAP_TIP, SAVE_TIP],
    LOCAL,
  ),
  "gene-reader": learnTour(
    "Eukaryote genes",
    "Lays out and explains gene predictions from GENSCAN or AUGUSTUS, for genes with introns.",
    [{ title: "Paste the output", text: "Run GENSCAN or AUGUSTUS on their website, then paste or load what they give back." }],
    [
      { title: "Read a gene", text: "Pick a gene to see its exons and introns, what each part means and how sure the program was." },
      { title: "Keep the result", text: "Download the genes as GFF3, the proteins as FASTA, or open a protein in Protein properties." },
    ],
  ),
  "compare-genomes": seqTour(
    "Compare genomes",
    "Finds the genes two to six genomes share, the ones only one has, and how their start codons differ.",
    [
      { title: "Genomes in", text: "Add a FASTA or GenBank file per genome. Genes are found with Prodigal, or loaded from an NCBI or Prodigal GFF3 file." },
      { title: "Same gene", text: "Two genes count as the same when their proteins are each other's best BLAST match. Pick a lower identity for distant species." },
    ],
    [
      { title: "Read the picture", text: "Bands join stretches of genes in the same order. Amber bands are turned round. Red marks genes no other genome has." },
      { title: "Start codons", text: "The table compares start codon use, and the matrix shows shared genes that start with different codons or at a different place." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  resistance: seqTour(
    "Resistance",
    "Finds known antibiotic resistance genes with NCBI's AMRFinderPlus.",
    [
      { title: "Just a FASTA", text: "Prodigal finds the genes first, then their proteins are compared with NCBI's resistance proteins." },
      { title: "One download", text: "BLAST and the NCBI database, up to 20 MB, download the first time. After that it starts at once." },
      { title: "What is left out", text: "Matches found only by protein family models, and point mutations, are not looked for." },
    ],
    [
      MAP_TIP,
      { title: "Each match", text: "Tap a resistance gene to see the drug class, how close the match is, and the NCBI reference protein." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
};

/** Learn tools start from ready-made examples, so their tips do not begin with adding a sequence. */
function learnTour(title: string, body: string, bullets: { title: string; text: string }[], steps: { title: string; text: string }[], note = LOCAL): WalkStep[] {
  return [
    { id: "welcome", kind: "info", title, body, bullets },
    { id: "tips", kind: "tips", title: `How to use ${title}`, body: "A normal session:", steps, note },
  ];
}

const ONLINE_NCBI = "Your search goes straight from your device to NCBI. BioLoom does not see it.";

export const searchToolWalkthroughs: Record<string, WalkStep[]> = {
  "ncbi-databases": learnTour(
    "NCBI databases",
    "Counts the hits for one search in about 30 NCBI databases, from PubMed to ClinVar and PubChem.",
    [{ title: "One search, every database", text: "Type a gene, protein, disease or any words, then tap Count hits." }],
    [
      { title: "Go deeper", text: "Tap a database name to see the records on the NCBI site, or open them in PubMed or Search here." },
      { title: "Keep the counts", text: "Download the counts as a CSV table." },
    ],
    ONLINE_NCBI,
  ),
  pubmed: learnTour(
    "PubMed",
    "Finds articles with their authors, journal, year and abstract.",
    [{ title: "Years", text: "Set a first and last year to narrow the search." }],
    [
      { title: "Read an abstract", text: "Tap a title. Links go to PubMed, the DOI and free full text." },
      { title: "Keep the list", text: "Download a CSV, a RIS file for Zotero, EndNote or Mendeley, or a reference list." },
    ],
    ONLINE_NCBI,
  ),
  "species-genomes": learnTour(
    "Species genomes",
    "Shows the chromosomes and genome size of any species in Ensembl, and where a gene sits.",
    [{ title: "Pick a species", text: "Choose a group, then type a name to filter the list." }],
    [
      { title: "Find a gene", text: "Type a gene symbol such as BRCA2. Its place shows as a red mark on the chromosome." },
      { title: "Keep the result", text: "Download the chromosome sizes or the picture." },
    ],
    "Requests go straight from your device to Ensembl.",
  ),
};

export const rnaWalkthroughs: Record<string, WalkStep[]> = {
  "rna-structure": seqTour(
    "RNA structure",
    "Folds an RNA into its most stable secondary structure with RNAfold from the ViennaRNA Package.",
    [
      { title: "Sequence in", text: "Paste RNA or DNA (T is read as U), or load a FASTA file. Up to 4,000 bases." },
      { title: "Settings", text: "37 °C and no lonely pairs match the RNAfold web server. Tick Circular RNA for a circle." },
    ],
    [
      { title: "Read the picture", text: "Green bases are sure, amber fairly sure, red unsure. Tap a base to see its partner." },
      { title: "More views", text: "Pair probabilities shows every possible pair. Dot-bracket gives the structure as text." },
      SAVE_TIP,
    ],
    LOCAL,
  ),
  ncrna: learnTour(
    "ncRNA search",
    "Finds microRNAs, tRNAs, rRNAs and other non-coding RNAs in RNAcentral, which joins miRBase, Rfam, Ensembl and more.",
    [{ title: "Search", text: "Type a name such as mir-21. Pick an RNA type or a species to narrow it down." }],
    [
      { title: "Open the source", text: "Each result links to RNAcentral, miRBase, Rfam and Ensembl." },
      { title: "Fold it", text: "RNAs with an Ensembl gene can go straight to RNA structure." },
    ],
    "Your search goes straight from your device to EBI.",
  ),
};

export const learnWalkthroughs: Record<string, WalkStep[]> = {
  "scoring-matrix": learnTour(
    "Scoring matrices",
    "Shows the BLOSUM and PAM tables that alignment and BLAST use to score amino acid pairs.",
    [{ title: "Colours", text: "Teal cells are swaps seen often in related proteins, red ones are rare swaps." }],
    [
      { title: "Pick a matrix", text: "Start with BLOSUM62, then compare BLOSUM45 and BLOSUM80." },
      { title: "Tap a cell", text: "The sentence above the table explains that score." },
    ],
  ),
  "align-algorithms": learnTour(
    "Alignment step by step",
    "Fills the Needleman-Wunsch or Smith-Waterman table one cell at a time, with the working shown.",
    [{ title: "Short sequences", text: "Up to 20 letters each, so the whole table fits." }],
    [
      { title: "Next cell or Play", text: "Each step shows the three moves and which one wins." },
      { title: "Read the alignment", text: "When the table is full, the path back through the arrows is the alignment." },
    ],
  ),
  guides: learnTour(
    "Reading results",
    "Short guides to dot plots, alignments, BLAST results and gene predictions.",
    [{ title: "Pick a guide", text: "Each guide ends with a button to try it in the matching tool." }],
    [{ title: "Pick a guide", text: "Use the list on the left, or at the top on a phone." }],
  ),
};

const GENES_IN = { title: "Genome and genes", text: "Open a genome (FASTA or GenBank). Genes are found with Prodigal, or come from your own GFF3 or GeneMark file." };

export const orfWalkthroughs: Record<string, WalkStep[]> = {
  "orf-sorter": learnTour(
    "ORF Sorter",
    "Sorts every gene of a bacterial genome by its start codon: ATG, or an alternative start such as GTG or TTG.",
    [GENES_IN, { title: "One job", text: "This tool sorts and lists the genes. Codon numbers, the map, logos and 3D structures each have their own tool, one tap away." }],
    [
      { title: "Sort", text: "Press Sort genes, or try the example M. tuberculosis genome." },
      { title: "Pick genes", text: "Tap ATG, GTG, TTG or Other to list those genes. Tap a gene to choose it." },
      SAVE_TIP,
    ],
  ),
  "start-codons": learnTour(
    "Start and stop codons",
    "Counts start and stop codons, and compares genes that start with ATG with genes that start another way.",
    [GENES_IN],
    [
      { title: "Read the table", text: "Length, GC and stop codons side by side for the two groups." },
      SAVE_TIP,
    ],
  ),
  "genome-map": learnTour(
    "Genome map",
    "Draws every gene along the genome, coloured by its start codon.",
    [GENES_IN],
    [
      { title: "Move around", text: "Drag to move, scroll or pinch to zoom, or use the arrow keys." },
      { title: "Tap a gene", text: "See its name and codons, then send its protein to Structure." },
      SAVE_TIP,
    ],
  ),
  "sequence-logo": learnTour(
    "Sequence logo",
    "Shows which letters are kept at each position of aligned sequences, like WebLogo.",
    [{ title: "Same length", text: "Use an alignment, or regions of the same size such as the 20 bases before each start codon." }],
    [
      { title: "Read it", text: "A tall stack is a position that hardly changes. The biggest letter is the most common one." },
      SAVE_TIP,
    ],
  ),
};

const toolWalkthroughs: Record<string, WalkStep[]> = {
  ...orfWalkthroughs,
  search: searchWalkthrough,
  ...sequenceWalkthroughs,
  ...alignmentWalkthroughs,
  ...proteinWalkthroughs,
  ...genomeWalkthroughs,
  ...learnWalkthroughs,
  ...searchToolWalkthroughs,
  ...rnaWalkthroughs,
};

export type TourChoice = {
  theme: ThemePref;
};

export function walkthroughFor(
  routeName: string,
  toolId?: string,
  desktop = false,
): { key: string; steps: WalkStep[] } {
  if (routeName === "tool" && toolId && toolWalkthroughs[toolId]) {
    return { key: toolTourKey(toolId), steps: toolWalkthroughs[toolId] };
  }
  return { key: APP_TOUR_KEY, steps: desktop ? desktopAppWalkthrough : appWalkthrough };
}
