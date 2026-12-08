<script lang="ts">
  import { navigate } from "../lib/router";
  import { getTool, SECTION_ORDER, sectionIcon, tools, toolsBySection, type ToolDef } from "../lib/tools";

  const sections = toolsBySection();
  const ready = tools.filter((t) => t.status === "ready");
  let query = $state("");
  const q = $derived(query.trim().toLowerCase());
  const match = (t: ToolDef) => !q || t.name.toLowerCase().includes(q) || t.blurb.toLowerCase().includes(q) || t.section.toLowerCase().includes(q);

  /** Common ways through BioLoom. Each tool passes its result to the next one. */
  const PATHS: { title: string; ids: string[] }[] = [
    { title: "Start codons of a genome", ids: ["gene-predict", "orf-sorter", "sequence-logo"] },
    { title: "From DNA to protein", ids: ["find-orfs", "translate", "protein-props", "structure"] },
    { title: "Relatives of a protein", ids: ["blast", "multiple-align", "tree"] },
    { title: "Resistance in a genome", ids: ["gene-predict", "resistance", "protein-props"] },
  ];

  function openTool(tool: ToolDef) {
    if (tool.status === "ready") navigate(tool.route);
  }
</script>

<div class="home">
  <header>
    <div class="hero">
      <img src="/brand/logos/bioloom-app.svg" width="52" height="52" alt="" />
      <div>
        <h1>BioLoom</h1>
        <p class="lead">Bioinformatics workbench. Files stay on your device. {ready.length} tools for search, sequences, alignment, proteins, genomes and RNA.</p>
      </div>
    </div>
    <label class="find">
      <span class="sr-only">Find a tool</span>
      <input type="search" placeholder="Find a tool, for example BLAST or start codon" bind:value={query} />
    </label>
  </header>

  {#if !q}
    <section class="paths" aria-label="Common paths">
      <h2>Common paths</h2>
      <div class="path-grid">
        {#each PATHS as p}
          <div class="path">
            <b>{p.title}</b>
            <div class="steps">
              {#each p.ids.map(getTool) as t, i}
                {#if t}
                  <span class="st">
                    {#if i}<span class="arrow" aria-hidden="true">→</span>{/if}
                    <button type="button" class="step" onclick={() => navigate(t.route)}><img src={t.icon} width="20" height="20" alt="" />{t.name}</button>
                  </span>
                {/if}
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#each SECTION_ORDER.filter((sec) => sections[sec].some(match)) as section}
    <section id={`sec-${section}`}>
      <div class="sec-head">
        <img src={sectionIcon(section)} width="22" height="22" alt="" />
        <h2>{section}</h2>
        {#if sections[section].length === 0}
          <span class="chip">Coming soon</span>
        {/if}
      </div>
      <div class="grid">
        {#each sections[section].filter(match) as tool}
          {#if tool.status === "ready"}
            <button type="button" class="card ready" onclick={() => openTool(tool)}>
              <img src={tool.icon} width="34" height="34" alt="" />
              <span class="name">{tool.name}</span>
              <span class="blurb">{tool.blurb}</span>
            </button>
          {:else}
            <div class="card soon" aria-disabled="true">
              <img src={tool.icon} width="34" height="34" alt="" />
              <span class="name">{tool.name}</span>
              <span class="blurb">{tool.blurb}</span>
              <span class="badge muted">Coming soon</span>
            </div>
          {/if}
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .home {
    max-width: 1100px;
  }
  header {
    margin-bottom: 22px;
  }
  h1 {
    margin: 0 0 6px;
    font-family: var(--disp);
    font-size: clamp(26px, 3vw, 32px);
    font-weight: 650;
  }
  .lead {
    margin: 0;
    color: var(--ink2);
    max-width: 52ch;
  }
  section {
    margin-bottom: 26px;
  }
  .sec-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
    color: var(--ink2);
    font-weight: 650;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }
  .chip {
    font-size: 12px;
    color: var(--ink3);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
    gap: 10px;
  }
  .card {
    text-align: left;
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 14px;
    display: grid;
    grid-template-columns: 34px 1fr;
    grid-template-rows: auto auto;
    column-gap: 10px;
    row-gap: 4px;
    color: inherit;
    min-height: 96px;
    position: relative;
  }
  .card img {
    grid-row: 1 / span 2;
    align-self: start;
    margin-top: 2px;
  }
  .name {
    font-weight: 650;
  }
  .hero {
    display: flex;
    gap: 14px;
    align-items: center;
  }
  .hero img {
    flex: 0 0 auto;
  }
  header {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
  }
  .find input {
    width: min(360px, 100%);
    padding: 9px 12px;
    border: 1px solid var(--rule);
    border-radius: 10px;
    background: var(--panel);
    color: var(--ink);
  }
  .find {
    flex: 0 1 360px;
  }
  .path-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
    gap: 10px;
  }
  .path {
    background: linear-gradient(135deg, color-mix(in srgb, var(--std) 9%, var(--panel)), var(--panel));
    border: 1px solid var(--rule);
    border-radius: var(--radius);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .path b {
    font-size: 13.5px;
  }
  .steps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    align-items: center;
  }
  .step {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid var(--rule);
    background: var(--panel);
    color: var(--ink);
    border-radius: 999px;
    padding: 3px 10px 3px 4px;
    font-size: 12.5px;
    font-weight: 600;
  }
  .step:hover {
    border-color: var(--std);
  }
  .st {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .arrow {
    color: var(--ink3);
  }
  @media (max-width: 860px) {
    .step {
      min-height: 40px;
    }
    .find {
      flex: 1 1 100%;
    }
    .find input {
      width: 100%;
    }
  }
  .blurb {
    grid-column: 2;
    color: var(--ink2);
    font-size: 13px;
    line-height: 1.35;
  }
  .badge {
    position: absolute;
    top: 10px;
    right: 10px;
    font-size: 11px;
    font-weight: 650;
    color: var(--std);
  }
  .badge.muted {
    color: var(--ink3);
    font-weight: 500;
  }
  .card.ready:hover {
    border-color: color-mix(in srgb, var(--std) 45%, var(--rule));
    box-shadow: var(--shadow);
  }
  .card.soon {
    opacity: 0.78;
  }
</style>
