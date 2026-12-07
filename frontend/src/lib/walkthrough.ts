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
    body: "A bioinformatics workbench. Files stay on your device. ORF Sorter is ready under Genomes; more tools are on the way.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards. Coming soon tools are marked clearly." },
      { title: "Projects", text: "Save files and results into a project that every tool can use." },
      { title: "Walkthrough", text: "Replay tips any time from the button in the left sidebar." },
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
      { title: "Open a tool", text: "Start with ORF Sorter under Genomes, or browse Home." },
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
    body: "A bioinformatics workbench on this computer. Files stay in folders you choose. ORF Sorter is ready under Genomes.",
    bullets: [
      { title: "Home", text: "Open any tool from the cards. Coming soon tools are marked clearly." },
      { title: "Projects", text: "A folder on disk holds every project so tools can share files." },
      { title: "Walkthrough", text: "Replay tips any time from the button in the left sidebar." },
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
      { title: "Open a tool", text: "Start with ORF Sorter under Genomes, or browse Home." },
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

export type TourChoice = {
  theme: ThemePref;
};

export function walkthroughFor(
  routeName: string,
  toolId?: string,
  desktop = false,
): { key: string; steps: WalkStep[] } {
  if (routeName === "tool" && toolId === "orf-sorter") {
    return { key: toolTourKey("orf-sorter"), steps: orfSorterWalkthrough };
  }
  return { key: APP_TOUR_KEY, steps: desktop ? desktopAppWalkthrough : appWalkthrough };
}
