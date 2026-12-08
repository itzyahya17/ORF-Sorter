import {
  enaUrl,
  parseElinkIds,
  parseEna,
  parseScanProsite,
  parseUniprotEntry,
  parseUniref,
  proteinGeneUrl,
  SCANPROSITE_MAX,
  scanPrositeUrl,
  uniprotEntryUrl,
  unirefUrl,
  type DetailSection,
} from "./details";
import {
  alphafoldUrl,
  efetchFastaUrl,
  ensemblLookupUrl,
  ensemblSymbolLookupUrl,
  exactFirst,
  ensemblSequenceUrl,
  ensemblSpecies,
  ensemblSymbol,
  ensemblXrefUrl,
  esearchUrl,
  esummaryUrl,
  parseAlphafold,
  parseAssemblySummary,
  parseSequenceReports,
  parseEnsemblLookup,
  parseEnsemblXrefs,
  parseEsearch,
  parseGeneSummary,
  parseLinkNext,
  parseRcsbEntries,
  parseRcsbSearch,
  parseSeqSummary,
  parseUniprot,
  parseEbiProteins,
  ebiProteinsUrl,
  ebiSearchUrl,
  parseEbiSearch,
  ebiByAccessionUrl,
  orderByAccession,
  EBI_PROTEINS,
  ebiToUniprot,
  pdbChainsFasta,
  RCSB_GRAPHQL,
  rcsbEntriesQuery,
  rcsbSearchUrl,
  sequenceReportsUrl,
  sourceInfo,
  uniprotFunction,
  uniprotSearchUrl,
  UNIPROT,
  wrap,
  type Hit,
  type Page,
  type ParsedQuery,
  type PdbChain,
  type SaveOption,
  type SourceId,
} from "./sources";

const TIMEOUT_MS = 20_000;

/** Spaces out calls to one service so we stay under its rate limit. */
class Throttle {
  private nextAt = 0;
  constructor(private gapMs: number) {}
  async wait(signal: AbortSignal): Promise<void> {
    const now = Date.now();
    const at = Math.max(now, this.nextAt);
    this.nextAt = at + this.gapMs;
    if (at > now) await sleep(at - now, signal);
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

// NCBI allows 3 requests a second without an API key. Ensembl allows 15.
const ncbi = new Throttle(400);
const ensembl = new Throttle(80);

export class SourceError extends Error {}
class NotFoundError extends SourceError {}

async function request(
  url: string,
  signal: AbortSignal,
  init: RequestInit = {},
  throttle?: Throttle,
  retries = 2,
  timeoutMs = TIMEOUT_MS,
): Promise<Response> {
  if (throttle) await throttle.wait(signal);
  const timeout = AbortSignal.timeout(timeoutMs);
  const both = AbortSignal.any([signal, timeout]);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: both });
  } catch (e) {
    if (signal.aborted) throw e;
    if (timeout.aborted) throw new SourceError("The site took too long to answer.");
    // NCBI sends its rate limit reply without CORS headers, so it looks like a network error.
    if (throttle === ncbi && retries > 0) {
      await sleep(1200, signal);
      return request(url, signal, init, throttle, retries - 1);
    }
    throw new SourceError("Could not reach the site. Check your connection.");
  }
  if (res.status === 429) {
    if (throttle === ncbi && retries > 0) {
      await sleep(1200, signal);
      return request(url, signal, init, throttle, retries - 1);
    }
    throw new SourceError("The site is busy. Try again in a few seconds.");
  }
  if (res.status === 404) throw new NotFoundError("Not found.");
  if (!res.ok) throw new SourceError(`The site answered with an error (${res.status}).`);
  return res;
}

async function getJson(url: string, signal: AbortSignal, init?: RequestInit, throttle?: Throttle): Promise<any> {
  const res = await request(url, signal, init, throttle);
  try {
    return await res.json();
  } catch {
    throw new SourceError("The site sent a reply BioLoom could not read.");
  }
}

async function getText(url: string, signal: AbortSignal, throttle?: Throttle): Promise<string> {
  const res = await request(url, signal, {}, throttle);
  return res.text();
}

/* ---------------- search ---------------- */

async function ncbiPage(source: SourceId, q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  const size = sourceInfo(source).pageSize;
  const start = cursor ? Number(cursor) : 0;
  const { ids, total } = parseEsearch(await getJson(esearchUrl(source, q, start, size), signal, undefined, ncbi));
  if (!ids.length) return { hits: [], total, next: null };
  const sum = await getJson(esummaryUrl(source, ids), signal, undefined, ncbi);
  let hits: Hit[];
  if (source === "ncbi-gene") hits = parseGeneSummary(sum, ids);
  else if (source === "ncbi-genome") hits = parseAssemblySummary(sum, ids);
  else hits = parseSeqSummary(sum, ids, source as "ncbi-protein" | "ncbi-nucleotide");
  if (source === "ncbi-gene" && start === 0 && q.kind === "text") hits = exactFirst(hits, q.terms);
  const end = start + ids.length;
  return { hits, total, next: end < total ? String(end) : null };
}

const UNIPROT_WAIT_MS = 8000;
let uniprotDownUntil = 0;

/** Call rest.uniprot.org, or skip it for 5 minutes after it failed once. */
async function uniprotRequest(url: string, signal: AbortSignal): Promise<Response> {
  if (Date.now() < uniprotDownUntil) throw new SourceError("UniProt is not answering.");
  try {
    return await request(url, signal, {}, undefined, 0, UNIPROT_WAIT_MS);
  } catch (e) {
    if (!signal.aborted && e instanceof SourceError && !(e instanceof NotFoundError)) uniprotDownUntil = Date.now() + 5 * 60_000;
    throw e;
  }
}

async function uniprotPage(q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  if (cursor?.startsWith("ebi:")) return ebiPage(q, cursor, signal);
  if (cursor?.startsWith("ebis:")) return ebiSearchPage(q, cursor, signal);
  const url = cursor || uniprotSearchUrl(q, sourceInfo("uniprot").pageSize);
  let res: Response;
  try {
    res = await uniprotRequest(url, signal);
  } catch (e) {
    if (signal.aborted || !(e instanceof SourceError)) throw e;
    // rest.uniprot.org is down or blocked: EBI serves the same entries.
    if (q.kind !== "text") return ebiPage(q, null, signal);
    const ranked = await ebiSearchPage(q, null, signal).catch((err) => {
      if (signal.aborted) throw err;
      return null;
    });
    return ranked && ranked.hits.length ? ranked : ebiPage(q, null, signal);
  }
  const json = await res.json();
  const total = Number(res.headers.get("x-total-results"));
  return {
    hits: parseUniprot(json),
    total: Number.isFinite(total) && total > 0 ? total : json?.results?.length ?? 0,
    next: parseLinkNext(res.headers.get("link")),
  };
}

/** Cursor "ebis:<start>". */
async function ebiSearchPage(q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  const size = sourceInfo("uniprot").pageSize;
  const start = cursor ? Number(cursor.split(":")[1]) || 0 : 0;
  const { accessions, total } = parseEbiSearch(await getJson(ebiSearchUrl(q, start, size), signal));
  if (!accessions.length) return { hits: [], total, next: null };
  const json = await getJson(ebiByAccessionUrl(accessions), signal, { headers: { Accept: "application/json" } });
  const hits = orderByAccession(parseEbiProteins(json), accessions);
  const end = start + accessions.length;
  return { hits, total, next: end < total ? `ebis:${end}` : null };
}

/** Cursor "ebi:<offset>:<r|a>:<g|p>": r means reviewed only, p means search by protein name. */
async function ebiPage(q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  const size = sourceInfo("uniprot").pageSize;
  const [, off, mode, field] = (cursor || "ebi:0:r:g").split(":");
  const offset = Number(off) || 0;
  const call = async (rev: boolean, byProtein: boolean): Promise<{ json: any; total: number }> => {
    try {
      const res = await request(ebiProteinsUrl(q, offset, size, rev, byProtein), signal, { headers: { Accept: "application/json" } });
      return { json: await res.json(), total: Number(res.headers.get("x-pagination-totalrecords")) || 0 };
    } catch (e) {
      // EBI answers 404 when nothing matches.
      if (e instanceof NotFoundError) return { json: [], total: 0 };
      throw e;
    }
  };
  const has = (g: { json: any }) => Array.isArray(g.json) && g.json.length > 0;
  let reviewed = mode !== "a";
  let byProtein = field === "p";
  let got = await call(reviewed, byProtein);
  if (!cursor) {
    // Try the wider searches in turn until one finds something.
    const singleWord = q.kind === "text" && !q.terms.includes(" ");
    // Reviewed entries first: by gene, then by protein name. Unreviewed after that.
    const tries: [boolean, boolean][] = singleWord ? [[true, true], [false, false], [false, true]] : [[false, false]];
    for (const [rev, prot] of tries) {
      if (has(got)) break;
      reviewed = rev;
      byProtein = prot;
      got = await call(reviewed, byProtein);
    }
  }
  const hits = parseEbiProteins(got.json);
  const total = got.total || hits.length;
  const end = offset + hits.length;
  return { hits, total, next: end < total ? `ebi:${end}:${reviewed ? "r" : "a"}:${byProtein ? "p" : "g"}` : null };
}

async function pdbPage(q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  const size = sourceInfo("pdb").pageSize;
  const start = cursor ? Number(cursor) : 0;
  const res = await request(rcsbSearchUrl(q, start, size), signal);
  // RCSB answers 204 with no body when nothing matches.
  const found = parseRcsbSearch(res.status === 204 ? null : await res.json());
  if (!found.ids.length) return { hits: [], total: found.total, next: null };
  const data = await getJson(RCSB_GRAPHQL, signal, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: rcsbEntriesQuery(found.ids) }),
  });
  const end = start + found.ids.length;
  return { hits: parseRcsbEntries(data, found.ids), total: found.total, next: end < found.total ? String(end) : null };
}

/** AlphaFold DB has no text search, so models come from the UniProt hits. */
export async function alphafoldFor(accessions: string[], signal: AbortSignal): Promise<Page> {
  const size = sourceInfo("alphafold").pageSize;
  const picked = accessions.slice(0, size);
  const results = await Promise.all(
    picked.map(async (acc) => {
      try {
        return parseAlphafold(await getJson(alphafoldUrl(acc), signal));
      } catch (e) {
        if (signal.aborted) throw e;
        return null; // No model for this protein.
      }
    }),
  );
  const hits = results.filter((h): h is Hit => !!h);
  return { hits, total: hits.length, next: null };
}

async function ensemblPage(q: ParsedQuery, signal: AbortSignal): Promise<Page> {
  let ids: string[];
  if (q.kind === "ensembl") ids = [q.terms.split(".")[0]];
  else {
    const symbol = ensemblSymbol(q);
    if (!symbol) return { hits: [], total: 0, next: null };
    ids = parseEnsemblXrefs(await getJson(ensemblXrefUrl(ensemblSpecies(q), symbol), signal, undefined, ensembl));
  }
  ids = ids.filter((id) => id.startsWith("ENS") || /^[A-Z0-9_.-]+$/i.test(id)).slice(0, sourceInfo("ensembl").pageSize);
  if (!ids.length) return { hits: [], total: 0, next: null };
  const data = await getJson(
    ensemblLookupUrl(),
    signal,
    { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ids }) },
    ensembl,
  );
  const hits = parseEnsemblLookup(data, ids);
  return { hits, total: hits.length, next: null };
}

/** Ensembl by gene symbols, used when the search words are a name rather than a symbol. */
export async function ensemblBySymbols(species: string, symbols: string[], signal: AbortSignal): Promise<Page> {
  const list = [...new Set(symbols.filter(Boolean))].slice(0, sourceInfo("ensembl").pageSize);
  if (!list.length) return { hits: [], total: 0, next: null };
  const data = await getJson(
    ensemblSymbolLookupUrl(species),
    signal,
    { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ symbols: list }) },
    ensembl,
  );
  const byId: Record<string, unknown> = {};
  const order: string[] = [];
  for (const sym of list) {
    const g = data?.[sym] as { id?: string } | undefined;
    if (g?.id) {
      byId[g.id] = g;
      order.push(g.id);
    }
  }
  const hits = parseEnsemblLookup(byId, order);
  return { hits, total: hits.length, next: null };
}

export async function searchSource(source: SourceId, q: ParsedQuery, cursor: string | null, signal: AbortSignal): Promise<Page> {
  switch (source) {
    case "ncbi-gene":
    case "ncbi-protein":
    case "ncbi-nucleotide":
    case "ncbi-genome":
      return ncbiPage(source, q, cursor, signal);
    case "uniprot":
      return uniprotPage(q, cursor, signal);
    case "pdb":
      return pdbPage(q, cursor, signal);
    case "ensembl":
      return ensemblPage(q, signal);
    case "alphafold":
      if (q.kind === "uniprot") return alphafoldFor([q.terms.split(".")[0].toUpperCase()], signal);
      throw new SourceError("Needs UniProt results.");
  }
}

/* ---------------- details ---------------- */

/** Extra text that is not in the search reply. Only UniProt needs this. */
export async function loadSummary(hit: Hit, signal: AbortSignal): Promise<string | undefined> {
  if (hit.source !== "uniprot") return hit.summary;
  try {
    const res = await uniprotRequest(`${UNIPROT}${encodeURIComponent(hit.id)}.json?fields=cc_function`, signal);
    return uniprotFunction(await res.json());
  } catch (e) {
    if (signal.aborted) throw e;
    return uniprotFunction(ebiToUniprot(await ebiEntry(hit.id, signal)));
  }
}

function ebiEntry(accession: string, signal: AbortSignal): Promise<any> {
  return getJson(`${EBI_PROTEINS}/${encodeURIComponent(accession)}`, signal, { headers: { Accept: "application/json" } });
}

/* ---------------- downloads ---------------- */

export type Download = { text: string; mime: string };

const MAX_GENOME_RECORDS = 200;

export async function fetchSave(hit: Hit, opt: SaveOption, signal: AbortSignal): Promise<Download> {
  const fasta = (text: string): Download => {
    if (!text.trim().startsWith(">")) throw new SourceError("The site did not send a sequence.");
    return { text, mime: "text/x-fasta" };
  };
  switch (hit.source) {
    case "ncbi-gene": {
      const r = hit.extra.range as { acc: string; start: number; stop: number; strand: 1 | 2 };
      return fasta(await getText(efetchFastaUrl("nuccore", r.acc, r), signal, ncbi));
    }
    case "ncbi-protein":
    case "ncbi-nucleotide":
      return fasta(await getText(efetchFastaUrl(hit.extra.db as "nuccore" | "protein", hit.id), signal, ncbi));
    case "ncbi-genome": {
      const { accessions: ids, total } = parseSequenceReports(await getJson(sequenceReportsUrl(hit.id), signal));
      if (!ids.length) throw new SourceError("NCBI lists no sequences for this assembly.");
      if (total > MAX_GENOME_RECORDS || ids.length > MAX_GENOME_RECORDS)
        throw new SourceError(`This assembly has ${total} pieces. Download it from NCBI Datasets instead.`);
      const res = await request(
        `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi`,
        signal,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ db: "nuccore", id: ids.join(","), rettype: "fasta", retmode: "text" }),
        },
        ncbi,
      );
      return fasta(await res.text());
    }
    case "uniprot": {
      try {
        const res = await uniprotRequest(`${UNIPROT}${encodeURIComponent(hit.id)}.fasta`, signal);
        return fasta(await res.text());
      } catch (e) {
        if (signal.aborted) throw e;
        const entry = await ebiEntry(hit.id, signal);
        const seq = String(entry?.sequence?.sequence || "");
        if (!seq) throw new SourceError("UniProt did not send a sequence.");
        return { text: `>${hit.id} ${hit.title}\n${wrap(seq)}\n`, mime: "text/x-fasta" };
      }
    }
    case "pdb": {
      if (opt.key === "fasta") return { text: pdbChainsFasta(hit.id, hit.extra.chains as PdbChain[]), mime: "text/x-fasta" };
      const text = await getText(`https://files.rcsb.org/download/${encodeURIComponent(hit.id)}.cif`, signal);
      return { text, mime: "chemical/x-cif" };
    }
    case "alphafold": {
      if (opt.key === "fasta") {
        const seq = String(hit.extra.sequence || "");
        return { text: `>${hit.id} ${hit.extra.description || ""}\n${wrap(seq)}\n`, mime: "text/x-fasta" };
      }
      const url = String(opt.key === "pdb" ? hit.extra.pdbUrl : hit.extra.cifUrl);
      if (!url.startsWith("https://alphafold.ebi.ac.uk/")) throw new SourceError("Unexpected download address.");
      const text = await getText(url, signal);
      return { text, mime: opt.key === "pdb" ? "chemical/x-pdb" : "chemical/x-cif" };
    }
    case "ensembl": {
      if (opt.key === "protein") {
        const t = String(hit.extra.transcript || "");
        return fasta(await getText(ensemblSequenceUrl(t, "protein"), signal, ensembl));
      }
      return fasta(await getText(ensemblSequenceUrl(hit.id, "genomic"), signal, ensembl));
    }
  }
}

/* ---------------- shared by the other Search tools ---------------- */

/** NCBI E-utilities, spaced to stay under NCBI's limit of 3 calls a second. */
export const ncbiJson = (url: string, signal: AbortSignal) => getJson(url, signal, undefined, ncbi);
export const ncbiText = (url: string, signal: AbortSignal) => getText(url, signal, ncbi);
/** Ensembl REST, spaced to stay under its limit. */
export const ensemblJson = (url: string, signal: AbortSignal) => getJson(url, signal, { headers: { Accept: "application/json" } }, ensembl);
/** Any other service that needs no spacing. */
export const plainJson = (url: string, signal: AbortSignal, init?: RequestInit) => getJson(url, signal, init);
export const plainText = (url: string, signal: AbortSignal) => getText(url, signal);

/* ---------------- extra details for one result ---------------- */

/**
 * Loads the extra sections for an opened result. Each part loads on its own and is handed to `add`
 * as soon as it arrives; a part that fails is left out.
 */
export async function loadDetails(hit: Hit, signal: AbortSignal, add: (s: DetailSection) => void): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  const quiet = (p: Promise<unknown>) => tasks.push(p.catch(() => {}));
  if (hit.source === "uniprot") {
    quiet(
      (async () => {
        const res = await uniprotRequest(uniprotEntryUrl(hit.id), signal);
        const d = parseUniprotEntry(await res.json());
        for (const s of d.sections) add(s);
        if (d.sequence && d.sequence.length <= SCANPROSITE_MAX) add(parseScanProsite(await plainJson(scanPrositeUrl(d.sequence), signal), d.prositeNames));
      })(),
    );
    quiet(
      (async () => {
        const s = parseUniref(await plainJson(unirefUrl(hit.id), signal));
        if (s) add(s);
      })(),
    );
  }
  if (hit.source === "ncbi-protein" && hit.extra.uid) {
    quiet(
      (async () => {
        const ids = parseElinkIds(await ncbiJson(proteinGeneUrl(String(hit.extra.uid)), signal)).slice(0, 3);
        if (!ids.length) return;
        const genes = parseGeneSummary(await ncbiJson(esummaryUrl("ncbi-gene", ids), signal), ids);
        for (const g of genes)
          add({
            title: `Gene: ${g.title}`,
            note: "The gene that codes for this protein, from NCBI Gene.",
            items: g.fields.filter((f) => f.value).map((f) => ({ label: f.label, value: f.value, href: f.href })),
          });
      })(),
    );
  }
  if (hit.source === "ncbi-nucleotide" && hit.extra.insd) {
    quiet(
      (async () => {
        const s = parseEna(await plainJson(enaUrl(hit.id), signal));
        if (s) add(s);
      })(),
    );
  }
  await Promise.all(tasks);
}
