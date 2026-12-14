import {test} from 'node:test';
import assert from 'node:assert';
import {
  CAPACITOR_VERSION,
  ANDROID_METADATA_FILE,
  getAndroidAppId,
  getAndroidVersionCode,
  getAndroidProjectMetadata,
  generateAndroidProjectFiles
} from '../../src/packager/android.js';
import Packager from '../../src/packager/packager.js';

test('getAndroidAppId', () => {
  assert.strictEqual(getAndroidAppId('appel-v'), 'com.dantepackager.appelv');
  assert.strictEqual(getAndroidAppId('My App'), 'com.dantepackager.myapp');
  assert.strictEqual(getAndroidAppId(''), 'com.dantepackager.app');
  assert.strictEqual(getAndroidAppId(undefined), 'com.dantepackager.app');
  // Java identifiers cannot start with a digit
  assert.strictEqual(getAndroidAppId('123abc'), 'com.dantepackager.app123abc');
  assert.strictEqual(getAndroidAppId('  .--  '), 'com.dantepackager.app');
  assert.strictEqual(getAndroidAppId('test--abc'), 'com.dantepackager.testabc');
});

test('getAndroidVersionCode', () => {
  assert.strictEqual(getAndroidVersionCode('1.0.0'), 10000);
  assert.strictEqual(getAndroidVersionCode('1.2.3'), 10203);
  assert.strictEqual(getAndroidVersionCode('0.0.1'), 1);
  assert.strictEqual(getAndroidVersionCode('2.10.5'), 21005);
  assert.strictEqual(getAndroidVersionCode('1.0'), 1);
  assert.strictEqual(getAndroidVersionCode('not a version'), 1);
  assert.strictEqual(getAndroidVersionCode(''), 1);
  assert.strictEqual(getAndroidVersionCode(undefined), 1);
  // Always a positive 32-bit value
  assert.strictEqual(getAndroidVersionCode('999999.0.0'), 2100000000);
});

test('getAndroidProjectMetadata', () => {
  const options = Packager.DEFAULT_OPTIONS();
  options.app.packageName = 'appel-v';
  options.app.windowTitle = 'Appel';
  options.app.version = '1.4.0';
  assert.deepStrictEqual(getAndroidProjectMetadata(options), {
    appId: 'com.dantepackager.appelv',
    appName: 'Appel',
    versionName: '1.4.0',
    versionCode: 10400,
    hasCustomIcon: false
  });
});

test('generateAndroidProjectFiles', () => {
  const metadata = {
    appId: 'com.dantepackager.appel',
    appName: 'Appel',
    versionName: '1.4.0',
    versionCode: 10400,
    hasCustomIcon: true
  };
  const files = generateAndroidProjectFiles(metadata);

  const config = JSON.parse(files['capacitor.config.json']);
  assert.deepStrictEqual(config, {
    appId: 'com.dantepackager.appel',
    appName: 'Appel',
    webDir: 'www'
  });

  const packageJSON = JSON.parse(files['package.json']);
  assert.strictEqual(packageJSON.version, '1.4.0');
  assert.strictEqual(packageJSON.private, true);
  assert.strictEqual(packageJSON.dependencies['@capacitor/core'], CAPACITOR_VERSION);
  assert.strictEqual(packageJSON.dependencies['@capacitor/android'], CAPACITOR_VERSION);
  assert.strictEqual(packageJSON.devDependencies['@capacitor/cli'], CAPACITOR_VERSION);

  assert.deepStrictEqual(JSON.parse(files[ANDROID_METADATA_FILE]), metadata);
  assert.match(files['README-ANDROID.md'], /npm run android/);
});
