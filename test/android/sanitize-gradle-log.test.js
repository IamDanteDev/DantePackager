import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeGradleLog} from '../../tools/android/sanitize-gradle-log.js';

test('redacts app metadata and keeps the end of the Gradle failure log', () => {
  const metadata = {
    appName: 'Tomb of the Mask',
    appId: 'com.dantepackager.tombofthemask',
    versionName: '1.2.3',
    versionCode: 10203
  };
  const log = [
    `Building ${metadata.appName} (${metadata.appId}) version ${metadata.versionName}`,
    'FAILURE: Build failed with an exception.',
    '* What went wrong:',
    "Execution failed for task ':app:compileDebugJavaWithJavac'.",
    ...Array.from({length: 105}, (_, index) => `diagnostic line ${index}`),
    `Finished building ${metadata.appName}`
  ].join('\n');

  const result = sanitizeGradleLog(log, metadata);
  assert.ok(!result.includes(metadata.appName));
  assert.ok(!result.includes(metadata.appId));
  assert.ok(!result.includes(metadata.versionName));
  assert.ok(result.includes('diagnostic line 104'));
  assert.ok(result.includes('Finished building [app metadata]'));
  assert.ok(!result.split('\n').includes('diagnostic line 4'));
});
