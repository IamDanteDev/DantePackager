<script context="module">
  let nextTooltipId = 0;
</script>

<script>
  import {onDestroy, onMount} from 'svelte';
  import {_} from '../locales/index.js';

  export let text;
  export let icon = '?';

  const tooltipId = `p4-help-tooltip-${nextTooltipId++}`;
  let open = false;
  let pinnedOpen = false;
  let trigger;
  let container;
  let hoverTimer;

  const clearHoverTimer = () => {
    clearTimeout(hoverTimer);
    hoverTimer = null;
  };

  const handleMouseEnter = () => {
    clearHoverTimer();
    hoverTimer = setTimeout(() => {
      if (!pinnedOpen) {
        open = true;
      }
    }, 800);
  };

  const handleMouseLeave = () => {
    clearHoverTimer();
    if (!pinnedOpen && document.activeElement !== trigger) {
      open = false;
    }
  };

  const handleClick = () => {
    pinnedOpen = !pinnedOpen;
    open = pinnedOpen;
  };

  const handleBlur = () => {
    pinnedOpen = false;
    open = false;
  };

  const handleKeydown = (event) => {
    if (event.key === 'Escape') {
      pinnedOpen = false;
      open = false;
    }
  };

  const handleWindowClick = (event) => {
    if (pinnedOpen && container && !container.contains(event.target)) {
      pinnedOpen = false;
      open = false;
    }
  };

  onMount(() => {
    document.addEventListener('click', handleWindowClick, true);
  });

  onDestroy(() => {
    clearHoverTimer();
    document.removeEventListener('click', handleWindowClick, true);
  });
</script>

<span
  bind:this={container}
  class="help-tooltip"
  on:pointerenter={handleMouseEnter}
  on:pointerleave={handleMouseLeave}
>
  <button
    bind:this={trigger}
    class="help-tooltip-trigger"
    type="button"
    aria-label={$_(icon === '!' ? 'options.noteButton' : 'options.helpButton')}
    aria-expanded={open}
    aria-describedby={open ? tooltipId : undefined}
    on:focus={() => {
      open = true;
    }}
    on:blur={handleBlur}
    on:click|stopPropagation|preventDefault={handleClick}
    on:keydown={handleKeydown}
  >{icon}</button>
  {#if open}
    <span class="help-tooltip-content" id={tooltipId} role="tooltip">{text}</span>
  {/if}
</span>

<style>
  .help-tooltip {
    position: relative;
    display: inline-flex;
    vertical-align: middle;
    margin-left: 0.35em;
    line-height: 1;
  }
  .help-tooltip-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.4em;
    height: 1.4em;
    padding: 0;
    border: 1px solid currentColor;
    border-radius: 50%;
    background: transparent;
    color: #4a5562;
    font: inherit;
    font-size: 0.8em;
    line-height: 1;
    cursor: help;
  }
  :global([theme="dark"]) .help-tooltip-trigger {
    color: #d3dae2;
  }
  .help-tooltip-trigger:focus-visible {
    outline: 2px solid #4c97ff;
    outline-offset: 2px;
  }
  .help-tooltip-content {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 1000;
    box-sizing: border-box;
    width: 280px;
    max-width: calc(100vw - 32px);
    padding: 9px 11px;
    border-radius: 6px;
    background: #20242c;
    box-shadow: 0 3px 12px rgba(0, 0, 0, 0.28);
    color: #fff;
    font-size: 14px;
    font-weight: normal;
    line-height: 1.4;
    text-align: left;
    white-space: normal;
    user-select: text;
  }
</style>
