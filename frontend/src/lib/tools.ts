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
};

/** Tools register here. Adding a tool should not require editing the shell layout. */
export const tools: ToolDef[] = [
  {
    id: "orf-sorter",
    name: "ORF Sorter",
    section: "Genomes",
    icon: "/brand/icons/orf-sorter.svg",
    status: "ready",
    route: "/tools/orf-sorter",
  },
];

export function toolsBySection(): Record<ToolSection, ToolDef[]> {
  const order: ToolSection[] = [
    "Search",
    "Sequences",
    "Alignment",
    "Proteins",
    "Genomes",
    "RNA",
    "Learn",
  ];
  const out = Object.fromEntries(order.map((s) => [s, [] as ToolDef[]])) as Record<
    ToolSection,
    ToolDef[]
  >;
  for (const t of tools) out[t.section].push(t);
  return out;
}
