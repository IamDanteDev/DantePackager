<script>
  import {tick} from 'svelte';
  import {_} from '../locales/index.js';
  import Section from './Section.svelte';
  import {consoleEntries, clearConsole} from './console-store.js';

  let list;

  $: if ($consoleEntries.length && list) {
    tick().then(() => {
      list.scrollTop = list.scrollHeight;
    });
  }
</script>

<style>
  .header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .header h2 {
    margin-right: auto;
  }
  .log {
    max-height: 220px;
    overflow: auto;
    background: #f5f5f5;
    border: 1px solid #ccc;
    border-radius: 2px;
    padding: 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.8em;
  }
  :global([theme="dark"]) .log {
    background: #161616;
    border-color: #555;
  }
  .line {
    display: flex;
    gap: 8px;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .time {
    flex: none;
    opacity: 0.6;
  }
  .message {
    min-width: 0;
  }
  .warn .message {
    color: #8a5a00;
  }
  .error .message {
    color: #b00020;
  }
  :global([theme="dark"]) .warn .message {
    color: #ffcc66;
  }
  :global([theme="dark"]) .error .message {
    color: #ff8080;
  }
  .empty {
    font-style: italic;
    opacity: 0.7;
  }
</style>

<Section accent="#6c757d">
  <div class="header">
    <h2>{$_('p4.console')}</h2>
    <button type="button" on:click={clearConsole} disabled={$consoleEntries.length === 0}>
      {$_('p4.consoleClear')}
    </button>
  </div>
  {#if $consoleEntries.length === 0}
    <p class="empty">{$_('p4.consoleEmpty')}</p>
  {:else}
    <div class="log" bind:this={list}>
      {#each $consoleEntries as entry (entry.id)}
        <div class="line {entry.level}">
          <span class="time">{entry.time}</span>
          <span class="message">{entry.text}</span>
        </div>
      {/each}
    </div>
  {/if}
</Section>
