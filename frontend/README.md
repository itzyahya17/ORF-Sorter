# BioLoom frontend

Svelte + Vite + TypeScript workbench shell.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173

- Home, Settings, Projects (IndexedDB), walkthroughs
- ORF Sorter under Genomes embeds the legacy `web/` app at `/orf-embed/` (same origin; Pyodide loads only then)
- Brand files in `public/brand/` (source of truth: `../brand/`)

```bash
npm run check
npm run build
npm run preview
```
