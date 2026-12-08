<script lang="ts">
  import { onMount } from "svelte";
  import { listFolders, loadLocations, type PlaceSuggest } from "../lib/desktop";

  let {
    open = false,
    title = "Choose a folder",
    kind = "projects",
    onClose,
    onPick,
  }: {
    open?: boolean;
    title?: string;
    kind?: "projects" | "input" | "output";
    onClose: () => void;
    onPick: (path: string, create: boolean) => void;
  } = $props();

  let path = $state("");
  let parent = $state<string | null>(null);
  let dirs = $state<{ name: string; path: string }[]>([]);
  let suggests = $state<PlaceSuggest[]>([]);
  let error = $state("");
  let busy = $state(false);

  async function go(next: string) {
    busy = true;
    error = "";
    try {
      const d = await listFolders(next || "drives");
      path = d.path || "";
      parent = d.parent;
      dirs = d.dirs || [];
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    void (async () => {
      try {
        const loc = await loadLocations();
        suggests = loc[kind] || [];
        const start = loc.places?.[0]?.path || loc.desktop || "drives";
        await go(start || "drives");
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    })();
  });

  $effect(() => {
    if (open) {
      void (async () => {
        try {
          const loc = await loadLocations();
          suggests = loc[kind] || [];
        } catch {
          /* ignore */
        }
      })();
    }
  });
</script>

{#if open}
  <div class="fb" role="dialog" aria-modal="true" aria-label={title}>
    <div class="fb-in">
      <header>
        <h2>{title}</h2>
        <button type="button" class="link" onclick={onClose}>Close</button>
      </header>

      {#if suggests.length}
        <div class="suggest">
          {#each suggests as s}
            <button
              type="button"
              onclick={() => onPick(s.path, !s.exists)}
            >
              <b>{s.label}</b>
              <span>{s.path}</span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="bar">
        <button type="button" disabled={!parent || busy} onclick={() => go(parent || "drives")}>Up</button>
        <code title={path}>{path || "This PC"}</code>
      </div>

      {#if error}
        <p class="err">{error}</p>
      {/if}

      <ul>
        {#each dirs as d}
          <li>
            <button type="button" onclick={() => go(d.path)}>{d.name}</button>
          </li>
        {:else}
          <li class="empty">No folders inside.</li>
        {/each}
      </ul>

      <footer>
        <button type="button" class="btn" onclick={onClose}>Cancel</button>
        <button
          type="button"
          class="btn primary"
          disabled={!path || busy}
          onclick={() => onPick(path, false)}
        >
          Use this folder
        </button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .fb {
    position: fixed;
    inset: 0;
    z-index: 220;
    display: grid;
    place-items: center;
    padding: 20px;
    background: rgba(5, 20, 24, 0.55);
  }
  .fb-in {
    width: min(560px, 96vw);
    max-height: 86vh;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    color: var(--ink);
    border-radius: 14px;
    border: 1px solid var(--rule);
    overflow: hidden;
  }
  header,
  footer,
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 14px;
  }
  header {
    justify-content: space-between;
    border-bottom: 1px solid var(--rule);
  }
  footer {
    justify-content: flex-end;
    border-top: 1px solid var(--rule);
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .suggest {
    display: grid;
    gap: 6px;
    padding: 10px 14px 0;
  }
  .suggest button {
    text-align: left;
    background: color-mix(in srgb, var(--std) 8%, var(--panel));
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 10px;
    color: inherit;
    display: grid;
    gap: 2px;
  }
  .suggest span,
  .bar code {
    color: var(--ink3);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar {
    border-bottom: 1px solid var(--rule);
  }
  .bar code {
    flex: 1;
    font-family: inherit;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 6px;
    overflow: auto;
    flex: 1;
    min-height: 180px;
  }
  li button {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 0;
    border-radius: 8px;
    padding: 8px 10px;
    color: inherit;
  }
  li button:hover {
    background: color-mix(in srgb, var(--std) 10%, var(--panel));
  }
  .empty {
    color: var(--ink3);
    padding: 12px;
  }
  .err {
    margin: 8px 14px 0;
    color: var(--danger);
  }
  .link {
    background: transparent;
    border: 0;
    color: var(--ink2);
  }
  .btn {
    background: var(--bg);
    border: 1px solid var(--rule);
    border-radius: 8px;
    padding: 8px 12px;
    color: inherit;
  }
  .btn.primary {
    background: var(--std);
    border-color: var(--std);
    color: var(--on-std);
    font-weight: 600;
  }
</style>
