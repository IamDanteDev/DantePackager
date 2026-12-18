import {APP_NAME} from './brand.js';

export const SCRATCH_EVERYWHERE_REF = '1.3';
export const SWITCH_METADATA_FILE = 'switch-project.json';
export const SWITCH_PROJECT_FILE = 'project.sb3';
export const SWITCH_ICON_FILE = 'app-icon.png';
export const SWITCH_CONTROLS_FILE = 'project.sb3.json';

const slugify = (value) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48)
  .replace(/-+$/g, '') || 'scratch-project';

const assertSafeText = (value, label, maxBytes) => {
  const text = String(value || '').trim();
  const textEncoder = new TextEncoder();
  if (!text || /[\u0000-\u001f\u007f]/.test(text)) {
    throw new Error(`${label} must not be empty or contain control characters.`);
  }
  if (textEncoder.encode(text).byteLength > maxBytes) {
    throw new Error(`${label} must be ${maxBytes} UTF-8 bytes or fewer.`);
  }
  return text;
};

export const getSwitchProjectMetadata = (options) => {
  const appName = assertSafeText(options.app.windowTitle, 'Nintendo Switch app name', 0x1ff);
  const author = assertSafeText(options.app.author || APP_NAME, 'Nintendo Switch author', 0xff);
  const description = String(options.app.description || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 512);
  const versionName = String(options.app.version || '').trim();
  const textEncoder = new TextEncoder();

  if (!/^\d+\.\d+\.\d+$/.test(versionName) || textEncoder.encode(versionName).byteLength > 0xf) {
    throw new Error('Nintendo Switch app version must be X.Y.Z and no longer than 15 bytes.');
  }

  return {
    appName,
    author,
    description,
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

Requirements: Git and either Docker or the DevkitPro Switch toolchain with CMake. The resulting NRO uses the app name, author, version, and optional icon selected in the packager. Description is stored in bundle metadata. ScratchEverywhere is licensed under LGPL-3.0; see its source and license at https://github.com/ScratchEverywhere/ScratchEverywhere/tree/${metadata.scratchEverywhereRef}.
`
});
