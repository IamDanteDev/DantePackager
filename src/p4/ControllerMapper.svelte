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
  // Joy-Con left (blue): stick top, d-pad bottom-left, minus top-right, L3 (square) bottom
  // Joy-Con right (red): ABXY top, stick bottom, plus top-left, R3 (circle) bottom-left
  const POSITIONS = {
    // Left Joy-Con (blue) - stick is ABOVE d-pad
    lClick: {x: 95, y: 145},  // Stick (top)
    lUp: {x: 95, y: 240}, lRight: {x: 125, y: 265}, lDown: {x: 95, y: 290}, lLeft: {x: 65, y: 265},  // D-pad (bottom)
    minus: {x: 130, y: 85},   // Minus button (top-right of stick)
    l: {x: 45, y: 45},        // L shoulder (top edge)
    zl: {x: 45, y: 20},       // ZL (above L)
    // Right Joy-Con (red) - ABXY in diamond: Y top-left, X top-right, B bottom-left, A bottom-right
    y: {x: 950, y: 115}, x: {x: 1020, y: 115}, b: {x: 950, y: 175}, a: {x: 1020, y: 175},
    rClick: {x: 985, y: 275},  // Stick (bottom)
    rUp: {x: 985, y: 245}, rRight: {x: 1015, y: 275}, rDown: {x: 985, y: 305}, rLeft: {x: 955, y: 275},
    plus: {x: 960, y: 85},    // Plus button (top-left of ABXY)
    r3: {x: 985, y: 360},     // R3 (circle, bottom-left)
    r: {x: 1035, y: 45},      // R shoulder (top edge)
    zr: {x: 1035, y: 20}      // ZR (above R)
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
              <circle cx={pos.x} cy={pos.y} r="28" />
            {:else if ['lUp', 'lRight', 'lDown', 'lLeft', 'rUp', 'rRight', 'rDown', 'rLeft'].includes(button)}
              <circle cx={pos.x} cy={pos.y} r="20" />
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
