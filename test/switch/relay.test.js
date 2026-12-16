import {test} from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import JSZip from '@turbowarp/jszip';
import {
  SWITCH_ICON_FILE,
  SWITCH_METADATA_FILE,
  SWITCH_PROJECT_FILE,
  generateSwitchProjectFiles,
  getSwitchProjectMetadata
} from '../../src/packager/switch.js';
import {validateSwitchBundle} from '../../tools/switch/relay/validate-bundle.js';

const createBundle = async (extraFile = null) => {
  const project = new JSZip();
  project.file('project.json', JSON.stringify({targets: []}));
  const projectData = await project.generateAsync({type: 'nodebuffer'});
  const metadata = getSwitchProjectMetadata({
    app: {
      windowTitle: 'Relay Test',
      version: '1.0.0',
      icon: true
    }
  });
  const bundle = new JSZip();
  bundle.file(SWITCH_PROJECT_FILE, projectData, {compression: 'STORE'});
  bundle.file(SWITCH_ICON_FILE, await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 4,
      background: {r: 0, g: 0, b: 0, alpha: 0}
    }
  }).png().toBuffer());
  for (const [filePath, contents] of Object.entries(generateSwitchProjectFiles(metadata))) {
    bundle.file(filePath, contents);
  }
  if (extraFile) {
    bundle.file(extraFile, 'not allowed');
  }

  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'dante-switch-relay-test-'));
  const file = path.join(directory, 'project.switch.zip');
  await fsp.writeFile(file, await bundle.generateAsync({type: 'nodebuffer'}));
  return {directory, file};
};

test('Switch relay validator accepts generated bundles with a valid SB3 and icon', async () => {
  const {directory, file} = await createBundle();
  try {
    await validateSwitchBundle(file);
  } finally {
    await fsp.rm(directory, {recursive: true, force: true});
  }
});

test('Switch relay validator rejects unexpected bundle files', async () => {
  const {directory, file} = await createBundle('unexpected.txt');
  try {
    await assert.rejects(validateSwitchBundle(file), /unsupported file/);
  } finally {
    await fsp.rm(directory, {recursive: true, force: true});
  }
});
