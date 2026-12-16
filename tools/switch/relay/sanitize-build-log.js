import fsp from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const sanitizeBuildLog = async (logFile, bundleFile) => {
  const {default: JSZip} = await import('@turbowarp/jszip');
  const bundle = await JSZip.loadAsync(await fsp.readFile(bundleFile));
  const metadataEntry = bundle.file('switch-project.json');
  if (!metadataEntry) {
    console.log('Build diagnostics were omitted because bundle metadata is missing.');
    return;
  }
  const metadata = JSON.parse(await metadataEntry.async('string'));
  let log = await fsp.readFile(logFile, 'utf8');
  for (const value of [metadata.appName, metadata.outputName, metadata.versionName]) {
    if (typeof value === 'string' && value) {
      log = log.split(value).join('[redacted]');
    }
  }
  console.log(log.split(/\r?\n/).slice(-60).join('\n'));
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [logFile, bundleFile] = process.argv.slice(2);
  if (!logFile || !bundleFile) {
    console.error('Usage: node tools/switch/relay/sanitize-build-log.js <build.log> <project.switch.zip>');
    process.exitCode = 1;
  } else {
    sanitizeBuildLog(logFile, bundleFile).catch(() => {
      console.log('Build diagnostics were omitted because they could not be safely sanitized.');
    });
  }
}
