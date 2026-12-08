<script lang="ts">
  import type { ToolDef } from "../lib/tools";
  import { navigate } from "../lib/router";

  let { tool }: { tool: ToolDef } = $props();
</script>

<div class="page">
  <img src={tool.icon} width="40" height="40" alt="" />
  <h1>{tool.name}</h1>
  <p>{tool.blurb}</p>
  <p class="soon">Coming soon. This tool is on the BioLoom roadmap.</p>
  <button type="button" onclick={() => navigate("/")}>Back to Home</button>
</div>

<style>
  .page {
    max-width: 480px;
    display: grid;
    gap: 8px;
    align-content: start;
  }
  h1 {
    margin: 4px 0 0;
    font-family: var(--disp);
    font-size: 28px;
  }
  p {
    margin: 0;
    color: var(--ink2);
  }
  .soon {
    color: var(--alt);
    font-weight: 600;
  }
  button {
    margin-top: 12px;
    width: fit-content;
    min-height: 44px;
    background: var(--std);
    color: var(--on-std);
    border: 0;
    border-radius: 8px;
    padding: 10px 14px;
    font-weight: 650;
  }
</style>
