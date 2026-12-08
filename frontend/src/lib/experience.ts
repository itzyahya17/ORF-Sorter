/**
 * How much help the user wants, asked first in the welcome walkthrough and changeable in Settings.
 * Beginner: every tool's walkthrough plays the first time the tool opens.
 * Some experience: the welcome walkthrough, plus only the tools that need a few steps to use.
 * Expert: no walkthroughs at all. Any of them can still be played from the Walkthrough button.
 */
export type Level = "beginner" | "intermediate" | "pro";

const KEY = "bioloom-level";

export const LEVELS: { v: Level; t: string; d: string }[] = [
  { v: "beginner", t: "New to this", d: "Every tool shows a short walkthrough the first time you open it." },
  { v: "intermediate", t: "Some experience", d: "This welcome, plus walkthroughs only for the tools that take a few steps." },
  { v: "pro", t: "I know these tools", d: "No walkthroughs. You can still play any of them from the Walkthrough button." },
];

/** Tools with a few steps or choices to learn: these still get a walkthrough at "Some experience". */
export const ESSENTIAL_TOURS = new Set([
  "orf-sorter",
  "gene-predict",
  "resistance",
  "compare-genomes",
  "blast",
  "multiple-align",
  "structure",
  "primer-design",
  "sequence-logo",
  "rna-structure",
]);

export function getLevel(): Level {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "beginner" || v === "intermediate" || v === "pro") return v;
  } catch {
    /* ignore */
  }
  return "beginner";
}

export function setLevel(level: Level): void {
  try {
    localStorage.setItem(KEY, level);
  } catch {
    /* ignore */
  }
}

/** Whether this tool's walkthrough should play by itself the first time the tool opens. */
export function autoTour(toolId: string, level: Level = getLevel()): boolean {
  if (level === "pro") return false;
  if (level === "intermediate") return ESSENTIAL_TOURS.has(toolId);
  return true;
}
