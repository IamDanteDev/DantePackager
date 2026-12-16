import {test} from 'node:test';
import assert from 'node:assert';
import {
  SCRATCH_EVERYWHERE_REF,
  SWITCH_ICON_FILE,
  SWITCH_METADATA_FILE,
  generateSwitchProjectFiles,
  getSwitchProjectMetadata
} from '../../src/packager/switch.js';
import {setAdapter} from '../../src/packager/adapter.js';
import Packager, {getJSZip} from '../../src/packager/packager.js';

const makeOptions = (appName = 'My Switch Game', version = '1.2.3', icon = null, author = 'Dante', description = 'A fun game') => ({
  app: {
    windowTitle: appName,
    version,
    icon,
    author,
    description
  }
});

test('getSwitchProjectMetadata creates NACP-safe metadata and an output slug', () => {
  assert.deepStrictEqual(getSwitchProjectMetadata(makeOptions('Café 64!', '1.2.3', {}, 'Dante', 'Mi juego')), {
    appName: 'Café 64!',
    author: 'Dante',
    description: 'Mi juego',
    versionName: '1.2.3',
    outputName: 'cafe-64',
    hasCustomIcon: true,
    scratchEverywhereRef: SCRATCH_EVERYWHERE_REF
  });
});

test('getSwitchProjectMetadata rejects invalid names and versions', () => {
  assert.throws(() => getSwitchProjectMetadata(makeOptions('  ')), /must not be empty/);
  assert.throws(() => getSwitchProjectMetadata(makeOptions('bad\nname')), /control characters/);
  assert.throws(() => getSwitchProjectMetadata(makeOptions('é'.repeat(256))), /511 UTF-8 bytes/);
  assert.throws(() => getSwitchProjectMetadata(makeOptions('Game', '1.2')), /must be X\.Y\.Z/);
  assert.throws(() => getSwitchProjectMetadata(makeOptions('Game', '12345678901.12.3')), /15 bytes/);
  assert.strictEqual(getSwitchProjectMetadata(makeOptions('Game', '1.2.3', null, '')).author, 'Dante Packager');
});

test('generateSwitchProjectFiles writes the expected metadata and local build instructions', () => {
  const metadata = getSwitchProjectMetadata(makeOptions());
  const files = generateSwitchProjectFiles(metadata);

  assert.deepStrictEqual(JSON.parse(files[SWITCH_METADATA_FILE]), metadata);
  assert.match(files['README-SWITCH.md'], /npm run switch/);
  assert.match(files['README-SWITCH.md'], /Docker or the DevkitPro Switch toolchain/);
  assert.match(files['README-SWITCH.md'], /author/);
});

test('Packager emits a Switch bundle directly without building a web player', async () => {
  const packager = new Packager();
  packager.options.target = 'switch';
  packager.options.app.windowTitle = 'My Switch Game';
  packager.options.app.version = '1.2.3';
  packager.options.app.icon = {custom: true};
  packager.options.app.author = 'Dante';
  packager.options.app.description = 'Desc';
  packager.project = {
    type: 'sb3',
    arrayBuffer: new Uint8Array([1, 2, 3]).buffer
  };
  setAdapter({
    getAppIcon: async () => new Uint8Array([4, 5, 6])
  });

  try {
    const result = await packager.package();
    const JSZip = await getJSZip();
    const archive = await JSZip.loadAsync(result.data);

    assert.strictEqual(result.filename, 'my-switch-game.switch.zip');
    assert.strictEqual(result.type, 'application/zip');
    assert.deepStrictEqual(
      Object.keys(archive.files).sort(),
      ['README-SWITCH.md', 'project.sb3', SWITCH_ICON_FILE, SWITCH_METADATA_FILE].sort()
    );
    assert.deepStrictEqual(
      Array.from(await archive.file('project.sb3').async('uint8array')),
      [1, 2, 3]
    );
    assert.deepStrictEqual(
      Array.from(await archive.file(SWITCH_ICON_FILE).async('uint8array')),
      [4, 5, 6]
    );
    assert.strictEqual(
      JSON.parse(await archive.file(SWITCH_METADATA_FILE).async('string')).versionName,
      '1.2.3'
    );
  } finally {
    setAdapter(null);
  }
});
