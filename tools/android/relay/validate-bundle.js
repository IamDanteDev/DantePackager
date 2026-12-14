import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const MAX_FILES = 10000;
const MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024;
const ALLOWED_ROOT_FILES = new Set([
  'android-project.json',
  'capacitor.config.json',
  'package.json',
  'README-ANDROID.md',
  'resources/icon.png'
]);
const ALLOWED_DIRECTORIES = new Set(['resources/']);

export const validateBundle = async (inputFile) => {
  const {default: JSZip} = await import('@turbowarp/jszip');
  const zip = await JSZip.loadAsync(await fsp.readFile(inputFile));
  const files = Object.entries(zip.files);
  if (files.length > MAX_FILES) {
    throw new Error('The project ZIP contains too many files.');
  }

  let totalUncompressedBytes = 0;
  for (const [filePath, entry] of files) {
    const originalPath = entry.unsafeOriginalName || filePath;
    const parts = originalPath.split('/');
    if (
      originalPath.startsWith('/') ||
      originalPath.includes('\\') ||
      parts.some((part) => part === '.' || part === '..') ||
      filePath !== originalPath
    ) {
      throw new Error(`The project ZIP contains an unsafe path: ${originalPath}`);
    }

    const isWebAsset = originalPath.startsWith('www/') || originalPath === 'www/';
    if (
      !isWebAsset &&
      !ALLOWED_ROOT_FILES.has(originalPath) &&
      !(entry.dir && ALLOWED_DIRECTORIES.has(originalPath))
    ) {
      throw new Error(`The project ZIP contains an unsupported file: ${originalPath}`);
    }

    if (!entry.dir) {
      const size = entry._data?.uncompressedSize;
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new Error(`Could not verify the size of ${originalPath}.`);
      }
      totalUncompressedBytes += size;
      if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
        throw new Error('The unpacked project exceeds the 300 MiB limit.');
      }
    }
  }

  if (!zip.file('www/index.html') || !zip.file('capacitor.config.json') || !zip.file('android-project.json')) {
    throw new Error('The ZIP is missing required Capacitor project files.');
  }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputFile = process.argv[2];
  if (!inputFile) {
    console.error('Usage: node tools/android/relay/validate-bundle.js <project.capacitor.zip>');
    process.exitCode = 1;
  } else {
    validateBundle(inputFile).catch((error) => {
      console.error(`[android-relay] invalid project bundle: ${error.message}`);
      process.exitCode = 1;
    });
  }
}
