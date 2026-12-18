#!/usr/bin/env node

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {
  SCRATCH_EVERYWHERE_REF,
  SWITCH_ICON_FILE,
  SWITCH_METADATA_FILE,
  SWITCH_PROJECT_FILE,
  SWITCH_CONTROLS_FILE,
  getSwitchProjectMetadata
} from '../../src/packager/switch.js';

const TOOL = 'dante-packager-switch';
const REPOSITORY_URL = 'https://github.com/ScratchEverywhere/ScratchEverywhere.git';
// Fully qualified so Podman's short-name resolution does not require a TTY.
const CONTAINER_IMAGE = 'docker.io/devkitpro/devkita64:latest';

const findContainerRuntime = () => {
  // Podman 6.x does not expose .ServerVersion in `info`, so probe with a
  // format field both runtimes support and treat any non-error exit as OK.
  for (const runtime of ['docker', 'podman']) {
    const result = spawnSync(runtime, ['version', '--format', '{{.Version}}'], {
      stdio: 'ignore',
      timeout: 10000
    });
    if (!result.error && result.status === 0) {
      return runtime;
    }
  }
  return null;
};
const HELP = `Usage: npm run switch -- <bundle.switch.zip> [options]

Build a Nintendo Switch homebrew NRO from a Dante Packager Switch bundle.

Options:
  --out <file.nro>       Output NRO path (default: ./<app-name>.nro)
  --work-dir <directory> Build/cache directory (default: ${path.join(os.tmpdir(), 'dante-packager-switch')})
  --docker               Build with Docker
  --devkitpro            Build with the local DevkitPro Switch toolchain
  --help                 Show this help

If neither build method is specified, DevkitPro is preferred when configured;
otherwise Docker is used if available.

Examples:
  npm run switch -- "My Game.switch.zip"
  npm run switch -- "My Game.switch.zip" --docker --out dist/game.nro
`;

const log = (...message) => console.log(`[${TOOL}]`, ...message);
const fail = (message) => {
  throw new Error(message);
};

const parseArgs = (argv) => {
  const args = {positional: []};
  const withValue = new Set(['out', 'work-dir']);
  const booleans = new Set(['docker', 'devkitpro', 'help']);

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (!raw.startsWith('--')) {
      args.positional.push(raw);
      continue;
    }

    const equalsIndex = raw.indexOf('=');
    const name = equalsIndex === -1 ? raw.slice(2) : raw.slice(2, equalsIndex);
    if (booleans.has(name)) {
      args[name] = true;
      continue;
    }
    if (!withValue.has(name)) {
      fail(`unknown option --${name}. Run with --help to see valid options.`);
    }

    const value = equalsIndex === -1 ? argv[++i] : raw.slice(equalsIndex + 1);
    if (value === undefined || value === '') {
      fail(`option --${name} needs a value`);
    }
    args[name] = value;
  }

  if (args.docker && args.devkitpro) {
    fail('--docker and --devkitpro cannot be used together');
  }
  return args;
};

const run = (command, commandArgs, options = {}) => new Promise((resolve, reject) => {
  const child = spawn(command, commandArgs, {
    stdio: 'inherit',
    ...options
  });
  child.on('error', reject);
  child.on('exit', (code, signal) => {
    if (code === 0) {
      resolve();
    } else {
      reject(new Error(`${path.basename(command)} exited with ${signal || `code ${code}`}`));
    }
  });
});

const commandWorks = (command, commandArgs) => {
  const result = spawnSync(command, commandArgs, {
    stdio: 'ignore',
    timeout: 10000
  });
  return !result.error && result.status === 0;
};

const getBuildMethod = (args) => {
  const devkitpro = process.env.DEVKITPRO;
  const devkitproToolchain = devkitpro && path.join(devkitpro, 'cmake', 'Switch.cmake');
  if (args.devkitpro) {
    const hasDevkitpro = Boolean(devkitproToolchain && fs.existsSync(devkitproToolchain) &&
      commandWorks('cmake', ['--version']));
    if (!hasDevkitpro) {
      fail('DevkitPro was requested, but DEVKITPRO, its Switch.cmake toolchain, or CMake was not found.');
    }
    return {name: 'devkitpro', toolchain: devkitproToolchain};
  }
  if (args.docker) {
    const runtime = findContainerRuntime();
    if (!runtime) {
      fail('A container runtime was requested, but neither Docker nor Podman was found or running.');
    }
    return {name: 'container', runtime};
  }
  const hasDevkitpro = Boolean(devkitproToolchain && fs.existsSync(devkitproToolchain) &&
    commandWorks('cmake', ['--version']));
  if (hasDevkitpro) {
    return {name: 'devkitpro', toolchain: devkitproToolchain};
  }
  const runtime = findContainerRuntime();
  if (runtime) {
    return {name: 'container', runtime};
  }
  fail('No Switch build toolchain found. Install DevkitPro with CMake and set DEVKITPRO, or install and start Docker or Podman.');
};

const readBundle = async (input) => {
  const {default: JSZip} = await import('@turbowarp/jszip');
  let archive;
  try {
    archive = await JSZip.loadAsync(await fsp.readFile(input));
  } catch (error) {
    throw new Error(`cannot read the Switch bundle as a zip: ${error.message}`);
  }

  const metadataEntry = archive.file(SWITCH_METADATA_FILE);
  const projectEntry = archive.file(SWITCH_PROJECT_FILE);
  if (!metadataEntry || !projectEntry) {
    fail(`the bundle must contain ${SWITCH_METADATA_FILE} and ${SWITCH_PROJECT_FILE} at its root`);
  }

  let suppliedMetadata;
  try {
    suppliedMetadata = JSON.parse(await metadataEntry.async('string'));
  } catch (error) {
    throw new Error(`invalid ${SWITCH_METADATA_FILE}: ${error.message}`);
  }
  if (!suppliedMetadata || typeof suppliedMetadata !== 'object' || Array.isArray(suppliedMetadata) ||
      typeof suppliedMetadata.appName !== 'string' ||
      typeof suppliedMetadata.versionName !== 'string' ||
      typeof suppliedMetadata.hasCustomIcon !== 'boolean' ||
      suppliedMetadata.scratchEverywhereRef !== SCRATCH_EVERYWHERE_REF) {
    fail(`invalid ${SWITCH_METADATA_FILE}: expected app metadata for ScratchEverywhere ${SCRATCH_EVERYWHERE_REF}`);
  }

  const iconEntry = archive.file(SWITCH_ICON_FILE);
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
      Boolean(iconEntry) !== metadata.hasCustomIcon) {
    fail(`invalid ${SWITCH_METADATA_FILE}: output name or icon entry does not match the app metadata`);
  }

  const projectData = await projectEntry.async('nodebuffer');
  if (projectData.length === 0) {
    fail(`${SWITCH_PROJECT_FILE} is empty`);
  }
  try {
    const projectArchive = await JSZip.loadAsync(projectData);
    if (!projectArchive.file('project.json')) {
      fail(`${SWITCH_PROJECT_FILE} is not a valid Scratch 3 project: project.json is missing`);
    }
  } catch (error) {
    throw new Error(`invalid ${SWITCH_PROJECT_FILE}: ${error.message}`);
  }

  // Optional controller mapping (romfs:/project.sb3.json), generated by the web app.
  const controlsEntry = archive.file(SWITCH_CONTROLS_FILE);
  let controlsData = null;
  if (controlsEntry) {
    const text = await controlsEntry.async('string');
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.controls || typeof parsed.controls !== 'object') {
        fail(`invalid ${SWITCH_CONTROLS_FILE}: expected an object with a "controls" field`);
      }
      controlsData = text;
    } catch (error) {
      throw new Error(`invalid ${SWITCH_CONTROLS_FILE}: ${error.message}`);
    }
  }

  return {
    metadata,
    projectData,
    controlsData,
    iconData: iconEntry ? await iconEntry.async('nodebuffer') : null
  };
};

const prepareSource = async (workDirectory) => {
  if (!commandWorks('git', ['--version'])) {
    fail('Git is required to download the ScratchEverywhere source.');
  }

  await fsp.mkdir(workDirectory, {recursive: true});
  const sourceDirectory = path.join(workDirectory, 'ScratchEverywhere');
  if (!fs.existsSync(sourceDirectory)) {
    log(`downloading ScratchEverywhere ${SCRATCH_EVERYWHERE_REF}`);
    await run('git', [
      'clone',
      '--depth',
      '1',
      '--branch',
      SCRATCH_EVERYWHERE_REF,
      REPOSITORY_URL,
      sourceDirectory
    ]);
  }

  const remote = spawnSync('git', ['-C', sourceDirectory, 'config', '--get', 'remote.origin.url'], {
    encoding: 'utf8'
  });
  const tag = spawnSync('git', ['-C', sourceDirectory, 'describe', '--tags', '--exact-match', 'HEAD'], {
    encoding: 'utf8'
  });
  const normalizedRemote = remote.stdout && remote.stdout.trim().replace(/\.git$/i, '').toLowerCase();
  const expectedRemote = REPOSITORY_URL.replace(/\.git$/i, '').toLowerCase();
  if (normalizedRemote !== expectedRemote ||
      tag.status !== 0 || tag.stdout.trim() !== SCRATCH_EVERYWHERE_REF) {
    fail(`the existing build source at ${sourceDirectory} is not ScratchEverywhere ${SCRATCH_EVERYWHERE_REF}; choose another --work-dir`);
  }
  return sourceDirectory;
};

// ScratchEverywhere only reads a per-project controls file when the project is
// UNEMBEDDED (main menu). Bundled games are EMBEDDED, so widen the gate to let
// them load romfs:/project.sb3.json too. Idempotent, and fails loudly if the
// pinned upstream source no longer matches.
const patchControlsForEmbedded = (sourceDirectory) => {
  const inputCpp = path.join(sourceDirectory, 'source', 'input.cpp');
  const original = 'if (controlsFilePath != "" && Scratch::projectType == ProjectType::UNEMBEDDED) {';
  const patched = 'if (controlsFilePath != "" && (Scratch::projectType == ProjectType::UNEMBEDDED || Scratch::projectType == ProjectType::EMBEDDED)) {';
  const content = fs.readFileSync(inputCpp, 'utf8');
  if (content.includes(patched)) {
    return;
  }
  if (!content.includes(original)) {
    fail('Could not find the controls gate in ScratchEverywhere source/input.cpp; the pinned ScratchEverywhere version may have changed.');
  }
  fs.writeFileSync(inputCpp, content.replace(original, patched));
  log('patched ScratchEverywhere to load controls files for embedded projects');
};

const prepareProject = async (sourceDirectory, workDirectory, bundle) => {
  const romfsDirectory = path.join(sourceDirectory, 'romfs');
  const iconPath = path.join(sourceDirectory, 'gfx', 'switch', 'icon.jpg');
  const defaultIconPath = path.join(workDirectory, 'scratch-everywhere-default-icon.jpg');

  await fsp.mkdir(romfsDirectory, {recursive: true});
  await fsp.writeFile(path.join(romfsDirectory, SWITCH_PROJECT_FILE), bundle.projectData);
  if (bundle.controlsData) {
    await fsp.writeFile(path.join(romfsDirectory, SWITCH_CONTROLS_FILE), bundle.controlsData);
  }

  if (!fs.existsSync(defaultIconPath)) {
    await fsp.copyFile(iconPath, defaultIconPath);
  }
  if (bundle.iconData) {
    await sharp(bundle.iconData, {limitInputPixels: 16_777_216})
      .rotate()
      .resize(256, 256, {
        fit: 'contain',
        background: {r: 0, g: 0, b: 0}
      })
      .jpeg({quality: 90})
      .toFile(iconPath);
  } else {
    await fsp.copyFile(defaultIconPath, iconPath);
  }
};

const buildNro = async (sourceDirectory, method, metadata) => {
  const buildDirectoryName = method.name === 'container' ? 'build-nx-container' : 'build-nx-devkitpro';
  const buildDirectory = path.join(sourceDirectory, buildDirectoryName);
  const cmakeArguments = [
    `-DSE_APP_NAME=${metadata.appName}`,
    `-DSE_APP_AUTHOR=${metadata.author}`,
    `-DSE_APP_VERSION=${metadata.versionName}`,
    `-DSE_OUTPUT_NAME=${metadata.outputName}`,
    '-DSE_RENDERER=all'
  ];

  if (method.name === 'container') {
    const runInContainer = (commandArgs) => run(method.runtime, [
      'run',
      '--rm',
      '--env',
      'CATALOG_NON_INTERACTIVE=1',
      '--volume',
      // :z relabels the bind mount for SELinux hosts (e.g. Fedora); it is a
      // no-op on SELinux-less systems such as the GitHub Actions runners.
      `${sourceDirectory}:/workspace:z`,
      '--workdir',
      '/workspace',
      CONTAINER_IMAGE,
      ...commandArgs
    ]);
    log(`configuring the Switch build in ${method.runtime} (${CONTAINER_IMAGE})`);
    await runInContainer([
      'cmake',
      '-DCMAKE_TOOLCHAIN_FILE=/opt/devkitpro/cmake/Switch.cmake',
      ...cmakeArguments,
      '-B',
      `/workspace/${buildDirectoryName}`
    ]);
    log('compiling the NRO; the first build downloads dependencies');
    await runInContainer(['cmake', '--build', `/workspace/${buildDirectoryName}`, '--parallel', '2']);
  } else {
    log('configuring the Switch build with DevkitPro');
    await run('cmake', [
      `-DCMAKE_TOOLCHAIN_FILE=${method.toolchain}`,
      ...cmakeArguments,
      '-B',
      buildDirectory
    ], {
      cwd: sourceDirectory,
      env: {...process.env, CATALOG_NON_INTERACTIVE: '1'}
    });
    log('compiling the NRO; the first build downloads dependencies');
    await run('cmake', ['--build', buildDirectory, '--parallel', '2'], {
      cwd: sourceDirectory,
      env: {...process.env, CATALOG_NON_INTERACTIVE: '1'}
    });
  }
  return path.join(buildDirectory, `${metadata.outputName}.nro`);
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }
  if (args.positional.length !== 1) {
    fail(args.positional.length === 0 ? 'missing Switch bundle path; run with --help for usage' :
      `expected one Switch bundle, got ${args.positional.length}`);
  }

  const input = path.resolve(args.positional[0]);
  if (!fs.existsSync(input)) {
    fail(`bundle not found: ${input}`);
  }
  const bundle = await readBundle(input);
  const method = getBuildMethod(args);
  const workDirectory = path.resolve(args['work-dir'] || path.join(os.tmpdir(), 'dante-packager-switch'));
  const sourceDirectory = await prepareSource(workDirectory);
  patchControlsForEmbedded(sourceDirectory);

  log(`app name: ${bundle.metadata.appName}`);
  log(`version: ${bundle.metadata.versionName}`);
  log(`build method: ${method.name}`);
  await prepareProject(sourceDirectory, workDirectory, bundle);
  const builtNro = await buildNro(sourceDirectory, method, bundle.metadata);
  if (!fs.existsSync(builtNro)) {
    fail(`the build completed but the expected NRO was not found: ${builtNro}`);
  }

  let output = path.resolve(args.out || `${bundle.metadata.outputName}.nro`);
  if (fs.existsSync(output) && fs.statSync(output).isDirectory()) {
    output = path.join(output, `${bundle.metadata.outputName}.nro`);
  }
  await fsp.mkdir(path.dirname(output), {recursive: true});
  if (path.resolve(builtNro) !== output) {
    await fsp.copyFile(builtNro, output);
  }
  log(`NRO ready: ${output}`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`[${TOOL}] error: ${error && error.message ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
