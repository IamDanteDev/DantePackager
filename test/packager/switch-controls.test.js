import {test} from 'node:test';
import assert from 'node:assert';
import {
  SWITCH_BUTTONS,
  SHOULDER_BUTTONS,
  SCRATCH_KEYS,
  DEFAULT_CONTROLS,
  RETRO_CONTROLS,
  getPresetControls,
  generateSwitchControlsFile,
  parseSwitchControlsFile
} from '../../src/packager/switch-controls.js';
import {SWITCH_CONTROLS_FILE} from '../../src/packager/switch.js';
import Packager from '../../src/packager/packager.js';
import {setAdapter} from '../../src/packager/adapter.js';

test('presets only use valid Scratch keys', () => {
  const valid = new Set(SCRATCH_KEYS);
  for (const controls of [DEFAULT_CONTROLS, RETRO_CONTROLS, getPresetControls('nope')]) {
    for (const button of [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS]) {
      assert.ok(controls[button], `${button} is unmapped`);
      assert.ok(valid.has(controls[button]), `${button} maps to invalid key "${controls[button]}"`);
    }
  }
});

test('getPresetControls returns independent copies', () => {
  const a = getPresetControls('default');
  a.a = 'z';
  assert.strictEqual(DEFAULT_CONTROLS.a, 'e');
  assert.strictEqual(getPresetControls('default').a, 'e');
});

test('generateSwitchControlsFile produces the ScratchEverywhere format', () => {
  const file = generateSwitchControlsFile(DEFAULT_CONTROLS);
  assert.ok(file.controls['up arrow']);
  assert.strictEqual(file.controls['up arrow'], 'dpadUp');
  // ZL/ZR names are swapped in ScratchEverywhere; the generator must encode that.
  assert.strictEqual(file.controls.u, 'RT');
  assert.strictEqual(file.controls.o, 'LT');
  // D-pad and left stick up can share a key; verify array form when duplicated.
  const shared = generateSwitchControlsFile({
    ...DEFAULT_CONTROLS,
    lUp: 'up arrow'
  });
  assert.deepStrictEqual(shared.controls['up arrow'], ['dpadUp', 'LeftStickUp']);
});

test('generateSwitchControlsFile skips unmapped buttons', () => {
  const controls = {...DEFAULT_CONTROLS};
  delete controls.y;
  const file = generateSwitchControlsFile(controls);
  // y was the only button on "f"; the key must disappear entirely.
  assert.ok(!('f' in file.controls));
  assert.ok(file.controls.e);
});

test('parseSwitchControlsFile inverts the generator', () => {
  const parsed = parseSwitchControlsFile(generateSwitchControlsFile(DEFAULT_CONTROLS));
  for (const button of [...SWITCH_BUTTONS, ...SHOULDER_BUTTONS]) {
    assert.strictEqual(parsed[button], DEFAULT_CONTROLS[button], `${button} round trip`);
  }
});

test('switch bundle includes the controls file when options carry a mapping', async () => {
  const packager = new Packager();
  packager.options = Packager.DEFAULT_OPTIONS();
  packager.options.target = 'switch';
  packager.options.app.windowTitle = 'Controls Test';
  packager.options.app.version = '1.0.0';
  packager.options.switchControls = {...DEFAULT_CONTROLS};
  packager.project = {
    type: 'sb3',
    // Minimal zip with project.json so build validation would pass elsewhere.
    arrayBuffer: new Uint8Array([80, 75, 3, 4]).buffer
  };
  packager.script = '';
  packager.loadResources = async () => {};
  packager.ensureNotAborted = () => {};
  packager.generateCursor = async () => 'auto';
  packager.generateFavicon = async () => '';
  packager.generateExtensionURLs = async () => [];
  packager.getAddonOptions = () => ({});
  packager.generateGetProjectData = async () => '<script>const getProjectData = async () => ({});</script>';
  packager.makeWebSocketProvider = () => '';
  setAdapter({getAppIcon: async () => new Uint8Array([137, 80, 78, 71])});

  try {
    const {default: JSZip} = await import('@turbowarp/jszip');
    const {data} = await packager.packageSwitch();
    const zip = await JSZip.loadAsync(data);
    assert.ok(zip.file(SWITCH_CONTROLS_FILE), `${SWITCH_CONTROLS_FILE} missing from bundle`);
    const parsed = JSON.parse(await zip.file(SWITCH_CONTROLS_FILE).async('string'));
    assert.strictEqual(parsed.controls['up arrow'], 'dpadUp');
    assert.strictEqual(parsed.controls.u, 'RT');
  } finally {
    setAdapter(null);
  }
});
