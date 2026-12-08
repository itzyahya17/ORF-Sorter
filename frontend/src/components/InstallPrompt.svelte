<script lang="ts">
  import { onMount } from "svelte";
  import { getEnv } from "../lib/desktop";

  let { onVisible }: { onVisible?: (open: boolean) => void } = $props();

  interface BeforeInstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  }

  const DISMISS = "bioloom-install-dismiss";

  let show = $state(false);
  let ios = $state(false);
  let deferred: BeforeInstallPromptEvent | null = null;

  function setShow(next: boolean) {
    show = next;
    onVisible?.(next);
  }

  onMount(() => {
    const standalone =
      matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || localStorage.getItem(DISMISS) === "1") return;

    const ua = navigator.userAgent;
    const apple =
      /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    void getEnv().then((env) => {
      if (env.desktop || standalone) return;
      if (apple) {
        ios = true;
        setShow(true);
      }
    });

    const onPrompt = (event: Event) => {
      event.preventDefault();
      deferred = event as BeforeInstallPromptEvent;
      ios = false;
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  });

  function dismiss() {
    localStorage.setItem(DISMISS, "1");
    deferred = null;
    setShow(false);
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice;
    deferred = null;
    setShow(false);
    if (choice.outcome !== "accepted") localStorage.setItem(DISMISS, "1");
  }
</script>

{#if show}
  <div class="install" role="region" aria-label="Install BioLoom">
    <p>
      {#if ios}
        Install BioLoom: tap Share, then Add to Home Screen. Your files stay on this device.
      {:else}
        Install BioLoom on this device. It opens like an app, and your files stay here.
      {/if}
    </p>
    <div class="actions">
      {#if !ios}
        <button type="button" class="primary" onclick={install}>Install</button>
      {/if}
      <button type="button" class="ghost" onclick={dismiss}>Not now</button>
    </div>
  </div>
{/if}

<style>
  @media (max-width: 860px) {
    .install {
      /* Keep clear of the sidebar's icon strip on phones. */
      left: 72px !important;
    }
  }
  .install {
    position: fixed;
    z-index: 35;
    left: 12px;
    right: 12px;
    bottom: calc(12px + env(safe-area-inset-bottom));
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--rule);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }
  p {
    margin: 0;
    flex: 1 1 220px;
    color: var(--ink2);
    font-size: 14px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  .primary,
  .ghost {
    border-radius: 8px;
    padding: 8px 14px;
    font-weight: 650;
  }
  .primary {
    background: var(--std);
    color: var(--on-std);
    border: 0;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--rule);
    color: inherit;
  }
</style>
