import type { ThemePref } from "./theme";

export type WalkStep =
  | { id: string; kind: "info"; title: string; body: string; bullets?: { title: string; text: string }[] }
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
    id: "welcome",
    kind: "info",
    title: "Welcome to BioLoom",
    body: "A bioinformatics workbench. Files stay on your device. Tools marked Open are ready, and more are on the way.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards. Coming soon tools are marked clearly." },
      { title: "Projects", text: "Save files and results into a project that every tool can use." },
      { title: "Walkthrough", text: "Replay tips any time from Walkthrough in the menu." },
    ],
  },
  {
    id: "theme",
    kind: "theme",
    title: "Light or dark?",
    body: "Pick how the app looks. You can change it later in Settings.",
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
    id: "welcome",
    kind: "info",
    title: "Welcome to BioLoom",
    body: "A bioinformatics workbench on this computer. Files stay in folders you choose. Tools marked Open are ready, and more are on the way.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards. Coming soon tools are marked clearly." },
      { title: "Projects", text: "A folder on disk holds every project so tools can share files." },
      { title: "Walkthrough", text: "Replay tips any time from Walkthrough in the menu." },
    ],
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

export const orfSorterWalkthrough: WalkStep[] = [
  {
    id: "welcome",
    kind: "info",
    title: "ORF Sorter",
    body: "Takes GeneMark gene predictions for a bacterium and sorts every gene by its start codon (ATG vs GTG, TTG and others).",
    bullets: [
      { title: "Sort", text: "Standard and alternative starts go to separate FASTA files." },
      { title: "Explore", text: "Genome map, gene table and start codon charts." },
      { title: "3D", text: "Open any gene to see its real protein structure." },
    ],
  },
  {
    id: "tips",
    kind: "tips",
    title: "How to use ORF Sorter",
    body: "A normal session:",
    steps: [
      {
        title: "Load files",
        text: "Drop GeneMark output with the genome FASTA, or try the sample E. coli genome. Nothing is uploaded to a server.",
      },
      {
        title: "Explore",
        text: "Overview, Genome Map, Genes and Start Codons. Click a gene for DNA, protein and structure.",
      },
      {
        title: "Export and save",
        text: "Download FASTA, proteins, table or ZIP, then use Save to project above the tool to keep copies in BioLoom.",
      },
    ],
    note: "Change the theme in Settings. Heavy science loads only when this tool opens.",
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

const toolWalkthroughs: Record<string, WalkStep[]> = {
  "orf-sorter": orfSorterWalkthrough,
  search: searchWalkthrough,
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
