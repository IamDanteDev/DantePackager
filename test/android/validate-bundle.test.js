import {test} from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import JSZip from '@turbowarp/jszip';
import {validateBundle} from '../../tools/android/relay/validate-bundle.js';

const writeZip = async (t, zip) => {
  const directory = await fsp.mkdtemp(path.join(os.tmpdir(), 'dante-apk-bundle-test-'));
  t.after(() => fsp.rm(directory, {recursive: true, force: true}));
  const file = path.join(directory, 'project.zip');
  await fsp.writeFile(file, await zip.generateAsync({type: 'nodebuffer'}));
  return file;
};

const validBundle = () => {
  const zip = new JSZip();
  zip.file('www/index.html', '<!doctype html>');
  zip.file('resources/icon.png', Buffer.from('icon'));
  zip.file('capacitor.config.json', '{}');
  zip.file('android-project.json', '{}');
  zip.file('package.json', '{}');
  return zip;
};

test('validates a Capacitor bundle with only expected files', async (t) => {
  await validateBundle(await writeZip(t, validBundle()));
});

test('rejects native build files from an uploaded bundle', async (t) => {
  const zip = validBundle();
  zip.file('android/app/build.gradle', 'throw new Error("untrusted build script")');
  await assert.rejects(validateBundle(await writeZip(t, zip)), /unsupported file/);
});

test('rejects zip-slip paths', async (t) => {
  const zip = validBundle();
  zip.file('www/../../outside.txt', 'not allowed');
  await assert.rejects(validateBundle(await writeZip(t, zip)), /unsafe path/);
});
