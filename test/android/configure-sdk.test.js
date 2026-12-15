import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configureAndroidSdk} from '../../tools/android/configure-sdk.js';

test('configures compile and target SDK while preserving other Gradle settings', () => {
  const variables = `ext {
    minSdkVersion = 26
    compileSdkVersion = 37
    targetSdkVersion = 37
}`;

  assert.strictEqual(configureAndroidSdk(variables, 36), `ext {
    minSdkVersion = 26
    compileSdkVersion = 36
    targetSdkVersion = 36
}`);
});

test('rejects generated projects without required SDK settings', () => {
  assert.throws(
    () => configureAndroidSdk('ext {\n    compileSdkVersion = 37\n}', 36),
    /missing targetSdkVersion/
  );
});

test('rejects invalid SDK versions', () => {
  assert.throws(
    () => configureAndroidSdk('compileSdkVersion = 37\ntargetSdkVersion = 37', 0),
    /positive integer/
  );
});
