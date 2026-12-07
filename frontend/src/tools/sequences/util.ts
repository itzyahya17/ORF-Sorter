import { GENETIC_CODES } from "./dna.ts";

/** File name stem for saved results: the loaded file name, else the first sequence ID. */
export function baseName(name: string, summary: { records: { id: string }[] } | null): string {
  const fromFile = name && name !== "Example" && name !== "Pasted text" ? name.replace(/\.[^.]+$/, "") : "";
  const raw = fromFile || summary?.records[0]?.id || "sequence";
  return raw.replace(/[^\w.-]+/g, "_").slice(0, 60) || "sequence";
}

export const CODE_OPTIONS = GENETIC_CODES.map((c) => ({ id: c.id, label: `${c.id}. ${c.name}` }));

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function csv(rows: (string | number)[][]): string {
  return rows
    .map((r) => r.map((v) => (typeof v === "string" && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(","))
    .join("\n") + "\n";
}

/** Paging for long tables: the page shows `size` rows at a time. */
export const PAGE = 200;
