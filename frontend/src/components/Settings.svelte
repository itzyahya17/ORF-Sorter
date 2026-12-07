<script lang="ts">
  import { applyThemePref, themePref, type ThemePref } from "../lib/theme";

  let pref = $state<ThemePref>(themePref());

  function setPref(next: ThemePref) {
    pref = next;
    applyThemePref(next);
  }

  const options: { v: ThemePref; t: string; d: string }[] = [
    { v: "light", t: "Light", d: "Bright background, best in daylight." },
    { v: "dark", t: "Dark", d: "Dark background, easier on the eyes at night." },
    { v: "system", t: "Match my computer", d: "Follows the light or dark setting of your system." },
  ];
</script>

<div class="page">
  <h1>Settings</h1>
  <p class="lead">Choices for the whole workbench. Tool walkthroughs never change these.</p>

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
    <h2>About</h2>
    <p>BioLoom by Yahya Automation. Science for ORF Sorter still runs in your browser with Pyodide. Nothing is uploaded.</p>
    <p class="copy">© Yahya Automation</p>
  </section>
</div>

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
  p {
    color: var(--ink2);
  }
  .lead {
    margin: 0 0 24px;
  }
  section {
    margin-bottom: 28px;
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
  .copy {
    margin-top: 12px;
    font-size: 13px;
  }
</style>
