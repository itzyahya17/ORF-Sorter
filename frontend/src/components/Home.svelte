<script lang="ts">
  import { navigate } from "../lib/router";
  import { SECTION_ORDER, tools, toolsBySection, type ToolDef } from "../lib/tools";

  const sections = toolsBySection();
  const ready = tools.filter((t) => t.status === "ready");

  function openTool(tool: ToolDef) {
    if (tool.status === "ready") navigate(tool.route);
  }
</script>

<div class="home">
  <header>
    <h1>BioLoom</h1>
    <p class="lead">Bioinformatics workbench. Files stay on your device. {ready.length} tools for search, sequences, alignment, proteins, genomes and RNA.</p>
  </header>

  {#each SECTION_ORDER as section}
    <section id={`sec-${section}`}>
      <div class="sec-head">
        <h2>{section}</h2>
        {#if sections[section].length === 0}
          <span class="chip">Coming soon</span>
        {/if}
      </div>
      <div class="grid">
        {#each sections[section] as tool}
          {#if tool.status === "ready"}
            <button type="button" class="card ready" onclick={() => openTool(tool)}>
              <img src={tool.icon} width="34" height="34" alt="" />
              <span class="name">{tool.name}</span>
              <span class="blurb">{tool.blurb}</span>
              <span class="badge">Open</span>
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
    padding-right: 78px;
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
