/**
 * Remote jobs: EBI Job Dispatcher (Clustal Omega, MUSCLE, NCBI BLAST+) and the NCBI BLAST URL API.
 * EBI answers web pages directly. NCBI BLAST does not (no CORS header), so it goes through the
 * desktop app's local server (/api/proxy), which only lets Blast.cgi through.
 */

export const EBI_REST = "https://www.ebi.ac.uk/Tools/services/rest";
export const NCBI_BLAST = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

/**
 * EBI asks every job for a contact email. This is the app's address, not the user's.
 * Change it here if the project gets its own contact address.
 */
export const EBI_EMAIL = "bioloom@yahya-automation.app";

export class JobError extends Error {}

export type JobStatus = "QUEUED" | "RUNNING" | "FINISHED" | "ERROR" | "FAILURE" | "NOT_FOUND" | "WAITING" | "READY" | "FAILED" | "UNKNOWN";

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

async function call(url: string, signal: AbortSignal, init: RequestInit = {}): Promise<Response> {
  const timeout = AbortSignal.timeout(60_000);
  try {
    return await fetch(url, { ...init, signal: AbortSignal.any([signal, timeout]) });
  } catch (e) {
    if (signal.aborted) throw e;
    if (timeout.aborted) throw new JobError("The service took too long to answer.");
    throw new JobError("Could not reach the service. Check your connection.");
  }
}

/** EBI sends errors as a small XML document with a description. */
export function ebiErrorText(body: string): string {
  const m = body.match(/<description>([\s\S]*?)<\/description>/);
  return (m ? m[1] : body).replace(/\s+/g, " ").trim().slice(0, 400);
}

// ---------- EBI ----------

export type EbiTool = "clustalo" | "muscle" | "ncbiblast";

export async function ebiSubmit(tool: EbiTool, params: Record<string, string>, signal: AbortSignal): Promise<string> {
  const body = new URLSearchParams({ email: EBI_EMAIL, ...params });
  const res = await call(`${EBI_REST}/${tool}/run`, signal, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "text/plain" },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new JobError(`EBI did not accept the job: ${ebiErrorText(text)}`);
  const id = text.trim();
  if (!/^[\w.-]+$/.test(id)) throw new JobError(`EBI did not accept the job: ${ebiErrorText(text)}`);
  return id;
}

export async function ebiStatus(tool: EbiTool, id: string, signal: AbortSignal): Promise<JobStatus> {
  const res = await call(`${EBI_REST}/${tool}/status/${encodeURIComponent(id)}`, signal);
  return (await res.text()).trim() as JobStatus;
}

export async function ebiResultTypes(tool: EbiTool, id: string, signal: AbortSignal): Promise<string[]> {
  const res = await call(`${EBI_REST}/${tool}/resulttypes/${encodeURIComponent(id)}`, signal, { headers: { Accept: "application/json" } });
  if (!res.ok) return [];
  const text = await res.text();
  try {
    const j = JSON.parse(text) as { types?: { identifier: string }[] };
    return (j.types || []).map((t) => t.identifier);
  } catch {
    return [...text.matchAll(/<identifier>([^<]+)<\/identifier>/g)].map((m) => m[1]);
  }
}

export async function ebiResult(tool: EbiTool, id: string, type: string, signal: AbortSignal): Promise<string> {
  const res = await call(`${EBI_REST}/${tool}/result/${encodeURIComponent(id)}/${type}`, signal);
  const text = await res.text();
  if (!res.ok) throw new JobError(`Could not get the result from EBI: ${ebiErrorText(text)}`);
  return text;
}

export type PollUpdate = { status: string; elapsed: number; nextCheck: number };

/**
 * Wait for an EBI job. Checks every few seconds (EBI's own clients wait 3 s and up).
 * Returns when the job is finished; throws when it failed.
 */
export async function ebiWait(tool: EbiTool, id: string, signal: AbortSignal, onUpdate: (u: PollUpdate) => void): Promise<void> {
  const started = Date.now();
  let wait = 3000;
  for (;;) {
    const status = await ebiStatus(tool, id, signal);
    onUpdate({ status, elapsed: Date.now() - started, nextCheck: wait });
    if (status === "FINISHED") return;
    if (status === "ERROR" || status === "FAILURE") throw new JobError("The job failed at EBI. Check the input and try again.");
    if (status === "NOT_FOUND") throw new JobError("EBI no longer has this job. Jobs are kept for 7 days.");
    await sleep(wait, signal);
    wait = Math.min(10_000, wait + 1000);
  }
}

// ---------- NCBI BLAST ----------

/** The desktop app's server passes the call on. On the website NCBI cannot be called. */
function ncbiUrl(params: Record<string, string>): string {
  return `/api/proxy?url=${encodeURIComponent(`${NCBI_BLAST}?${new URLSearchParams(params)}`)}`;
}

export async function ncbiSubmit(params: Record<string, string>, signal: AbortSignal): Promise<{ rid: string; rtoe: number }> {
  const body = new URLSearchParams({ CMD: "Put", TOOL: "BioLoom", ...params });
  const res = await call(`/api/proxy?url=${encodeURIComponent(NCBI_BLAST)}`, signal, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: body.toString(),
  });
  const text = await res.text();
  if (res.status === 599) throw new JobError("Could not reach NCBI. Check your connection.");
  if (!res.ok) throw new JobError(`NCBI did not accept the search (${res.status}).`);
  return parsePut(text);
}

export function parsePut(html: string): { rid: string; rtoe: number } {
  const info = html.match(/QBlastInfoBegin([\s\S]*?)QBlastInfoEnd/);
  const rid = info?.[1].match(/RID = (\S+)/)?.[1];
  const rtoe = Number(info?.[1].match(/RTOE = (\d+)/)?.[1] || 30);
  if (!rid) {
    const msg = html.match(/<p class="error">([\s\S]*?)<\/p>/i)?.[1] || html.match(/Message ID#\d+ Error: ([^<\n]+)/)?.[1];
    throw new JobError(`NCBI did not accept the search${msg ? `: ${msg.replace(/<[^>]+>/g, "").trim()}` : "."}`);
  }
  return { rid, rtoe };
}

export function parseSearchInfo(html: string): { status: JobStatus; hits: boolean } {
  const status = (html.match(/Status=(\w+)/)?.[1] || "UNKNOWN") as JobStatus;
  return { status, hits: /ThereAreHits=yes/.test(html) };
}

/**
 * Wait for an NCBI search. NCBI asks clients to check one search at most once a minute,
 * so after the first check (at the estimated time) we wait 60 s between checks.
 */
export async function ncbiWait(rid: string, rtoe: number, signal: AbortSignal, onUpdate: (u: PollUpdate) => void, startedAt = Date.now()): Promise<boolean> {
  let wait = Math.max(10, Math.min(rtoe, 60)) * 1000;
  const since = Date.now() - startedAt;
  if (since > wait) wait = 1000;
  onUpdate({ status: "WAITING", elapsed: Date.now() - startedAt, nextCheck: wait });
  await sleep(wait, signal);
  for (;;) {
    const res = await call(ncbiUrl({ CMD: "Get", FORMAT_OBJECT: "SearchInfo", RID: rid }), signal);
    if (!res.ok) throw new JobError(`NCBI answered with an error (${res.status}).`);
    const { status, hits } = parseSearchInfo(await res.text());
    const next = 60_000;
    onUpdate({ status, elapsed: Date.now() - startedAt, nextCheck: status === "WAITING" ? next : 0 });
    if (status === "READY") return hits;
    if (status === "FAILED") throw new JobError("The search failed at NCBI. Try again, or try a smaller database.");
    if (status === "UNKNOWN") throw new JobError("NCBI no longer has this search. Results are kept for about a day.");
    await sleep(next, signal);
  }
}

export async function ncbiResult(rid: string, signal: AbortSignal): Promise<string> {
  const res = await call(ncbiUrl({ CMD: "Get", FORMAT_TYPE: "JSON2_S", RID: rid }), signal);
  if (!res.ok) throw new JobError(`Could not get the results from NCBI (${res.status}).`);
  return res.text();
}
