import {APP_NAME} from './brand.js';

export const SCRATCH_EVERYWHERE_REF = '1.3';
export const SWITCH_METADATA_FILE = 'switch-project.json';
export const SWITCH_PROJECT_FILE = 'project.sb3';
export const SWITCH_ICON_FILE = 'app-icon.png';

const slugify = (value) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48)
  .replace(/-+$/g, '') || 'scratch-project';

export const getSwitchProjectMetadata = (options) => {
  const appName = String(options.app.windowTitle || '').trim();
  const versionName = String(options.app.version || '').trim();
  const textEncoder = new TextEncoder();

  if (!appName || /[\u0000-\u001f\u007f]/.test(appName)) {
    throw new Error('Nintendo Switch app name must not be empty or contain control characters.');
  }
  if (textEncoder.encode(appName).byteLength > 0x1ff) {
    throw new Error('Nintendo Switch app name must be 511 UTF-8 bytes or fewer.');
  }
  if (!/^\d+\.\d+\.\d+$/.test(versionName) || textEncoder.encode(versionName).byteLength > 0xf) {
    throw new Error('Nintendo Switch app version must be X.Y.Z and no longer than 15 bytes.');
  }

  return {
    appName,
    versionName,
    outputName: slugify(appName),
    hasCustomIcon: Boolean(options.app.icon),
    scratchEverywhereRef: SCRATCH_EVERYWHERE_REF
  };
};

export const generateSwitchProjectFiles = (metadata) => ({
  [SWITCH_METADATA_FILE]: `${JSON.stringify(metadata, null, 2)}\n`,
  'README-SWITCH.md': `# Nintendo Switch homebrew build bundle

This bundle contains the Scratch project as \`project.sb3\`, app metadata, and an optional \`app-icon.png\`.

From a checkout of ${APP_NAME}, build the Nintendo Switch homebrew application with:

\`\`\`bash
npm run switch -- "/path/to/this-bundle.switch.zip"
\`\`\`

The build downloads ScratchEverywhere ${metadata.scratchEverywhereRef} from its official repository, embeds the project and compiles a \`.nro\`. ScratchEverywhere automatically disables its main menu and loading screen for a bundled project.

Requirements: Git and either Docker or the DevkitPro Switch toolchain with CMake. The resulting NRO uses the app name, version, and optional icon selected in the packager. ScratchEverywhere is licensed under LGPL-3.0; see its source and license at https://github.com/ScratchEverywhere/ScratchEverywhere/tree/${metadata.scratchEverywhereRef}.
`
});
