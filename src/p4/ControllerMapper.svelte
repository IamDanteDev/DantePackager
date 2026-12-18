<script>
  import {_} from '../locales/index.js';
  import {
    SWITCH_BUTTONS,
    SHOULDER_BUTTONS,
    SCRATCH_KEYS,
    CONTROLS_PRESETS,
    getPresetControls,
    generateSwitchControlsFile
  } from '../packager/switch-controls.js';

  export let value; // Record<button, scratchKey>, mutated in place

  let activeButton = null;
  let selectedPreset = 'default';

  const buttonLabel = {
    zl: 'ZL', zr: 'ZR',
    lUp: 'L↑', lRight: 'L→', lDown: 'L↓', lLeft: 'L←', lClick: 'L3',
    rUp: 'R↑', rRight: 'R→', rDown: 'R↓', rLeft: 'R←', rClick: 'R3',
    minus: '−', plus: '+',
    left: '←', up: '↑', right: '→', down: '↓',
    y: 'Y', x: 'X', b: 'B', a: 'A',
    l: 'L', r: 'R'
  };

  const setKey = (button, key) => {
    value[button] = key;
    value = value;
    activeButton = null;
    selectedPreset = 'custom';
  };

  const applyPreset = (event) => {
    selectedPreset = event.target.value;
    const preset = getPresetControls(selectedPreset);
    for (const button of [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS]) {
      value[button] = preset[button] || '';
    }
    value = value;
  };

  // Button positions on a 480x300 viewBox, Pro Controller layout.
  const POSITIONS = {
    zl: {x: 60, y: 30},
    zr: {x: 420, y: 30},
    l: {x: 60, y: 62},
    r: {x: 420, y: 62},
    lClick: {x: 105, y: 105},
    lUp: {x: 105, y: 78}, lRight: {x: 132, y: 105}, lDown: {x: 105, y: 132}, lLeft: {x: 78, y: 105},
    rClick: {x: 285, y: 195},
    rUp: {x: 285, y: 168}, rRight: {x: 312, y: 195}, rDown: {x: 285, y: 222}, rLeft: {x: 258, y: 195},
    minus: {x: 195, y: 60},
    plus: {x: 285, y: 60},
    up: {x: 195, y: 150}, down: {x: 195, y: 210}, left: {x: 165, y: 180}, right: {x: 225, y: 180},
    y: {x: 390, y: 105}, x: {x: 360, y: 135}, b: {x: 390, y: 165}, a: {x: 420, y: 135}
  };

  const keyDisplay = (key) => key || '—';
</script>

<style>
  .mapper {
    margin: 8px 0;
  }
  .preset-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  svg {
    display: block;
    width: 100%;
    max-width: 480px;
    height: auto;
    background: rgba(127, 127, 127, 0.08);
    border-radius: 8px;
  }
  .body {
    fill: rgba(127, 127, 127, 0.25);
    stroke: rgba(127, 127, 127, 0.5);
    stroke-width: 2;
  }
  .hit {
    cursor: pointer;
  }
  .hit circle, .hit rect {
    fill: rgba(15, 189, 140, 0.25);
    stroke: #0FBD8C;
    stroke-width: 1.5;
    transition: fill 0.1s;
  }
  .hit:hover circle, .hit:hover rect {
    fill: rgba(15, 189, 140, 0.5);
  }
  .hit.active circle, .hit.active rect {
    fill: rgba(255, 171, 25, 0.6);
    stroke: #FFAB19;
  }
  .hit text {
    fill: currentColor;
    font-size: 11px;
    font-family: inherit;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
  }
  .hit .key-label {
    font-size: 10px;
    font-weight: bold;
  }
  .popup {
    margin-top: 8px;
    padding: 8px;
    border: 1px solid rgba(127, 127, 127, 0.4);
    border-radius: 4px;
  }
  .popup-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
    font-weight: bold;
  }
  .keys {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    max-height: 140px;
    overflow: auto;
  }
  .keys button {
    font: inherit;
    font-size: 0.8em;
    padding: 3px 7px;
    cursor: pointer;
    border: 1px solid rgba(127, 127, 127, 0.5);
    border-radius: 3px;
    background: transparent;
    color: inherit;
  }
  .keys button:hover {
    border-color: #0FBD8C;
  }
  .keys button.selected {
    background: #0FBD8C;
    border-color: #0FBD8C;
    color: white;
  }
  .unmap {
    margin-top: 6px;
    font-size: 0.85em;
  }
</style>

<div class="mapper">
  <div class="preset-row">
    <label>
      {$_('options.switchControlsPreset')}
      <select bind:value={selectedPreset} on:change={applyPreset}>
        {#each CONTROLS_PRESETS as preset (preset.id)}
          <option value={preset.id}>{preset.label}</option>
        {/each}
        {#if selectedPreset === 'custom'}
          <option value="custom">{$_('options.switchControlsCustom')}</option>
        {/if}
      </select>
    </label>
  </div>

  <svg viewBox="0 0 480 300" role="group" aria-label={$_('options.switchControlsHelp')}>
    <!-- Controller body -->
    <path class="body" d="M 90 45
      Q 60 45 55 75 L 40 165 Q 32 215 60 240 Q 85 262 115 245 L 165 215
      Q 190 202 240 202 Q 290 202 315 215 L 365 245 Q 395 262 420 240
      Q 448 215 440 165 L 425 75 Q 420 45 390 45
      Q 330 40 240 40 Q 150 40 90 45 Z" />

    {#each [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS] as button (button)}
      {@const pos = POSITIONS[button]}
      {#if pos}
        <g class="hit" class:active={activeButton === button}
           on:click={() => activeButton = activeButton === button ? null : button}
           role="button" tabindex="0"
           on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activeButton = activeButton === button ? null : button; } }}
           aria-label="{buttonLabel[button]}: {keyDisplay(value[button])}">
          {#if button === 'l' || button === 'r' || button === 'zl' || button === 'zr'}
            <rect x={pos.x - 16} y={pos.y - 11} width="32" height="22" rx="5" />
          {:else if ['up', 'down', 'left', 'right'].includes(button)}
            <rect x={pos.x - 13} y={pos.y - 13} width="26" height="26" rx="4" />
          {:else}
            <circle cx={pos.x} cy={pos.y} r="14" />
          {/if}
          <text x={pos.x} y={pos.y - 4}>{buttonLabel[button]}</text>
          <text class="key-label" x={pos.x} y={pos.y + 8}>{keyDisplay(value[button])}</text>
        </g>
      {/if}
    {/each}
  </svg>

  {#if activeButton}
    <div class="popup">
      <div class="popup-header">
        {$_('options.switchControlsKey')} {buttonLabel[activeButton]}
      </div>
      <div class="keys">
        {#each SCRATCH_KEYS as key (key)}
          <button type="button"
            class:selected={value[activeButton] === key}
            on:click={() => setKey(activeButton, key)}>{key}</button>
        {/each}
      </div>
      <div class="unmap">
        <button type="button" on:click={() => setKey(activeButton, '')}>
          {$_('options.switchControlsUnmap')}
        </button>
      </div>
    </div>
  {/if}
</div>
