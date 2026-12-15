import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const sanitizeGradleLog = (log, metadata, maxLines = 100) => {
  const privateValues = [
    metadata.appName,
    metadata.appId,
    metadata.versionName,
    String(metadata.versionCode)
  ]
    .filter((value) => typeof value === 'string' && value.length > 1)
    .sort((a, b) => b.length - a.length);

  let sanitized = log;
  for (const value of privateValues) {
    sanitized = sanitized.split(value).join('[app metadata]');
  }
  return sanitized.trimEnd().split('\n').slice(-maxLines).join('\n');
};

const main = async () => {
  const [logFile, metadataFile] = process.argv.slice(2);
  if (!logFile || !metadataFile) {
    throw new Error('Usage: node tools/android/sanitize-gradle-log.js <build.log> <android-project.json>');
  }
  const [log, metadataContents] = await Promise.all([
    fs.readFile(logFile, 'utf8'),
    fs.readFile(metadataFile, 'utf8')
  ]);
  const metadata = JSON.parse(metadataContents);
  console.log(sanitizeGradleLog(log, metadata));
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[android] Could not summarize the Gradle log: ${error.message}`);
    process.exitCode = 1;
  });
}
