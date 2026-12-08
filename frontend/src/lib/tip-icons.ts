/**
 * A small symbol for each walkthrough point, picked from the words in its title, so every tour gets
 * symbols without listing one per tip. Line icons on a 24 by 24 grid, drawn with currentColor.
 */
const ICONS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  add: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8.5v7M8.5 12h7"/>',
  paste: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9.5 3.5h5v3h-5zM9 11h6M9 15h4"/>',
  save: '<path d="M12 4v10M8 10.5 12 14.5l4-4"/><path d="M5 16.5V19h14v-2.5"/>',
  settings: '<path d="M5 7h9M18 7h1M5 17h3M12 17h7"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/><path d="M5 12h1M10 12h9"/><circle cx="8" cy="12" r="2"/>',
  run: '<circle cx="12" cy="12" r="8.5"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
  chart: '<path d="M4 4v16h16"/><path d="m7.5 14.5 3.5-4 3 2.5 4.5-6"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M4 14.5h16M10 10v9"/>',
  map: '<path d="M3.5 12h17"/><rect x="5" y="9" width="3.5" height="6" rx="1"/><rect x="10.5" y="9" width="5" height="6" rx="1"/><path d="M18 10v4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  hand: '<path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-1.5a1.5 1.5 0 0 1 3 0V11m0-1a1.5 1.5 0 0 1 3 0v4.5c0 3.5-2.5 6-6 6s-5-2-6.5-4.5L4.5 13a1.5 1.5 0 0 1 2.5-1.6L9 13.5"/>',
  compare: '<path d="M7 4v16M17 4v16"/><path d="m10 8 4 0M14 8l-1.8-1.8M14 8l-1.8 1.8M14 16h-4M10 16l1.8-1.8M10 16l1.8 1.8"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.8-1 1.3-2-.6-1.3.3-2.5 1.7-2.5h2a3.5 3.5 0 0 0 3.5-3.5c0-5-3.8-9-8.5-9Z"/><circle cx="8" cy="11" r="1.1"/><circle cx="11" cy="7.5" r="1.1"/><circle cx="15.5" cy="8.5" r="1.1"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>',
  home: '<path d="M4 11 12 4.5l8 6.5"/><path d="M6.5 9.5V19h11V9.5"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.4"/><circle cx="12" cy="16.8" r=".6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  warn: '<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  fast: '<path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12Z"/>',
  tree: '<path d="M4 6h5v12H4M9 12h5M14 8h6M14 16h6M14 8v8"/>',
  dna: '<path d="M8 3c0 6 8 6 8 9s-8 3-8 9M16 3c0 6-8 6-8 9s8 3 8 9"/><path d="M9.5 6.5h5M9.5 17.5h5"/>',
  cut: '<circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/><path d="M8.3 15.7 17 5M15.7 15.7 7 5"/>',
  layers: '<path d="m12 4 8.5 4.5L12 13 3.5 8.5Z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5M3.5 16 12 20.5l8.5-4.5"/>',
  idea: '<path d="M9 17.5h6M10 20.5h4"/><path d="M12 3.5a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-.6c0-.8.4-1.5 1-2A6 6 0 0 0 12 3.5Z"/>',
} as const;

export type TipIcon = keyof typeof ICONS;

/** First match wins, so the more specific words come first. */
const RULES: [RegExp, TipIcon][] = [
  [/\b(warning|check)/i, "warn"],
  [/\b(slow|wait|years)\b/i, "clock"],
  [/\bfast\b/i, "fast"],
  [/\b(tree|root|bootstrap)\b/i, "tree"],
  [/\b(enzyme|fragment)/i, "cut"],
  [/\b(colour|color)/i, "palette"],
  [/\b(chart|plot|picture|skew|hydropathy|window|composition|logo)/i, "chart"],
  [/\b(map|genome|circular|linear|arrays)/i, "map"],
  [/\b(save|keep|export|download)\b/i, "save"],
  [/\b(table|column|tiles|list|hits|counts|cell|matrix|three outputs|four views|more views)/i, "table"],
  [/\b(search|find|id|ids|accession|source|database|ncbi|uniprot)\b/i, "search"],
  [/\b(paste|fasta|output)\b/i, "paste"],
  [/\b(add|sequence|input)\b/i, "add"],
  [/\b(compare|both|pair|same|two|global|local)\b/i, "compare"],
  [/\b(pick|choose|set|settings|rules|region|distance|code|conditions|program|clustal)\b/i, "settings"],
  [/\b(press|run|predict|align|fold|design|make|sort|start|job)\b/i, "run"],
  [/\b(tap|point|move|turn|explore|next)\b/i, "hand"],
  [/\b(gene|codon|frame|anticodon|coding)/i, "dna"],
  [/\b(projects?|open)\b/i, "folder"],
  [/\bhome\b/i, "home"],
  [/\b(walkthrough|guide)\b/i, "help"],
  [/\b(deeper|detail|more|many|every|structure)\b/i, "layers"],
  [/\b(read|abstract|result|it)\b/i, "eye"],
];

export function tipIcon(title: string): TipIcon {
  for (const [re, icon] of RULES) if (re.test(title)) return icon;
  return "idea";
}

/** The inner SVG markup for an icon, for {@html} inside a 24 by 24 svg. */
export function tipIconSvg(title: string): string {
  return ICONS[tipIcon(title)];
}
