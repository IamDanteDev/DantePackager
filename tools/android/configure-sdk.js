import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const SDK_SETTINGS = ['compileSdkVersion', 'targetSdkVersion'];

export const configureAndroidSdk = (variables, sdkVersion) => {
  if (!Number.isSafeInteger(sdkVersion) || sdkVersion < 1) {
    throw new Error('Android SDK version must be a positive integer.');
  }

  for (const setting of SDK_SETTINGS) {
    const pattern = new RegExp(`(^\\s*${setting}\\s*=\\s*)\\d+`, 'm');
    if (!pattern.test(variables)) {
      throw new Error(`Generated Android project is missing ${setting}.`);
    }
    variables = variables.replace(pattern, (_, prefix) => `${prefix}${sdkVersion}`);
  }
  return variables;
};

const main = async () => {
  const [variablesFile, sdkVersionText] = process.argv.slice(2);
  const sdkVersion = Number(sdkVersionText);
  if (!variablesFile || !sdkVersionText) {
    throw new Error('Usage: node tools/android/configure-sdk.js <variables.gradle> <sdk-version>');
  }
  const variables = await fs.readFile(variablesFile, 'utf8');
  await fs.writeFile(variablesFile, configureAndroidSdk(variables, sdkVersion));
  console.log(`Configured compileSdkVersion and targetSdkVersion to API ${sdkVersion}.`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[android] ${error.message}`);
    process.exitCode = 1;
  });
}
