import {test} from 'node:test';
import assert from 'node:assert';
import {
  getDesktopExecutableMetadata,
  generateNeutralinoConfig,
  generateReactLoaderHTML,
  generateExecutableReadme
} from '../../src/packager/desktop-executables.js';
import {createAsar} from '../../src/packager/asar.js';
import {setAdapter} from '../../src/packager/adapter.js';
import Packager, {getJSZip} from '../../src/packager/packager.js';

const optionsFor = (target) => {
  const options = Packager.DEFAULT_OPTIONS();
  options.target = target;
  options.app.windowTitle = 'My Desktop Game';
  options.app.packageName = 'DesktopGame';
  options.app.version = '1.2.3';
  return options;
};

const parseAsar = (data) => {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const headerPickleSize = view.getUint32(4, true);
  const headerPickle = data.subarray(8, 8 + headerPickleSize);
  const headerView = new DataView(headerPickle.buffer, headerPickle.byteOffset, headerPickle.byteLength);
  const jsonLength = headerView.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(headerPickle.subarray(8, 8 + jsonLength)));
  const dataStart = 8 + headerPickleSize;
  const read = (path) => {
    let node = header;
    for (const part of path.split('/')) node = node.files[part];
    return data.subarray(dataStart + Number(node.offset), dataStart + Number(node.offset) + node.size);
  };
  return {header, read};
};

const makeRuntime = async () => {
  const JSZip = await getJSZip();
  const zip = new JSZip();
  zip.file('neutralino-win_x64.exe', new Uint8Array([1, 2, 3]));
  zip.file('neutralino-linux_x64', new Uint8Array([4, 5, 6]));
  return zip.generateAsync({type: 'uint8array'});
};

const makePackager = (options) => {
  const packager = new Packager();
  packager.options = options;
  packager.project = {type: 'sb2', arrayBuffer: new Uint8Array([9, 9]).buffer};
  packager.script = '';
  packager.loadResources = async () => {};
  packager.ensureNotAborted = () => {};
  packager.generateCursor = async () => 'auto';
  packager.generateFavicon = async () => '';
  packager.generateExtensionURLs = async () => [];
  packager.getAddonOptions = () => ({});
  packager.generateGetProjectData = async () => '<script>const getProjectData = async () => ({});</script>';
  packager.makeWebSocketProvider = () => '';
  return packager;
};

test('createAsar writes a readable pickle header and file contents', () => {
  const archive = createAsar([
    {path: 'neutralino.config.json', data: '{"version":"1"}'},
    {path: 'assets/audio.txt', data: new Uint8Array([10, 20, 30])}
  ]);
  const {header, read} = parseAsar(archive);
  assert.strictEqual(header.files['neutralino.config.json'].size, 15);
  assert.strictEqual(header.files.assets.files['audio.txt'].size, 3);
  assert.strictEqual(new TextDecoder().decode(read('neutralino.config.json')), '{"version":"1"}');
  assert.deepStrictEqual(Array.from(read('assets/audio.txt')), [10, 20, 30]);
});

test('desktop executable metadata and Neutralino config use app options', () => {
  const metadata = getDesktopExecutableMetadata(optionsFor('neutralino-win64'), 'neutralino-win64');
  assert.strictEqual(metadata.executableName, 'DesktopGame.exe');
  assert.strictEqual(metadata.binaryName, 'neutralino-win_x64.exe');
  assert.strictEqual(metadata.applicationId, 'com.dantepackager.mydesktopgame');

  const config = generateNeutralinoConfig(metadata);
  assert.strictEqual(config.applicationId, 'com.dantepackager.mydesktopgame');
  assert.strictEqual(config.version, '1.2.3');
  assert.strictEqual(config.documentRoot, '/');
  assert.strictEqual(config.url, '/index.html');
  assert.strictEqual(config.enableServer, true);
  assert.strictEqual(config.modes.window.title, 'My Desktop Game');

  const linux = getDesktopExecutableMetadata(optionsFor('react-linux64'), 'react-linux64');
  assert.strictEqual(linux.executableName, 'DesktopGame');
  assert.strictEqual(linux.binaryName, 'neutralino-linux_x64');
});

test('React loader renders from the project folder and its README explains the host', () => {
  const metadata = getDesktopExecutableMetadata(optionsFor('react-win64'), 'react-win64');
  const html = generateReactLoaderHTML(metadata);
  assert.match(html, /react\.production\.min\.js/);
  assert.match(html, /react-dom\.production\.min\.js/);
  assert.match(html, /src: '\/project\/index\.html'/);
  assert.match(html, /ReactDOM\.createRoot/);
  assert.match(generateExecutableReadme(metadata), /Neutralinojs host binary/);
  assert.match(generateExecutableReadme(metadata), /project\//);
});

test('neutralino target emits a runnable executable bundle', async () => {
  const runtime = await makeRuntime();
  const packager = makePackager(optionsFor('neutralino-win64'));
  packager.fetchLargeAsset = async () => runtime;
  setAdapter({getAppIcon: async () => new Uint8Array([200, 201])});

  try {
    const result = await packager.package();
    const JSZip = await getJSZip();
    const archive = await JSZip.loadAsync(result.data);
    const prefix = 'DesktopGame/';

    assert.ok(archive.file(`${prefix}DesktopGame.exe`));
    assert.ok(archive.file(`${prefix}resources.neu`));
    assert.ok(archive.file(`${prefix}README.txt`));
    assert.ok(archive.file(`${prefix}licenses.html`));
    assert.deepStrictEqual(
      Array.from(await archive.file(`${prefix}DesktopGame.exe`).async('uint8array')),
      [1, 2, 3]
    );

    const {read} = parseAsar(await archive.file(`${prefix}resources.neu`).async('uint8array'));
    const config = JSON.parse(new TextDecoder().decode(read('neutralino.config.json')));
    assert.strictEqual(config.applicationId, 'com.dantepackager.mydesktopgame');
    assert.strictEqual(new TextDecoder().decode(read('index.html')).includes('getProjectData'), true);
    assert.deepStrictEqual(Array.from(read('icon.png')), [200, 201]);
  } finally {
    setAdapter(null);
  }
});

test('react target embeds React and loads the project from project/', async () => {
  const runtime = await makeRuntime();
  const packager = makePackager(optionsFor('react-linux64'));
  packager.fetchLargeAsset = async (name) => {
    if (name === 'react-linux64') return runtime;
    if (name === 'react-umd') return '/* react */';
    if (name === 'react-dom-umd') return '/* react-dom */';
    throw new Error(`Unexpected asset: ${name}`);
  };
  setAdapter({getAppIcon: async () => new Uint8Array([200, 201])});

  try {
    const result = await packager.package();
    const JSZip = await getJSZip();
    const archive = await JSZip.loadAsync(result.data);
    const prefix = 'DesktopGame/';

    assert.ok(archive.file(`${prefix}DesktopGame`));
    const {read} = parseAsar(await archive.file(`${prefix}resources.neu`).async('uint8array'));
    assert.strictEqual(new TextDecoder().decode(read('react.production.min.js')), '/* react */');
    assert.strictEqual(new TextDecoder().decode(read('react-dom.production.min.js')), '/* react-dom */');
    assert.match(new TextDecoder().decode(read('index.html')), /project\/index\.html/);
    assert.match(new TextDecoder().decode(read('project/index.html')), /getProjectData/);
  } finally {
    setAdapter(null);
  }
});
