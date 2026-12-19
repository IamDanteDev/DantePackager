import {test} from 'node:test';
import assert from 'node:assert';
import Packager from '../../src/packager/packager.js';
import {setAdapter} from '../../src/packager/adapter.js';

const generateHTML = async (options) => {
  const packager = new Packager();
  packager.options = options;
  packager.project = {type: 'sb3', arrayBuffer: new ArrayBuffer(0)};
  packager.script = '';
  packager.loadResources = async () => {};
  packager.ensureNotAborted = () => {};
  packager.generateCursor = async () => 'auto';
  packager.generateFavicon = async () => '';
  packager.generateExtensionURLs = async () => [];
  packager.getAddonOptions = () => ({});
  packager.generateGetProjectData = async () => '<script>const getProjectData = async () => ({});</script>';
  packager.makeWebSocketProvider = () => '';
  const {data} = await packager.package();
  const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
  return Buffer.from(bytes).toString('utf8');
};

test('custom start screen is included in the shared HTML output', async (t) => {
  setAdapter({
    readAsURL: async () => 'data:image/png;base64,ZmFrZQ=='
  });
  t.after(() => setAdapter(null));

  const defaultHTML = await generateHTML(Packager.DEFAULT_OPTIONS());
  assert.match(defaultHTML, /class="green-flag"/);
  assert.match(defaultHTML, /font-family: sans-serif;/);

  const options = Packager.DEFAULT_OPTIONS();
  options.autoplay = true;
  options.appearance.fontFamily = 'serif';
  options.startScreen.enabled = true;
  options.startScreen.title = '<My project>';
  options.startScreen.buttonText = 'Begin';
  options.startScreen.image = {};

  const customHTML = await generateHTML(options);
  assert.match(customHTML, /font-family: Georgia, serif;/);
  assert.match(customHTML, /<img class="launch-screen-image" src="data:image\/png;base64,ZmFrZQ==" alt="">/);
  assert.match(customHTML, /<span class="launch-screen-title" role="heading" aria-level="1">&lt;My project&gt;<\/span>/);
  assert.match(customHTML, /<span class="launch-screen-button">Begin<\/span>/);
  assert.match(customHTML, /if \(false\)/);
});
