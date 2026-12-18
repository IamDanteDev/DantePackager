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
  import switchConsoleImage from './icons/switch-console.png';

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

  // Button positions mapped onto the 1100x502 Switch console image.
  // Positions detected from the actual switch-console.png artwork.
  // Left Joy-Con (blue): stick top, d-pad below, minus top-right, capture square bottom
  // Right Joy-Con (red): ABXY diamond top, stick below, plus top-left, R3 circle bottom
  const POSITIONS = {
    // Left Joy-Con (blue)
    lClick: {x: 85, y: 147},     // Left stick (top, big circle)
    lUp: {x: 84, y: 238},        // D-pad up
    lLeft: {x: 49, y: 273},      // D-pad left
    lRight: {x: 118, y: 273},    // D-pad right
    lDown: {x: 84, y: 308},      // D-pad down
    minus: {x: 127, y: 78},      // Minus button (top-right, dash)
    l: {x: 60, y: 40},           // L shoulder (top edge of left joycon)
    zl: {x: 60, y: 15},          // ZL (above L)
    // Right Joy-Con (red) - ABXY diamond: Y top, X left, B right, A bottom
    y: {x: 1004, y: 113},        // Y (top)
    x: {x: 969, y: 148},         // X (left)
    b: {x: 1039, y: 148},        // B (right)
    a: {x: 1004, y: 182},        // A (bottom)
    rClick: {x: 1003, y: 274},   // Right stick (big circle, center)
    rUp: {x: 1003, y: 232},      // Right stick up (virtual direction, above stick)
    rRight: {x: 1045, y: 274},   // Right stick right
    rDown: {x: 1003, y: 316},    // Right stick down
    rLeft: {x: 961, y: 274},     // Right stick left
    plus: {x: 959, y: 77},       // Plus button (top-left, cross)
    r: {x: 1020, y: 40},         // R shoulder (top edge of right joycon)
    zr: {x: 1020, y: 15}         // ZR (above R)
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
  .console-wrapper {
    position: relative;
    width: 100%;
    max-width: 1100px;
    margin: 0 auto;
  }
  .console-image {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 8px;
  }
  svg {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .hit {
    cursor: pointer;
    pointer-events: auto;
  }
  .hit circle, .hit rect {
    fill: rgba(15, 189, 140, 0.3);
    stroke: #0FBD8C;
    stroke-width: 2;
    transition: fill 0.15s;
  }
  .hit:hover circle, .hit:hover rect {
    fill: rgba(15, 189, 140, 0.6);
    stroke-width: 3;
  }
  .hit.active circle, .hit.active rect {
    fill: rgba(255, 171, 25, 0.7);
    stroke: #FFAB19;
    stroke-width: 3;
  }
  .hit text {
    fill: white;
    font-size: 18px;
    font-weight: bold;
    font-family: inherit;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
    text-shadow: 0 1px 3px rgba(0,0,0,0.8);
  }
  .hit .key-label {
    font-size: 14px;
    font-weight: normal;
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

  <div class="console-wrapper">
    <img class="console-image" src={switchConsoleImage} alt="Nintendo Switch console with Joy-Con controllers" />
    <svg viewBox="0 0 1100 502" role="group" aria-label={$_('options.switchControlsHelp')}>
      {#each [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS] as button (button)}
        {@const pos = POSITIONS[button]}
        {#if pos}
          <g class="hit" class:active={activeButton === button}
             on:click={() => activeButton = activeButton === button ? null : button}
             role="button" tabindex="0"
             on:keydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activeButton = activeButton === button ? null : button; } }}
             aria-label="{buttonLabel[button]}: {keyDisplay(value[button])}">
            {#if button === 'l' || button === 'r' || button === 'zl' || button === 'zr'}
              <rect x={pos.x - 24} y={pos.y - 16} width="48" height="32" rx="8" />
            {:else if button === 'minus' || button === 'plus'}
              <circle cx={pos.x} cy={pos.y} r="18" />
            {:else if button === 'lClick'}
              <circle cx={pos.x} cy={pos.y} r="28" />
            {:else if button === 'rClick'}
              <circle cx={pos.x} cy={pos.y} r="20" />
            {:else if ['lUp', 'lRight', 'lDown', 'lLeft', 'rUp', 'rRight', 'rDown', 'rLeft'].includes(button)}
              <circle cx={pos.x} cy={pos.y} r="16" />
            {:else if ['y', 'x', 'b', 'a'].includes(button)}
              <circle cx={pos.x} cy={pos.y} r="22" />
            {:else}
              <circle cx={pos.x} cy={pos.y} r="20" />
            {/if}
            <text x={pos.x} y={pos.y - 6}>{buttonLabel[button]}</text>
            <text class="key-label" x={pos.x} y={pos.y + 10}>{keyDisplay(value[button])}</text>
          </g>
        {/if}
      {/each}
    </svg>
  </div>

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
