import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {
  SCRATCH_EVERYWHERE_REF,
  SWITCH_ICON_FILE,
  SWITCH_METADATA_FILE,
  SWITCH_PROJECT_FILE,
  SWITCH_CONTROLS_FILE,
  getSwitchProjectMetadata
} from '../../../src/packager/switch.js';

const MAX_FILES = 10000;
const MAX_UNCOMPRESSED_BYTES = 300 * 1024 * 1024;
const MAX_ICON_BYTES = 10 * 1024 * 1024;
const MAX_ICON_PIXELS = 16_777_216;
const ALLOWED_ROOT_FILES = new Set([
  SWITCH_ICON_FILE,
  SWITCH_METADATA_FILE,
  SWITCH_PROJECT_FILE,
  SWITCH_CONTROLS_FILE,
  'README-SWITCH.md'
]);

const assertSafeZipPath = (filePath, entry) => {
  const originalPath = entry.unsafeOriginalName || filePath;
  const parts = originalPath.split('/');
  if (
    originalPath.startsWith('/') ||
    originalPath.includes('\\') ||
    parts.some((part) => part === '.' || part === '..') ||
    filePath !== originalPath
  ) {
    throw new Error(`The ZIP contains an unsafe path: ${originalPath}`);
  }
};

const getUncompressedSize = (filePath, entry) => {
  const size = entry._data?.uncompressedSize;
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error(`Could not verify the size of ${filePath}.`);
  }
  return size;
};

const validateArchive = (zip, allowedRootFiles = null) => {
  const files = Object.entries(zip.files);
  if (files.length > MAX_FILES) {
    throw new Error('The ZIP contains too many files.');
  }

  let totalUncompressedBytes = 0;
  for (const [filePath, entry] of files) {
    assertSafeZipPath(filePath, entry);
    if (entry.dir) {
      throw new Error(`The ZIP contains an unexpected directory: ${filePath}`);
    }
    if (allowedRootFiles && !allowedRootFiles.has(filePath)) {
      throw new Error(`The bundle contains an unsupported file: ${filePath}`);
    }
    totalUncompressedBytes += getUncompressedSize(filePath, entry);
    if (totalUncompressedBytes > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('The unpacked project exceeds the 300 MiB limit.');
    }
  }
};

export const validateSwitchBundle = async (inputFile) => {
  const {default: JSZip} = await import('@turbowarp/jszip');
  const archive = await JSZip.loadAsync(await fsp.readFile(inputFile));
  validateArchive(archive, ALLOWED_ROOT_FILES);

  const metadataEntry = archive.file(SWITCH_METADATA_FILE);
  const projectEntry = archive.file(SWITCH_PROJECT_FILE);
  if (!metadataEntry || !projectEntry) {
    throw new Error(`The bundle must include ${SWITCH_METADATA_FILE} and ${SWITCH_PROJECT_FILE}.`);
  }
  const iconEntry = archive.file(SWITCH_ICON_FILE);

  let suppliedMetadata;
  try {
    suppliedMetadata = JSON.parse(await metadataEntry.async('string'));
  } catch (error) {
    throw new Error(`Invalid ${SWITCH_METADATA_FILE}: ${error.message}`);
  }
  if (!suppliedMetadata || typeof suppliedMetadata !== 'object' || Array.isArray(suppliedMetadata) ||
      typeof suppliedMetadata.appName !== 'string' ||
      typeof suppliedMetadata.versionName !== 'string' ||
      typeof suppliedMetadata.hasCustomIcon !== 'boolean' ||
      suppliedMetadata.scratchEverywhereRef !== SCRATCH_EVERYWHERE_REF ||
      (Object.prototype.hasOwnProperty.call(suppliedMetadata, 'author') && typeof suppliedMetadata.author !== 'string') ||
      (Object.prototype.hasOwnProperty.call(suppliedMetadata, 'description') && typeof suppliedMetadata.description !== 'string')) {
    throw new Error(`Invalid ${SWITCH_METADATA_FILE}: expected metadata for ScratchEverywhere ${SCRATCH_EVERYWHERE_REF}.`);
  }
  const metadata = getSwitchProjectMetadata({
    app: {
      windowTitle: suppliedMetadata.appName,
      author: typeof suppliedMetadata.author === 'string' ? suppliedMetadata.author : undefined,
      description: typeof suppliedMetadata.description === 'string' ? suppliedMetadata.description : '',
      version: suppliedMetadata.versionName,
      icon: suppliedMetadata.hasCustomIcon ? true : null
    }
  });
  if (metadata.outputName !== suppliedMetadata.outputName ||
      Boolean(iconEntry) !== metadata.hasCustomIcon ||
      metadata.appName !== suppliedMetadata.appName ||
      metadata.versionName !== suppliedMetadata.versionName ||
      (Object.prototype.hasOwnProperty.call(suppliedMetadata, 'author') && metadata.author !== suppliedMetadata.author) ||
      (Object.prototype.hasOwnProperty.call(suppliedMetadata, 'description') && metadata.description !== suppliedMetadata.description)) {
    throw new Error(`Invalid ${SWITCH_METADATA_FILE}: metadata fields do not match the supplied bundle.`);
  }

  const projectData = await projectEntry.async('nodebuffer');
  const projectArchive = await JSZip.loadAsync(projectData);
  validateArchive(projectArchive);
  if (!projectArchive.file('project.json')) {
    throw new Error('The SB3 project does not contain project.json.');
  }

  if (iconEntry) {
    const iconData = await iconEntry.async('nodebuffer');
    if (iconData.byteLength > MAX_ICON_BYTES) {
      throw new Error('The custom icon exceeds the 10 MiB size limit.');
    }
    const iconMetadata = await sharp(iconData, {limitInputPixels: MAX_ICON_PIXELS}).metadata();
    if (iconMetadata.format !== 'png' || !iconMetadata.width || !iconMetadata.height ||
        iconMetadata.width * iconMetadata.height > MAX_ICON_PIXELS) {
      throw new Error('The custom icon must be a PNG no larger than 16 megapixels.');
    }
  }
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputFile = process.argv[2];
  if (!inputFile) {
    console.error('Usage: node tools/switch/relay/validate-bundle.js <project.switch.zip>');
    process.exitCode = 1;
  } else {
    validateSwitchBundle(inputFile).catch((error) => {
      console.error(`[switch-relay] invalid project bundle: ${error.message}`);
      process.exitCode = 1;
    });
  }
}
