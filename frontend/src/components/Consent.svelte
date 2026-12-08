<script lang="ts">
  /**
   * First visit, after the welcome walkthrough: the privacy notice in the middle of the screen
   * (the page behind it blurred), then a small note at the bottom that BioLoom sets no cookies.
   * Each is shown once per browser. When both are done, `onDone` lets the install offer show.
   */
  import { onMount } from "svelte";

  let { active = false, web = true, onDone }: { active?: boolean; web?: boolean; onDone?: () => void } = $props();

  const PRIVACY = "bioloom-privacy-ok";
  const COOKIES = "bioloom-cookies-ok";

  const seen = (k: string) => {
    try {
      return localStorage.getItem(k) === "1";
    } catch {
      return true;
    }
  };
  const mark = (k: string) => {
    try {
      localStorage.setItem(k, "1");
    } catch {
      /* private mode */
    }
  };

  let privacyOk = $state(true);
  let cookiesOk = $state(true);
  onMount(() => {
    privacyOk = seen(PRIVACY);
    cookiesOk = seen(COOKIES);
  });

  const showPrivacy = $derived(active && !privacyOk);
  // The cookie note is for the website only; the Windows app is not a website.
  const showCookies = $derived(active && privacyOk && web && !cookiesOk);

  let reported = false;
  $effect(() => {
    if (active && privacyOk && (cookiesOk || !web) && !reported) {
      reported = true;
      onDone?.();
    }
  });

  let acceptBtn: HTMLButtonElement | undefined = $state();
  $effect(() => {
    if (showPrivacy) acceptBtn?.focus();
  });

  function acceptPrivacy() {
    mark(PRIVACY);
    privacyOk = true;
  }
  function acceptCookies() {
    mark(COOKIES);
    cookiesOk = true;
  }
</script>

{#if showPrivacy}
  <div class="veil">
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
      <span class="badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="30" height="30"><path d="M12 2.8 4.5 5.6v5.9c0 4.6 3.1 8.6 7.5 9.7 4.4-1.1 7.5-5.1 7.5-9.7V5.6Z" fill="currentColor" opacity="0.18" /><path d="M12 2.8 4.5 5.6v5.9c0 4.6 3.1 8.6 7.5 9.7 4.4-1.1 7.5-5.1 7.5-9.7V5.6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /><path d="m8.6 12.2 2.4 2.4 4.5-4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </span>
      <h2 id="privacy-title">Your privacy</h2>
      <ul>
        <li>
          <span class="pi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="3.5" y="4.5" width="17" height="11.5" rx="2" /><path d="M8 20h8M12 16v4" /><rect x="9.5" y="9" width="5" height="4" rx="1" /><path d="M10.5 9V7.8a1.5 1.5 0 0 1 3 0V9" /></svg></span>
          <p><b>Your files stay on your device.</b> Most tools run in this browser and upload nothing.</p>
        </li>
        <li>
          <span class="pi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5s-1.1 6.1-3.6 8.5c-2.5-2.4-3.6-5.2-3.6-8.5S9.5 5.9 12 3.5Z" /></svg></span>
          <p><b>Online tools send only what you submit.</b> Search, BLAST, multiple alignment, domains, signal peptides and folding send your sequence or search words to NCBI, EBI, UniProt, RCSB PDB, AlphaFold DB, Ensembl or ESMFold.</p>
        </li>
        <li>
          <span class="pi" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 12s3.4-6 9-6c1.6 0 3 .5 4.2 1.2M21 12s-3.4 6-9 6c-1.6 0-3-.5-4.2-1.2" /><path d="M9.9 14.1a3 3 0 0 1 4.2-4.2" /><path d="M4 20 20 4" /></svg></span>
          <p><b>No account and no tracking.</b> Your settings are kept in this browser only.</p>
        </li>
      </ul>
      <div class="row">
        <a href="/privacy" target="_blank" rel="noopener">Read the full privacy policy</a>
        <button type="button" class="primary" bind:this={acceptBtn} onclick={acceptPrivacy}>Accept and continue</button>
      </div>
    </div>
  </div>
{/if}

{#if showCookies}
  <div class="cookies" role="region" aria-label="Cookies">
    <span class="cicon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3.6-3.4A3 3 0 0 1 13.4 5 3 3 0 0 1 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /><circle cx="8.5" cy="11" r="1.2" fill="currentColor" /><circle cx="12" cy="15.5" r="1.2" fill="currentColor" /><circle cx="15.8" cy="13" r="1" fill="currentColor" /></svg>
    </span>
    <p><b>No cookies, no tracking.</b> Your choices are saved in this browser only.</p>
    <button type="button" class="primary" onclick={acceptCookies}>Got it</button>
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    inset: 0;
    z-index: 150;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgba(8, 20, 24, 0.35);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
  }
  .card {
    width: min(480px, 100%);
    max-height: calc(100dvh - 32px);
    overflow: auto;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--rule);
    border-radius: 16px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
    padding: 24px 24px 20px;
  }
  .badge {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 14px;
    color: var(--std);
    background: color-mix(in srgb, var(--std) 12%, var(--panel));
  }
  h2 {
    margin: 14px 0 10px;
    font-family: var(--disp);
    font-size: 22px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 14px;
    color: var(--ink2);
    line-height: 1.45;
  }
  li {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }
  li p {
    margin: 0;
  }
  .pi {
    flex: 0 0 auto;
    width: 38px;
    height: 38px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--std);
    background: color-mix(in srgb, var(--std) 12%, var(--panel));
  }
  .pi svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  li b {
    color: var(--ink);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: 20px;
  }
  .row a {
    color: var(--std);
    font-size: 14px;
  }
  .primary {
    background: var(--std);
    color: var(--on-std);
    border: 0;
    border-radius: 10px;
    padding: 10px 18px;
    font-weight: 650;
    min-height: 44px;
  }
  .cookies {
    position: fixed;
    z-index: 36;
    /* Bottom right, where the install offer shows next. */
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom));
    width: min(360px, calc(100% - 32px));
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px 10px 14px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--rule);
    border-radius: 14px;
    box-shadow: var(--shadow);
  }
  .cicon {
    flex: 0 0 auto;
    color: var(--alt);
    display: grid;
  }
  .cookies p {
    margin: 0;
    flex: 1;
    font-size: 13.5px;
    color: var(--ink2);
  }
  .cookies p b {
    color: var(--ink);
  }
  .cookies .primary {
    padding: 8px 14px;
  }
  @media (max-width: 860px) {
    .cookies {
      left: 70px;
      right: 10px;
      transform: none;
      width: auto;
    }
  }
</style>
