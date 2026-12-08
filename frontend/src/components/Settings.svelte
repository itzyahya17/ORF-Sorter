<script lang="ts">
  import { onMount } from "svelte";
  import {
    getEnv,
    loadSettings,
    openFolder,
    setStructuresMode,
    setupFolder,
    type AppSettings,
  } from "../lib/desktop";
  import { getLevel, LEVELS, setLevel, type Level } from "../lib/experience";
  import { applyThemePref, themePref, type ThemePref } from "../lib/theme";
  import { navigate } from "../lib/router";
  import { EBI_DEFAULT_EMAIL, isEmail, savedEbiEmail, setEbiEmail } from "../lib/config";
  import FolderPicker from "./FolderPicker.svelte";

  let pref = $state<ThemePref>(themePref());
  let desktop = $state(false);
  let settings = $state<AppSettings | null>(null);
  let structures = $state<"online" | "offline">("online");
  let error = $state("");
  let pickerOpen = $state(false);
  let pickerKind = $state<"projects" | "input" | "output">("projects");
  let cacheInfo = $state("");
  let ebiEmail = $state(savedEbiEmail());
  let ebiSaved = $state(false);
  const ebiBad = $derived(ebiEmail.trim() !== "" && !isEmail(ebiEmail));

  function saveEbiEmail() {
    if (ebiBad) return;
    setEbiEmail(ebiEmail);
    ebiEmail = ebiEmail.trim();
    ebiSaved = true;
    setTimeout(() => (ebiSaved = false), 2000);
  }

  const options: { v: ThemePref; t: string; d: string }[] = [
    { v: "light", t: "Light", d: "Bright background, best in daylight." },
    { v: "dark", t: "Dark", d: "Dark background, easier on the eyes at night." },
    { v: "system", t: "Match my computer", d: "Follows the light or dark setting of your system." },
  ];

  let level = $state<Level>(getLevel());
  function pickLevel(v: Level) {
    level = v;
    setLevel(v);
  }

  function setPref(next: ThemePref) {
    pref = next;
    applyThemePref(next);
  }

  async function refresh() {
    const env = await getEnv(true);
    desktop = env.desktop;
    if (!env.desktop) {
      settings = null;
      return;
    }
    settings = await loadSettings();
    structures = settings.structures;
    try {
      const r = await fetch("/api/cache_info");
      const d = await r.json();
      const mb = Math.max(1, Math.round((d.bytes || 0) / (1024 * 1024)));
      cacheInfo = d.count ? `${d.count} saved (${mb} MB)` : "None saved yet";
    } catch {
      cacheInfo = "";
    }
  }

  onMount(() => {
    void refresh().catch((e) => {
      error = e instanceof Error ? e.message : String(e);
    });
  });

  async function onStructures(mode: "online" | "offline") {
    error = "";
    try {
      await setStructuresMode(mode);
      structures = mode;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  function changeFolder(kind: "projects" | "input" | "output") {
    pickerKind = kind;
    pickerOpen = true;
  }

  async function onPick(path: string, create: boolean) {
    error = "";
    try {
      await setupFolder(pickerKind, path, create);
      pickerOpen = false;
      await refresh();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function clearCache() {
    if (!confirm("Delete all saved 3D structures? They download again when they are needed.")) return;
    await fetch("/api/cache_clear", { method: "POST", body: "{}" });
    await refresh();
  }
</script>

<div class="page">
  <h1>Settings</h1>
  <p class="lead">Choices for the whole workbench. Tool walkthroughs never change these.</p>

  {#if error}
    <p class="err" role="alert">{error}</p>
  {/if}

  <section>
    <h2>Walkthroughs</h2>
    <div class="pcards" role="radiogroup" aria-label="Walkthroughs">
      {#each LEVELS as o}
        <button type="button" role="radio" aria-checked={level === o.v} onclick={() => pickLevel(o.v)}>
          <b>{o.t}</b>
          <span>{o.d}</span>
        </button>
      {/each}
    </div>
  </section>

  <section>
    <h2>Theme</h2>
    <div class="pcards" role="radiogroup" aria-label="Theme">
      {#each options as o}
        <button type="button" role="radio" aria-checked={pref === o.v} onclick={() => setPref(o.v)}>
          <b>{o.t}</b>
          <span>{o.d}</span>
        </button>
      {/each}
    </div>
  </section>

  <section>
    <h2>Online jobs</h2>
    <label class="field" for="ebi-email">
      <b>Contact email for EBI jobs</b>
      <span>
        Optional. EBI (Clustal Omega, MUSCLE and BLAST) asks for an email with every job and writes to it only if a
        job causes a problem. Leave it empty to use BioLoom's address, {EBI_DEFAULT_EMAIL}.
      </span>
    </label>
    <div class="email">
      <input
        id="ebi-email"
        type="email"
        inputmode="email"
        autocomplete="email"
        placeholder={EBI_DEFAULT_EMAIL}
        bind:value={ebiEmail}
        aria-invalid={ebiBad}
        onkeydown={(e) => e.key === "Enter" && saveEbiEmail()}
      />
      <button type="button" class="ghost" disabled={ebiBad} onclick={saveEbiEmail}>Save</button>
    </div>
    {#if ebiBad}
      <p class="hint bad" role="alert">This does not look like an email address.</p>
    {:else if ebiSaved}
      <p class="hint" role="status">Saved. {ebiEmail ? "New EBI jobs use this address." : "New EBI jobs use BioLoom's address."}</p>
    {/if}
  </section>

  {#if desktop && settings}
    <section>
      <h2>3D structures</h2>
      <div class="pcards" role="radiogroup" aria-label="3D structures">
        <button
          type="button"
          role="radio"
          aria-checked={structures === "online"}
          onclick={() => onStructures("online")}
        >
          <b>Online</b>
          <span>Each structure is fetched when you open its gene. Needs internet, uses almost no disk space.</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={structures === "offline"}
          onclick={() => onStructures("offline")}
        >
          <b>Offline</b>
          <span>Download every structure in the background so genes open without internet later.</span>
        </button>
      </div>
      {#if structures === "offline"}
        <div class="warn" role="status">
          <b>Heads up: slow first download</b>
          Offline mode downloads the structure of every gene in the background. The first time takes a long time,
          often 30 to 60 minutes for one genome, and needs a few hundred MB of disk space for each genome.
        </div>
      {/if}
      <div class="row">
        <div>
          <b>Saved structures</b>
          <span>{cacheInfo || "Checking…"}</span>
        </div>
        <button type="button" class="ghost" onclick={clearCache}>Clear</button>
      </div>
    </section>

    <section>
      <h2>Folders</h2>
      <p class="hint">The projects folder starts empty. Add files yourself from the Projects page.</p>
      <div class="folder">
        <div>
          <b>Projects folder</b>
          <span>{settings.projects_ok ? settings.projects_folder : "Not set up yet"}</span>
        </div>
        <div class="actions">
          <button type="button" class="ghost" disabled={!settings.projects_ok} onclick={() => openFolder("projects")}>
            Open
          </button>
          <button type="button" class="ghost" onclick={() => changeFolder("projects")}>Change</button>
        </div>
      </div>
      <div class="folder">
        <div>
          <b>ORF Sorter input</b>
          <span>{settings.input_ok ? settings.input_folder : "Not set up yet"}</span>
        </div>
        <div class="actions">
          <button type="button" class="ghost" disabled={!settings.input_ok} onclick={() => openFolder("input")}>
            Open
          </button>
          <button type="button" class="ghost" onclick={() => changeFolder("input")}>Change</button>
        </div>
      </div>
      <div class="folder">
        <div>
          <b>ORF Sorter output</b>
          <span>{settings.output_ok ? settings.output_folder : "Not set up yet"}</span>
        </div>
        <div class="actions">
          <button type="button" class="ghost" disabled={!settings.output_ok} onclick={() => openFolder("output")}>
            Open
          </button>
          <button type="button" class="ghost" onclick={() => changeFolder("output")}>Change</button>
        </div>
      </div>
    </section>
  {/if}

  <section>
    <h2>About</h2>
    {#if desktop}
      <p>BioLoom by Yahya Automation. Science runs on this computer. Files leave it only for online jobs such as Search, EBI alignment and BLAST.</p>
    {:else}
      <p>BioLoom by Yahya Automation. Most tools run in your browser. Files leave it only for online jobs such as Search, EBI alignment and BLAST.</p>
    {/if}
    <p><a href="/privacy" onclick={(e) => { e.preventDefault(); navigate("/privacy"); }}>Privacy policy</a></p>
    <details class="progs">
      <summary>Programs inside BioLoom</summary>
      <p>These run unchanged inside the app. Their own licences apply to them.</p>
      <ul>
        <li>Prodigal 2.6.3 (Hyatt et al.), GPL-3.0. <a href="https://github.com/hyattpd/Prodigal/tree/v2.6.3" target="_blank" rel="noopener">Source</a></li>
        <li>ARAGORN 1.2.41 (Laslett and Canbäck), GPL-3.0. <a href="https://www.trna.se/ARAGORN/" target="_blank" rel="noopener">Source</a></li>
        <li>PILER-CR 1.06 (Edgar), public domain. <a href="https://www.drive5.com/pilercr/" target="_blank" rel="noopener">Source</a></li>
        <li>AMRFinderPlus 4.2.7 and its database (NCBI), public domain. <a href="https://github.com/ncbi/amr" target="_blank" rel="noopener">Source</a></li>
        <li>BLAST 2.17.0 (NCBI), public domain, WebAssembly build by biowasm (MIT). <a href="https://github.com/biowasm/biowasm" target="_blank" rel="noopener">Source</a></li>
        <li>
          ViennaRNA Package 2.7.2 (RNAfold; Lorenz et al., Institute for Theoretical Chemistry, University of Vienna), with the NAView layout (copyright Robert E. Bruccoleri,
          used by permission). Free to share with credit to the authors; a paid product needs their permission.
          <a href="/licenses/ViennaRNA-COPYING.txt" target="_blank" rel="noopener">Licence</a>, <a href="https://github.com/ViennaRNA/ViennaRNA" target="_blank" rel="noopener">Source</a>
        </li>
        <li>3Dmol.js, BSD-3-Clause. <a href="https://github.com/3dmol/3Dmol.js" target="_blank" rel="noopener">Source</a></li>
      </ul>
      <p><a href="/licenses/GPL-3.0.txt" target="_blank" rel="noopener">GPL-3.0 licence text</a>. Build scripts: tools/genomes/build_wasm.py and tools/rna/build_wasm.py.</p>
    </details>
    <p class="copy">© Yahya Automation</p>
  </section>
</div>

{#if desktop}
  <FolderPicker
    open={pickerOpen}
    kind={pickerKind}
    title={pickerKind === "projects"
      ? "Choose a projects folder"
      : pickerKind === "input"
        ? "Choose an input folder"
        : "Choose an output folder"}
    onClose={() => (pickerOpen = false)}
    onPick={onPick}
  />
{/if}

<style>
  .page {
    max-width: 720px;
  }
  h1 {
    margin: 0 0 6px;
    font-family: var(--disp);
    font-size: 28px;
  }
  .lead,
  p,
  .hint {
    color: var(--ink2);
  }
  .lead {
    margin: 0 0 18px;
  }
  section {
    margin-bottom: 20px;
  }
  h2 {
    margin: 0 0 10px;
    font-size: 15px;
  }
  .pcards {
    display: grid;
    gap: 8px;
  }
  .pcards button {
    text-align: left;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px 14px;
    display: grid;
    gap: 4px;
    color: inherit;
  }
  .pcards button span {
    color: var(--ink2);
    font-size: 13px;
  }
  .pcards button[aria-checked="true"] {
    border-color: var(--std);
    box-shadow: inset 0 0 0 1px var(--std);
  }
  .warn {
    margin-top: 10px;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid color-mix(in srgb, #c0392b 45%, var(--rule));
    background: color-mix(in srgb, #c0392b 12%, var(--panel));
    color: #9b1c1c;
    font-size: 13px;
    display: grid;
    gap: 4px;
  }
  :global(html[data-theme="dark"]) .warn {
    color: #ffb4a8;
  }
  .row,
  .folder {
    margin-top: 12px;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px 14px;
  }
  .row span,
  .folder span {
    display: block;
    color: var(--ink3);
    font-size: 13px;
    word-break: break-all;
  }
  .actions {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 6px 10px;
    color: inherit;
  }
  .ghost:disabled {
    opacity: 0.45;
  }
  .hint {
    margin: 0 0 10px;
    font-size: 13px;
  }
  .err {
    background: color-mix(in srgb, var(--danger) 12%, var(--panel));
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--rule));
    color: var(--danger);
    padding: 10px 12px;
    border-radius: 8px;
  }
  .field {
    display: grid;
    gap: 4px;
    margin-bottom: 8px;
  }
  .field span {
    color: var(--ink2);
    font-size: 13px;
  }
  .email {
    display: flex;
    gap: 8px;
  }
  .email input {
    flex: 1;
    min-width: 0;
    background: var(--panel);
    color: inherit;
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 10px;
    font: inherit;
  }
  .email input[aria-invalid="true"] {
    border-color: var(--danger);
  }
  .hint.bad {
    color: var(--danger);
    margin-top: 6px;
  }
  .email + .hint {
    margin-top: 6px;
  }
  .progs {
    font-size: 14px;
    margin: 0 0 10px;
  }
  .progs summary {
    cursor: pointer;
    font-weight: 600;
  }
  .progs ul {
    margin: 6px 0;
    padding-left: 18px;
  }
  .progs li {
    margin: 3px 0;
  }
  .copy {
    margin-top: 12px;
    font-size: 13px;
  }

  @media (max-width: 560px) {
    h1 {
      font-size: 26px;
    }
    .row,
    .folder {
      flex-direction: column;
      align-items: stretch;
    }
    .actions {
      justify-content: flex-start;
    }
  }
</style>
