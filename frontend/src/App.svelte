<script lang="ts">
  import { toolsBySection } from "./lib/tools";
  const sections = toolsBySection();
</script>

<div class="shell">
  <aside>
    <div class="brand">
      <img src="/brand/logos/bioloom-app.svg" width="28" height="28" alt="" />
      <b>BioLoom</b>
    </div>
    <nav>
      <button type="button" aria-current="page">Home</button>
      <button type="button">Settings</button>
      <button type="button">Walkthrough</button>
    </nav>
    <p class="copy">© Yahya Automation</p>
  </aside>
  <main>
    <h1>BioLoom</h1>
    <p class="lead">Bioinformatics workbench. ORF Sorter is the first tool under Genomes.</p>
    {#each Object.entries(sections) as [section, list]}
      <section>
        <h2>{section}</h2>
        {#if list.length === 0}
          <p class="soon">Coming soon</p>
        {:else}
          <ul>
            {#each list as tool}
              <li>
                <strong>{tool.name}</strong>
                <span>{tool.status === "ready" ? "Ready" : "Coming soon"}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/each}
  </main>
</div>

<style>
  .shell {
    display: grid;
    grid-template-columns: 260px 1fr;
    height: 100%;
  }
  aside {
    background: var(--side);
    color: var(--sidetx);
    padding: 18px 14px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    color: #fff;
    font-family: var(--disp);
    font-size: 18px;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  nav button {
    background: transparent;
    border: 0;
    color: inherit;
    text-align: left;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    font: inherit;
  }
  nav button[aria-current="page"],
  nav button:hover {
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
  }
  .copy {
    margin-top: auto;
    font-size: 12px;
    opacity: 0.75;
  }
  main {
    padding: 28px 32px;
    overflow: auto;
  }
  h1 {
    margin: 0 0 6px;
    font-family: var(--disp);
    font-size: 28px;
  }
  .lead {
    margin: 0 0 24px;
    color: var(--ink2);
  }
  section {
    margin-bottom: 22px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 15px;
    color: var(--ink2);
    font-weight: 600;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 8px;
  }
  li {
    background: var(--panel);
    border: 1px solid var(--rule);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .soon {
    color: var(--ink3);
    margin: 0;
  }
</style>
