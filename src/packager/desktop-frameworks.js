import {APP_NAME} from './brand.js';

const FRAMEWORKS = {
  tauri: {
    name: 'Tauri',
    description: 'Rust + system webview desktop app'
  },
  neutralino: {
    name: 'Neutralinojs',
    description: 'Lightweight native webview desktop app'
  },
  react: {
    name: 'React',
    description: 'Web app scaffolded with React wrapper'
  }
};

const PLATFORMS = {
  'win64': {label: 'Windows x64', os: 'windows'},
  'linux64': {label: 'Linux x64', os: 'linux'}
};

export const parseDesktopFrameworkTarget = (target) => {
  const match = /^(tauri|neutralino|react)-(win64|linux64)$/.exec(String(target || ''));
  if (!match) return null;
  return {
    framework: match[1],
    platform: match[2],
    ...FRAMEWORKS[match[1]],
    ...PLATFORMS[match[2]]
  };
};

const slugify = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48)
  .replace(/-+$/g, '') || 'scratch-project';

export const getDesktopFrameworkMetadata = (options, target) => {
  const info = parseDesktopFrameworkTarget(target);
  if (!info) {
    throw new Error(`Unsupported desktop framework target: ${target}`);
  }
  const appName = String(options.app.windowTitle || '').trim() || 'Scratch Project';
  const version = String(options.app.version || '1.0.0').trim() || '1.0.0';
  return {
    framework: info.framework,
    frameworkName: info.name,
    platform: info.platform,
    platformLabel: info.label,
    os: info.os,
    appName,
    version,
    outputName: slugify(appName),
    experimental: true
  };
};

const commonReadme = (m) => `# ${m.appName} - ${m.frameworkName} (${m.platformLabel}) [Experimental]

This archive was generated bu ${APP_NAME}.
It contains the packaged web build in \`www/\` plus starter metadata for a ${m.frameworkName} desktop project.

Status: **experimental**. This target generates a project bundle; it does not produce a native executable by itself.

## Included
- \`www/\`: packaged project (index.html + runtime/assets)
- \`desktop-project.json\`: selected app metadata

## Next steps
`;

export const generateDesktopFrameworkFiles = (metadata) => {
  const base = {
    'desktop-project.json': `${JSON.stringify(metadata, null, 2)}\n`
  };

  if (metadata.framework === 'tauri') {
    base['README-TAURI.md'] = commonReadme(metadata) + `1. Install Rust and Tauri prerequisites for ${metadata.platformLabel}.
2. Create a Tauri app shell (\`npm create tauri-app@latest\`) or use an existing Tauri project.
3. Copy \`www/\` into the Tauri frontend dist folder (or point Tauri to it).
4. Set product name/version to "${metadata.appName}" / "${metadata.version}".
5. Build with Tauri for ${metadata.os}.

Notes: Tauri uses the system webview. Test the generated web build in \`www/index.html\` first.
`;
    base['tauri.bundle.json'] = `${JSON.stringify({
      productName: metadata.appName,
      version: metadata.version,
      identifier: `com.dantepackager.${metadata.outputName.replace(/-/g, '') || 'app'}`,
      build: {frontendDist: '../www'}
    }, null, 2)}\n`;
  } else if (metadata.framework === 'neutralino') {
    base['README-NEUTRALINO.md'] = commonReadme(metadata) + `1. Install Neutralinojs CLI (\`npm i -g @neutralinojs/neu\`).
2. Create a Neutralino project: \`neu create myapp\`.
3. Replace the app resources with the contents of \`www/\`.
4. Set app name/version in \`neutralino.config.json\`.
5. Build: \`neu build\` (Windows/Linux targets).

Notes: Neutralino is lightweight and uses the system webview. Verify file loading works from packaged resources.
`;
    base['neutralino.config.fragment.json'] = `${JSON.stringify({
      applicationId: `com.dantepackager.${metadata.outputName.replace(/-/g, '') || 'app'}`,
      version: metadata.version,
      modes: {window: {title: metadata.appName}},
      cli: {distributionPath: 'dist'}
    }, null, 2)}\n`;
  } else if (metadata.framework === 'react') {
    base['README-REACT.md'] = commonReadme(metadata) + `1. Create a React app (Vite recommended): \`npm create vite@latest myapp -- --template react\`.
2. Copy \`www/\` into \`public/packaged/\` (or serve it as static files).
3. Load \`/packaged/index.html\` from your React app (iframe or static route).
4. Build with \`npm run build\` for ${metadata.platformLabel} hosting/packaging.

Notes: This is a static web export wrapped for a React workflow; it does not rewrite the project into React components.
`;
    base['react.embed.example.jsx'] = `export default function PackagedProject() {
  return (
    <iframe
      title=${JSON.stringify(metadata.appName)}
      src="/packaged/index.html"
      style={{ width: '100%', height: '100vh', border: 0 }}
      allow="autoplay; fullscreen; gamepad"
    />
  );
}
`;
  }

  return base;
};
