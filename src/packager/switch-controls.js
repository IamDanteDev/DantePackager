// Controller mapping for Nintendo Switch homebrew builds.
//
// ScratchEverywhere reads a controls file (romfs:/project.sb3.json) that maps
// Scratch key names to physical controller buttons. Scratch only understands a
// fixed key set: arrows, space, enter, a-z, 0-9.
//
// ScratchEverywhere quirk: the physical left trigger (ZL) is reported as "RT"
// and the right trigger (ZR) as "LT" (the names are swapped in its source).
// SE_BUTTON_NAMES encodes that so presets can be written with plain ZL/ZR.

// Physical buttons exposed by ScratchEverywhere, in controller layout order.
export const SWITCH_BUTTONS = [
  'zl', 'zr',
  'lUp', 'lRight', 'lDown', 'lLeft', 'lClick',
  'rUp', 'rRight', 'rDown', 'rLeft', 'rClick',
  'minus', 'plus',
  'left', 'up', 'right', 'down',
  'y', 'x', 'b', 'a'
];

// Scratch key names valid for the "key pressed" block.
export const SCRATCH_KEYS = [
  ...'abcdefghijklmnopqrstuvwxyz'.split(''),
  ...'0123456789'.split(''),
  'up arrow', 'down arrow', 'left arrow', 'right arrow',
  'space', 'enter'
];

// ScratchEverywhere button names. ZL/ZR are intentionally swapped to match the
// runtime's reporting (see note above).
const SE_BUTTON_NAMES = {
  zl: 'RT',
  zr: 'LT',
  lUp: 'LeftStickUp',
  lRight: 'LeftStickRight',
  lDown: 'LeftStickDown',
  lLeft: 'LeftStickLeft',
  lClick: 'LeftStickPressed',
  rUp: 'RightStickUp',
  rRight: 'RightStickRight',
  rDown: 'RightStickDown',
  rLeft: 'RightStickLeft',
  rClick: 'RightStickPressed',
  minus: 'back',
  plus: 'start',
  left: 'dpadLeft',
  up: 'dpadUp',
  right: 'dpadRight',
  down: 'dpadDown',
  y: 'Y',
  x: 'X',
  b: 'B',
  a: 'A'
};

// Shoulder buttons. ScratchEverywhere names them "shoulderL"/"shoulderR".
export const SHOULDER_BUTTONS = ['l', 'r'];
const SHOULDER_SE_NAMES = {l: 'shoulderL', r: 'shoulderR'};

export const DEFAULT_CONTROLS = {
  zl: 'u',
  zr: 'o',
  lUp: 'w',
  lRight: 'd',
  lDown: 's',
  lLeft: 'a',
  lClick: 'q',
  rUp: 'i',
  rRight: 'l',
  rDown: 'k',
  rLeft: 'j',
  rClick: 'e',
  minus: '0',
  plus: 'enter',
  left: 'left arrow',
  up: 'up arrow',
  right: 'right arrow',
  down: 'down arrow',
  y: 'f',
  x: 'r',
  b: 'space',
  a: 'e',
  l: 'q',
  r: 'e'
};

export const RETRO_CONTROLS = {
  zl: '1',
  zr: '2',
  lUp: 'w',
  lRight: 'd',
  lDown: 's',
  lLeft: 'a',
  lClick: 'q',
  rUp: 'i',
  rRight: 'l',
  rDown: 'k',
  rLeft: 'j',
  rClick: 'g',
  minus: '0',
  plus: 'enter',
  left: 'left arrow',
  up: 'up arrow',
  right: 'right arrow',
  down: 'down arrow',
  y: 'v',
  x: 'c',
  b: 'z',
  a: 'x',
  l: 'q',
  r: 'e'
};

export const CONTROLS_PRESETS = [
  {id: 'default', label: 'WASD (default)'},
  {id: 'retro', label: 'Retro / 2D'}
];

export const getPresetControls = (presetId) => {
  if (presetId === 'retro') return {...RETRO_CONTROLS};
  return {...DEFAULT_CONTROLS};
};

/**
 * Convert a button->key mapping into the ScratchEverywhere controls file.
 * The file maps Scratch key -> physical button(s); one key may bind several
 * buttons (e.g. d-pad up and left-stick up both to "up arrow").
 * @param {Record<string, string>} controls button id -> scratch key ('' unmaps)
 */
export const generateSwitchControlsFile = (controls) => {
  const byKey = {};
  for (const button of [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS]) {
    const key = controls[button];
    if (!key) continue;
    if (!byKey[key]) byKey[key] = [];
    byKey[key].push(SE_BUTTON_NAMES[button] || SHOULDER_SE_NAMES[button] || button);
  }
  const result = {controls: {}};
  for (const key of Object.keys(byKey).sort()) {
    const buttons = byKey[key].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    result.controls[key] = buttons.length === 1 ? buttons[0] : buttons;
  }
  return result;
};

/**
 * Invert a ScratchEverywhere controls file back into button->key form,
 * for the custom editor. Unknown buttons are ignored.
 * @param {{controls: Record<string, string|string[]>}} file
 * @returns {Record<string, string>}
 */
export const parseSwitchControlsFile = (file) => {
  const controls = {};
  if (!file || !file.controls) return controls;
  for (const [key, value] of Object.entries(file.controls)) {
    const buttons = Array.isArray(value) ? value : [value];
    for (const button of buttons) {
      for (const [id, seName] of Object.entries(SE_BUTTON_NAMES)) {
        if (seName === button) {
          controls[id] = key;
        }
      }
      if (button === 'shoulderL') controls.l = key;
      if (button === 'shoulderR') controls.r = key;
    }
  }
  return controls;
};
