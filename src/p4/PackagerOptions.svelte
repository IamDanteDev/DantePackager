<script>
  import {onDestroy} from 'svelte';
  // Standard JSON can't represent values such as Infinity, which some options use.
  import * as ExtendedJSON from '@turbowarp/json';
  import {_} from '../locales/index.js';
  import {slide, fade} from 'svelte/transition';
  import Section from './Section.svelte';
  import Button from '../p4/Button.svelte';
  import ImageInput from './ImageInput.svelte';
  import ColorPicker from './ColorPicker.svelte';
  import Downloads from './Downloads.svelte';
  import writablePersistentStore from './persistent-store.js';
  import fileStore from './file-store.js';
  import {progress, currentTask, error} from './stores.js';
  import Preview from './preview.js';
  import deepClone from './deep-clone.js';
  import Packager from '../packager/web/export.js';
  import {getAndroidAppId, getAndroidVersionCode} from '../packager/android.js';
  import {getSwitchProjectMetadata} from '../packager/switch.js';
  import Task from './task.js';
  import downloadURL from './download-url.js';
  import {recursivelySerializeBlobs, recursivelyDeserializeBlobs} from './blob-serializer.js';
  import {fetchWithNetworkRetries} from './fetch-with-network-retries.js';
  import {readAsText} from '../common/readers.js';
  import merge from './merge.js';
  import DropArea from './DropArea.svelte';
  import HelpTooltip from './HelpTooltip.svelte';
  import {APP_NAME} from '../packager/brand.js';
  import androidIcon from './icons/android.png';
  import fullscreenIcon from './icons/fullscreen.svg';
  import greenFlagIcon from './icons/green-flag.png';
  import htmlIcon from './icons/html.png';
  import linuxIcon from './icons/linux.png';
  import macosIcon from './icons/macos.png';
  import nwjsIcon from './icons/nwjs.png';
  import pauseIcon from './icons/pause.png';
  import switchIcon from './icons/nintendo-switch.png';
  import stopIcon from './icons/stop.svg';
  import windowsIcon from './icons/windows.png';
  import electronLogo from './icons/ElectronLogo.png';
  import tauriLogo from './icons/TauriLogo.png';
  import neutralinoLogo from './icons/Neutralino.png';
  import reactLogo from './icons/ReactLogo.png';

  const ANDROID_APK_BUILD_URL = process.env.ANDROID_APK_BUILD_URL;
  const SWITCH_NRO_BUILD_URL = process.env.SWITCH_NRO_BUILD_URL;
  const logPackager = (...args) => console.info('[DantePackager]', ...args);

  export let projectData;
  export let title;

  const cloudVariables = projectData.project.analysis.stageVariables
    .filter(i => i.isCloud)
    .map(i => i.name);

  const defaultOptions = Packager.DEFAULT_OPTIONS();
  defaultOptions.projectId = projectData.projectId || `p4-${projectData.uniqueId}`;
  for (const variable of cloudVariables) {
    defaultOptions.cloudVariables.custom[variable] = 'ws';
  }
  defaultOptions.app.packageName = Packager.getDefaultPackageNameFromFileName(projectData.title);
  defaultOptions.app.windowTitle = Packager.getWindowTitleFromFileName(projectData.title);
  const options = writablePersistentStore(`PackagerOptions.${projectData.uniqueId}`, defaultOptions);

  // Infinite clones used to be stored as a big number instead of actual `Infinity`.
  const ALMOST_INFINITY = 9999999999;
  if ($options.maxClones === ALMOST_INFINITY) {
    $options.maxClones = Infinity;
  }

  const hasMagicComment = (magic) => projectData.project.analysis.stageComments.find(
    (text) => text.split('\n').find((line) => line.endsWith(magic))
  );
  const hasSettingsStoredInProject = hasMagicComment(' // _twconfig_');

  let result = null;
  let previewer = null;
  const resetResult = () => {
    previewer = null;
    if (result) {
      URL.revokeObjectURL(result.url);
    }
    result = null;
  }
  $: if (previewer) {
    previewer.setProgress($progress.progress, $progress.text);
  }
  $: $options, resetResult(), currentTask.abort();

  const icon = fileStore.writableFileStore(`PackagerOptions.icon.${projectData.uniqueId}`);
  $: $options.app.icon = $icon;

  const customCursorIcon = fileStore.writableFileStore(`PackagerOptions.customCursorIcon.${projectData.uniqueId}`);
  $: $options.cursor.custom = $customCursorIcon;

  const loadingScreenImage = fileStore.writableFileStore(`PackagerOptions.loadingScreenImage.${projectData.uniqueId}`);
  $: $options.loadingScreen.image = $loadingScreenImage;

  const startScreenImage = fileStore.writableFileStore(`PackagerOptions.startScreenImage.${projectData.uniqueId}`);
  $: $options.startScreen.image = $startScreenImage;

  $: title = $options.app.windowTitle;

  $: androidAppId = getAndroidAppId($options.app.packageName);
  $: androidVersionCode = getAndroidVersionCode($options.app.version);

  const getEnvironmentIcon = (target) => {
    if (target === 'android') return androidIcon;
    if (target === 'switch') return switchIcon;
    if (target.startsWith('tauri-')) return tauriLogo;
    if (target.startsWith('neutralino-')) return neutralinoLogo;
    if (target.startsWith('react-')) return reactLogo;
    if (target.startsWith('electron-')) return electronLogo;
    if (target.startsWith('nwjs-')) return nwjsIcon;
    if (target.includes('win')) return windowsIcon;
    if (target.includes('mac')) return macosIcon;
    if (target.includes('linux')) return linuxIcon;
    return htmlIcon;
  };

  const getPlatformIcon = (target) => {
    if (target.includes('win')) return windowsIcon;
    if (target.includes('linux')) return linuxIcon;
    return null;
  };

  const setPalette = (background, foreground, accent) => {
    $options.appearance.background = background;
    $options.appearance.foreground = foreground;
    $options.appearance.accent = accent;
    $options = $options;
  };

  const setStageSize = (width, height) => {
    $options.stageWidth = width;
    $options.stageHeight = height;
  };

  const getCloudVariablesHelpKey = (mode) => {
    switch (mode) {
    case 'local':
      return 'options.cloudVariables-local-help';
    case '':
      return 'options.cloudVariables-ignore-help';
    case 'custom':
      return 'options.cloudVariables-custom-help';
    case 'ws':
    default:
      return 'options.cloudVariables-ws-help';
    }
  };

  const setOptions = (newOptions) => {
    $options = newOptions;
    $icon = $options.app.icon;
    $customCursorIcon = $options.cursor.custom;
    $loadingScreenImage = $options.loadingScreen.image;
    $startScreenImage = $options.startScreen.image;
  };

  const otherEnvironmentsInitiallyOpen = ![
    'html',
    'zip',
    'electron-win32',
    'webview-mac',
    'electron-linux64'
  ].includes($options.target);

  const advancedOptionsInitiallyOpen = (
    $options.compiler.enabled !== defaultOptions.compiler.enabled ||
    $options.compiler.warpTimer !== defaultOptions.compiler.warpTimer ||
    $options.bakeExtensions !== defaultOptions.bakeExtensions ||
    $options.custom.css !== '' ||
    $options.custom.js !== '' ||
    $options.projectId !== defaultOptions.projectId ||
    $options.packagedRuntime !== defaultOptions.packagedRuntime ||
    $options.maxTextureDimension !== defaultOptions.maxTextureDimension
  );

  const automaticallyCenterCursor = () => {
    const icon = $customCursorIcon;
    const url = URL.createObjectURL(icon)
    const image = new Image();
    const cleanup = () => {
      image.onerror = null;
      image.onload = null;
      URL.revokeObjectURL(url);
    };
    image.onload = () => {
      $options.cursor.center.x = Math.round(image.width / 2);
      $options.cursor.center.y = Math.round(image.height / 2);
      cleanup();
    };
    image.onerror = () => {
      cleanup();
      $error = new Error('Image could not be loaded');
      throw $error;
    };
    image.src = url;
  };

  const runPackager = async (task, options) => {
    const packager = new Packager();
    packager.options = options;
    packager.project = projectData.project;
    logPackager('Starting project packaging', {target: options.target});

    task.addEventListener('abort', () => {
      packager.abort();
    });

    task.setProgressText($_('progress.loadingScripts'));
    let lastExtensionProgress = -1;
    packager.addEventListener('fetch-extensions', ({detail}) => {
      task.setProgressText($_('progress.downloadingExtensions'));
      task.setProgress(detail.progress);
      if (detail.progress === 1 || detail.progress - lastExtensionProgress >= 0.1) {
        logPackager(`Downloading extension scripts: ${Math.round(detail.progress * 100)}%`);
        lastExtensionProgress = detail.progress;
      }
    });
    let lastAsset = null;
    let lastAssetProgress = -1;
    packager.addEventListener('large-asset-fetch', ({detail}) => {
      let thing;
      if (detail.asset.startsWith('nwjs-')) {
        thing = 'NW.js';
      } else if (detail.asset.startsWith('electron-')) {
        thing = 'Electron';
      } else if (detail.asset === 'webview-mac') {
        thing = 'WKWebView';
      } else if (detail.asset === 'steamworks.js') {
        thing = 'Steamworks.js';
      }
      if (thing) {
        task.setProgressText($_('progress.loadingLargeAsset').replace('{thing}', thing));
      }
      task.setProgress(detail.progress);
      if (
        detail.asset !== lastAsset ||
        detail.progress === 1 ||
        detail.progress - lastAssetProgress >= 0.1
      ) {
        logPackager(`Loading ${detail.asset}: ${Math.round(detail.progress * 100)}%`);
        lastAsset = detail.asset;
        lastAssetProgress = detail.progress;
      }
    });
    packager.addEventListener('zip-progress', ({detail}) => {
      task.setProgressText($_('progress.compressingProject'));
      task.setProgress(detail.progress);
    });

    let result;
    try {
      result = await packager.package();
    } catch (error) {
      console.error('[DantePackager] Project packaging failed', error);
      throw error;
    }
    logPackager('Project packaging completed');
    result.blob = new Blob([result.data], {
      type: result.type
    });
    result.url = URL.createObjectURL(result.blob);
    return result;
  };

  const wait = (milliseconds, signal) => new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timeout);
      reject(new DOMException('The operation was aborted', 'AbortError'));
    };
    const timeout = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, milliseconds);
    signal.addEventListener('abort', onAbort, {once: true});
  });

  const parseServiceResponse = async (response, label) => {
    if (response.ok) {
      return response.json();
    }
    const text = await response.text();
    let message;
    try {
      message = JSON.parse(text).message;
    } catch (error) {
      message = '';
    }
    throw new Error(message || `${label} build service returned HTTP ${response.status}.`);
  };

  const buildRemoteArtifact = async (task, packaged, config) => {
    const controller = new AbortController();
    task.whenAbort(() => controller.abort());
    const signal = controller.signal;
    const buildStartedAt = Date.now();
    const deadline = buildStartedAt + config.timeout;

    if (packaged.blob.size > config.maxUploadBytes) {
      throw new Error(config.messages.tooLarge);
    }

    logPackager(`Uploading ${config.label} build bundle`, {sizeBytes: packaged.blob.size});
    task.setProgress(0);
    task.setProgressText(config.messages.uploading);
    const createResponse = await fetch(config.jobsURL, {
      method: 'POST',
      headers: {'Content-Type': 'application/zip'},
      body: packaged.blob,
      signal
    });
    const {jobId} = await parseServiceResponse(createResponse, config.label);
    if (typeof jobId !== 'string' || !/^[0-9a-f-]{36}$/.test(jobId)) {
      throw new Error(`The ${config.label} build service returned an invalid job ID.`);
    }
    logPackager(`${config.label} build request accepted`);

    let lastBuildStatus = null;
    let lastBuildLogAt = buildStartedAt;
    while (Date.now() < deadline) {
      await wait(4000, signal);
      const statusResponse = await fetchWithNetworkRetries(
        window.fetch.bind(window),
        `${config.jobsURL}/${jobId}`,
        {signal},
        wait,
        (attempt, maxRetries) => logPackager(
          `${config.label} build status request failed; retrying (${attempt}/${maxRetries})`
        )
      );
      if (statusResponse.status === 503) {
        const now = Date.now();
        if (now - lastBuildLogAt >= 30000) {
          logPackager(`Waiting for relay status (${Math.floor((now - buildStartedAt) / 1000)}s elapsed)`);
          lastBuildLogAt = now;
        }
        if (statusResponse.body) {
          await statusResponse.body.cancel();
        }
        continue;
      }
      const status = await parseServiceResponse(statusResponse, config.label);
      const now = Date.now();
      if (status.status !== lastBuildStatus) {
        logPackager(`${config.label} build status: ${status.status} (${Math.floor((now - buildStartedAt) / 1000)}s elapsed)`);
        lastBuildStatus = status.status;
        lastBuildLogAt = now;
      } else if (now - lastBuildLogAt >= 30000) {
        logPackager(`${config.label} build still ${status.status} (${Math.floor((now - buildStartedAt) / 1000)}s elapsed)`);
        lastBuildLogAt = now;
      }
      if (status.status === 'failed') {
        throw new Error(status.message || config.messages.failed);
      }
      if (status.status === 'complete') {
        logPackager(`${config.label} build completed; downloading artifact`);
        task.setProgressText(config.messages.downloading);
        let blob;
        for (let retry = 0; retry < 20; retry++) {
          const artifactResponse = await fetch(`${config.jobsURL}/${jobId}/${config.artifact}`, {signal});
          if (artifactResponse.ok) {
            blob = await artifactResponse.blob();
            break;
          }
          if (![409, 503].includes(artifactResponse.status) || retry === 19) {
            await parseServiceResponse(artifactResponse, config.label);
          }
          if (artifactResponse.body) {
            await artifactResponse.body.cancel();
          }
          await wait(4000, signal);
        }
        if (!blob) {
          throw new Error(`The ${config.label} is still syncing. Please try again.`);
        }
        logPackager(`${config.label} downloaded`, {sizeBytes: blob.size});
        return {
          blob,
          url: URL.createObjectURL(blob),
          filename: config.filename
        };
      }
      if (status.status === 'queued') {
        task.setProgressText(config.messages.queued);
      } else if (status.status === 'building') {
        task.setProgressText(config.messages.running);
      } else {
        throw new Error(`The ${config.label} build service returned an unknown job status.`);
      }
    }
    throw new Error(config.messages.timeout);
  };

  const buildAndroidApk = (task, packaged) => buildRemoteArtifact(task, packaged, {
    jobsURL: `${ANDROID_APK_BUILD_URL.replace(/\/+$/, '')}/api/jobs`,
    artifact: 'apk',
    label: 'APK',
    filename: packaged.filename.replace(/\.capacitor\.zip$/i, '.apk'),
    maxUploadBytes: 100 * 1024 * 1024,
    timeout: 30 * 60 * 1000,
    messages: {
      uploading: $_('options.androidBuildUploading'),
      queued: $_('options.androidBuildQueued'),
      running: $_('options.androidBuildRunning'),
      downloading: $_('options.androidBuildDownloading'),
      tooLarge: $_('options.androidBuildTooLarge'),
      failed: $_('options.androidBuildFailed'),
      timeout: $_('options.androidBuildTimeout')
    }
  });

  const buildSwitchNro = (task, packaged, options) => {
    const metadata = getSwitchProjectMetadata(options);
    return buildRemoteArtifact(task, packaged, {
      jobsURL: `${SWITCH_NRO_BUILD_URL.replace(/\/+$/, '')}/api/switch/jobs`,
      artifact: 'nro',
      label: 'Nintendo Switch NRO',
      filename: `${metadata.outputName}.nro`,
      maxUploadBytes: 100000000,
      timeout: 70 * 60 * 1000,
      messages: {
        uploading: $_('options.switchBuildUploading'),
        queued: $_('options.switchBuildQueued'),
        running: $_('options.switchBuildRunning'),
        downloading: $_('options.switchBuildDownloading'),
        tooLarge: $_('options.switchBuildTooLarge'),
        failed: $_('options.switchBuildFailed'),
        timeout: $_('options.switchBuildTimeout')
      }
    });
  };

  const pack = async () => {
    resetResult();
    const task = new Task();
    const optionsClone = deepClone($options);
    const packaged = await task.do(runPackager(task, optionsClone));
    if (optionsClone.target === 'android' && ANDROID_APK_BUILD_URL) {
      try {
        result = await task.do(buildAndroidApk(task, packaged));
        URL.revokeObjectURL(packaged.url);
      } catch (error) {
        result = packaged;
        console.error('[DantePackager] Android APK build failed', error);
        throw error;
      }
    } else if (optionsClone.target === 'switch' && SWITCH_NRO_BUILD_URL) {
      try {
        result = await task.do(buildSwitchNro(task, packaged, optionsClone));
        URL.revokeObjectURL(packaged.url);
      } catch (error) {
        result = packaged;
        console.error('[DantePackager] Nintendo Switch NRO build failed', error);
        throw error;
      }
    } else {
      result = packaged;
    }
    task.done();
    downloadURL(result.filename, result.url);
  };

  const preview = async () => {
    resetResult();
    previewer = new Preview();
    const task = new Task();
    const optionsClone = deepClone($options);
    optionsClone.target = 'html';
    try {
      result = await task.do(runPackager(task, optionsClone));
      task.done();
      previewer.setContent(result.blob, optionsClone.app.windowTitle);
    } catch (e) {
      previewer.close();
    }
  };

  const resetOptions = (properties) => {
    for (const key of properties) {
      let current = $options;
      let defaults = defaultOptions;
      const parts = key.split('.');
      const lastPart = parts.pop();
      for (const i of parts) {
        current = current[i];
        defaults = defaults[i];
      }
      current[lastPart] = deepClone(defaults[lastPart]);
    }
    $options = $options;
  };

  const resetAll = () => {
    if (confirm($_('reset.confirmAll'))) {
      resetOptions(Object.keys($options));
      $icon = null;
      $customCursorIcon = null;
      $loadingScreenImage = null;
      $startScreenImage = null;
    }
  };

  const exportOptions = async () => {
    const exported = await recursivelySerializeBlobs($options);
    const blob = new Blob([ExtendedJSON.stringify(exported)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const formattedAppName = APP_NAME
      .replace(/[^a-z0-9 ]/gi, '')
      .replace(/ /g, '-')
      .toLowerCase();
    downloadURL(`${formattedAppName}-settings.json`, url);
    URL.revokeObjectURL(url);
  };
    
  const importOptions = async () => {
    const input = document.createElement("input");
    input.type = 'file';
    input.accept = '.json';
    input.addEventListener('change', (e) => {
      importOptionsFromDataTransfer(e.target);
    });
    document.body.appendChild(input);
    input.click();
    input.remove();
  };

  const importOptionsFromDataTransfer = async (dataTransfer) => {
    const file = dataTransfer.files[0];
    if (!file) {
      // Should never happen.
      return;
    }
    try {
      const text = await readAsText(file);
      const parsed = ExtendedJSON.parse(text);
      const deserialized = recursivelyDeserializeBlobs(parsed);
      const copiedDefaultOptions = deepClone(defaultOptions);
      const mergedWithDefaults = merge(deserialized, copiedDefaultOptions);
      if (mergedWithDefaults.maxClones === ALMOST_INFINITY) {
        mergedWithDefaults.maxClones = Infinity;
      }

      const isUnsafe = Packager.usesUnsafeOptions(mergedWithDefaults);
      if (!isUnsafe || confirm($_('options.confirmImportUnsafe'))) {
        setOptions(mergedWithDefaults);
      }
    } catch (e) {
      $error = e;
    }
  };

  onDestroy(() => {
    if (result) {
      URL.revokeObjectURL(result.url);
    }
  });
</script>

<style>
  .option {
    display: block;
    margin: 4px 0;
  }
  .group {
    margin: 12px 0;
  }
  .option-with-tooltip {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .option-with-tooltip > .option {
    flex: 1;
    min-width: 0;
  }
  p {
    margin: 8px 0;
  }
  .group:last-child, .option:last-child, p:last-child {
    margin-bottom: 0;
  }
  textarea {
    box-sizing: border-box;
    width: 100%;
    min-width: 100%;
    height: 150px;
  }
  input[type="text"] {
    width: 200px;
  }
  input[type="text"].shorter {
    width: 150px;
  }
  input[type="number"] {
    width: 50px;
  }
  input:invalid, .version:placeholder-shown {
    outline: 2px solid red;
  }
  .warning {
    font-weight: bold;
    background: yellow;
    color: black;
    padding: 10px;
    border-radius: 10px;
  }
  .buttons {
    display: flex;
  }
  .button {
    margin-right: 4px;
  }
  .layout-presets, .theme-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }
  .layout-presets button, .theme-presets button {
    padding: 5px 9px;
    font: inherit;
    cursor: pointer;
  }
  .option-icon {
    width: 18px;
    height: 18px;
    margin: 0 4px;
    object-fit: contain;
    vertical-align: middle;
  }
  .environment-icon {
    width: 20px;
    height: 20px;
    margin: 0 6px;
    object-fit: contain;
    vertical-align: middle;
  }
  .environment-icon.platform-icon {
    width: 16px;
    height: 16px;
    margin-left: -3px;
  }
  .side-buttons {
    display: flex;
    margin-left: auto;
  }
</style>

{#if $options.target !== 'switch'}
<Section
  accent="#FFAB19"
  reset={() => {
    resetOptions([
      'turbo',
      'framerate',
      'interpolation',
      'highQualityPen',
      'maxClones',
      'fencing',
      'miscLimits',
      'stageWidth',
      'stageHeight',
      'resizeMode',
      'username'
    ]);
  }}
>
  <div>
    <h2>{$_('options.runtimeOptions')}</h2>

    {#if hasSettingsStoredInProject}
      <div class="group">
        {$_('options.storedWarning')}
      </div>
    {/if}

    <label class="option">
      <input type="checkbox" bind:checked={$options.turbo}>
      {$_('options.turbo')}
    </label>
    <div class="option">
      <label>
        {$_('options.framerate')}
        <input type="number" min="0" max="240" bind:value={$options.framerate}>
      </label>
      <HelpTooltip icon="!" text={$_('options.framerateHelp')} />
    </div>
    <div class="option">
      <label>
        <input type="checkbox" bind:checked={$options.interpolation}>
        {$_('options.interpolation')}
      </label>
      <HelpTooltip icon="!" text={$_('options.interpolationHelp')} />
    </div>
    <div class="option">
      <label>
        <input type="checkbox" bind:checked={$options.highQualityPen}>
        {$_('options.highQualityPen')}
      </label>
      <HelpTooltip icon="!" text={$_('options.highQualityPenHelp')} />
    </div>
    <div class="option">
      <label>
        <input type="checkbox" checked={$options.maxClones === Infinity} on:change={(e) => {
          $options.maxClones = e.target.checked ? Infinity : 300;
        }}>
        {$_('options.infiniteClones')}
      </label>
      <HelpTooltip icon="!" text={$_('options.infiniteClonesHelp')} />
    </div>
    <div class="option">
      <label>
        <input type="checkbox" checked={!$options.fencing} on:change={(e) => {
          $options.fencing = !e.target.checked;
        }}>
        {$_('options.removeFencing')}
      </label>
      <HelpTooltip icon="!" text={$_('options.removeFencingHelp')} />
    </div>
    <div class="option">
      <label>
        <input type="checkbox" checked={!$options.miscLimits} on:change={(e) => {
          $options.miscLimits = !e.target.checked;
        }}>
        {$_('options.removeMiscLimits')}
      </label>
      <HelpTooltip icon="!" text={$_('options.removeMiscLimitsHelp')} />
    </div>
    <label class="option">
      {$_('options.username')}
      <input type="text" class="shorter" bind:value={$options.username}>
    </label>
    {#if $options.username !== defaultOptions.username && cloudVariables.length !== 0}
      <p class="warning">
        {$_('options.customUsernameWarning')}
      </p>
    {/if}
    <label class="option">
      <input type="checkbox" bind:checked={$options.closeWhenStopped}>
      {$_('options.closeWhenStopped')}
    </label>

    <h3>{$_('options.stage')}</h3>
    <label class="option">
      {$_('options.stageSize')}
      <input type="number" min="1" max="4096" step="1" bind:value={$options.stageWidth}>
      &times;
      <input type="number" min="1" max="4096" step="1" bind:value={$options.stageHeight}>
      <HelpTooltip icon="!" text={$_('options.stageSizeHelp')} />
    </label>
    <div class="group">
      <span>
        {$_('options.mobileLayout')}
        <HelpTooltip text={$_('options.mobileLayoutHelp')} />
      </span>
      <div class="layout-presets">
        <button type="button" on:click={() => setStageSize(480, 360)}>{$_('options.layoutClassic')}</button>
        <button type="button" on:click={() => setStageSize(360, 640)}>{$_('options.layoutPortrait')}</button>
        <button type="button" on:click={() => setStageSize(640, 360)}>{$_('options.layoutLandscape')}</button>
      </div>
    </div>
    <div class="group">
      <label class="option">
        <input type="radio" name="resize-mode" value="preserve-ratio" bind:group={$options.resizeMode}>
        {$_('options.preserveRatio')}
      </label>
      <label class="option">
        <input type="radio" name="resize-mode" value="stretch" bind:group={$options.resizeMode}>
        {$_('options.stretch')}
      </label>
      <label class="option">
        <input type="radio" name="resize-mode" value="dynamic-resize" bind:group={$options.resizeMode}>
        {$_('options.dynamicResize')}
        <HelpTooltip icon="!" text={$_('options.dynamicResizeHelp')} />
      </label>
    </div>
  </div>
</Section>
{/if}

{#if $options.target !== 'switch'}
<Section
  accent="#9966FF"
  reset={() => {
    $icon = null;
    $loadingScreenImage = null;
    $startScreenImage = null;
    resetOptions([
      'app.windowTitle',
      'loadingScreen',
      'startScreen',
      'autoplay',
      'controls',
      'appearance',
      'monitors',
    ]);
  }}
>
  <div>
    <h2>{$_('options.playerOptions')}</h2>

    <label class="option">
      {$_('options.pageTitle')}
      <input type="text" bind:value={$options.app.windowTitle}>
    </label>
    <div class="option">
      {$_('options.icon')}
      <ImageInput bind:file={$icon} previewSizes={[[64, 64], [32, 32], [16, 16]]} />
    </div>

    <h3>{$_('options.loadingScreen')}</h3>
    <label class="option">
      <input type="checkbox" bind:checked={$options.loadingScreen.progressBar}>
      {$_('options.showProgressBar')}
    </label>
    <label class="option">
      {$_('options.loadingScreenText')}
      <input type="text" bind:value={$options.loadingScreen.text} placeholder={$_('options.loadingScreenTextPlaceholder')}>
    </label>
    <div class="option">
      {$_('options.loadingScreenImage')}
      <!-- Display preview at image's native size -->
      <ImageInput bind:file={$loadingScreenImage} previewSizes={[['', '']]} />
    </div>
    {#if $loadingScreenImage}
      <label class="option">
        <input type="radio" name="loading-screen-mode" value="normal" bind:group={$options.loadingScreen.imageMode}>
        {$_('options.sizeNormal')}
      </label>
      <label class="option">
        <input type="radio" name="loading-screen-mode" value="stretch" bind:group={$options.loadingScreen.imageMode}>
        {$_('options.sizeStretch')}
      </label>
    {/if}

    <h3>{$_('options.startScreen')}</h3>
    <div class="option-with-tooltip">
      <label class="option">
        <input type="checkbox" bind:checked={$options.startScreen.enabled}>
        {$_('options.enableStartScreen')}
      </label>
      <HelpTooltip text={$_('options.startScreenHelp')} />
    </div>
    {#if $options.startScreen.enabled}
      <label class="option">
        {$_('options.startScreenTitle')}
        <input type="text" bind:value={$options.startScreen.title} placeholder={$options.app.windowTitle}>
      </label>
      <label class="option">
        {$_('options.startScreenButton')}
        <input type="text" bind:value={$options.startScreen.buttonText}>
      </label>
      <div class="option">
        {$_('options.startScreenLogo')}
        <ImageInput bind:file={$startScreenImage} previewSizes={[[64, 64], [32, 32]]} />
      </div>
    {/if}

    <h3>
      {$_('options.controls')}
      <HelpTooltip text={$_('options.controlsHelp')} />
    </h3>
    <div class="group">
      <div class="option-with-tooltip">
        <label class="option">
          <input type="checkbox" bind:checked={$options.autoplay}>
          {$_('options.autoplay')}
        </label>
        <HelpTooltip icon="!" text={$_('options.autoplayHint')} />
      </div>
    </div>
    <label class="option">
      <input type="checkbox" bind:checked={$options.controls.greenFlag.enabled}>
      <img class="option-icon" src={greenFlagIcon} alt="" aria-hidden="true">
      {$_('options.showFlag')}
    </label>
    <label class="option">
      <input type="checkbox" bind:checked={$options.controls.stopAll.enabled}>
      <img class="option-icon" src={stopIcon} alt="" aria-hidden="true">
      {$_('options.showStop')}
    </label>
    <label class="option">
      <input type="checkbox" bind:checked={$options.controls.pause.enabled}>
      <img class="option-icon" src={pauseIcon} alt="" aria-hidden="true">
      {$_('options.showPause')}
    </label>
    <label class="option">
      <input type="checkbox" bind:checked={$options.controls.fullscreen.enabled}>
      <img class="option-icon" src={fullscreenIcon} alt="" aria-hidden="true">
      {$_('options.showFullscreen')}
    </label>
    <h3>{$_('options.colors')}</h3>
    <div class="group">
      <span>{$_('options.themePresets')}</span>
      <div class="theme-presets">
        <button type="button" on:click={() => setPalette(defaultOptions.appearance.background, defaultOptions.appearance.foreground, defaultOptions.appearance.accent)}>{$_('options.themeDefault')}</button>
        <button type="button" on:click={() => setPalette('#171322', '#f5f1ff', '#9d78ff')}>{$_('options.themeMidnight')}</button>
        <button type="button" on:click={() => setPalette('#071a2f', '#e8f7ff', '#0ea5e9')}>{$_('options.themeOcean')}</button>
        <button type="button" on:click={() => setPalette('#10251c', '#eef7ed', '#65a30d')}>{$_('options.themeForest')}</button>
        <button type="button" on:click={() => setPalette('#2b1220', '#fff0e8', '#fb7185')}>{$_('options.themeSunset')}</button>
      </div>
    </div>
    <!-- svelte-ignore a11y-label-has-associated-control -->
    <label class="option">
      <ColorPicker bind:value={$options.appearance.background} />
      {$_('options.backgroundColor')}
    </label>
    <!-- svelte-ignore a11y-label-has-associated-control -->
    <label class="option">
      <ColorPicker bind:value={$options.appearance.foreground} />
      {$_('options.foregroundColor')}
    </label>
    <!-- svelte-ignore a11y-label-has-associated-control -->
    <label class="option">
      <ColorPicker bind:value={$options.appearance.accent} />
      {$_('options.accentColor')}
    </label>
    <label class="option">
      {$_('options.fontFamily')}
      <select bind:value={$options.appearance.fontFamily}>
        <option value="system">{$_('options.fontSystem')}</option>
        <option value="rounded">{$_('options.fontRounded')}</option>
        <option value="serif">{$_('options.fontSerif')}</option>
        <option value="monospace">{$_('options.fontMonospace')}</option>
      </select>
    </label>

    <h3>{$_('options.monitors')}</h3>
    <label class="option">
      <input type="checkbox" bind:checked={$options.monitors.editableLists}>
      {$_('options.editableLists')}
    </label>
    <!-- svelte-ignore a11y-label-has-associated-control -->
    <label class="option">
      <ColorPicker bind:value={$options.monitors.variableColor} />
      {$_('options.variableColor')}
    </label>
    <!-- svelte-ignore a11y-label-has-associated-control -->
    <label class="option">
      <ColorPicker bind:value={$options.monitors.listColor} />
      {$_('options.listColor')}
    </label>
  </div>
</Section>
{/if}

{#if $options.target !== 'switch'}
<Section
  accent="#4CBFE6"
  reset={() => {
    $customCursorIcon = null;
    resetOptions([
      'cursor',
      'chunks',
    ]);
  }}
>
  <div>
    <h2>{$_('options.interaction')}</h2>
    <div class="group">
      <label class="option">
        <input type="radio" name="cursor-type" bind:group={$options.cursor.type} value="auto">
        {$_('options.normalCursor')}
      </label>
      <label class="option">
        <input type="radio" name="cursor-type" bind:group={$options.cursor.type} value="none">
        {$_('options.noCursor')}
      </label>
      <label class="option">
        <input type="radio" name="cursor-type" bind:group={$options.cursor.type} value="custom">
        {$_('options.customCursor')}
      </label>
    </div>
    {#if $options.cursor.type === 'custom'}
      <div in:slide|self class="option">
        <div class="option-with-tooltip">
          <ImageInput bind:file={$customCursorIcon} previewSizes={[[32, 32], [16, 16]]} />
          <HelpTooltip icon="!" text={$_('options.cursorHelp')} />
        </div>
        <label class="option">
          {$_('options.cursorCenter')}
          <!-- X: and Y: intentionally not translated -->
          X: <input type="number" min="0" bind:value={$options.cursor.center.x}>
          Y: <input type="number" min="0" bind:value={$options.cursor.center.y}>
          <button
            on:click={automaticallyCenterCursor}
            disabled={!$customCursorIcon}
          >
            {$_('options.automaticallyCenter')}
          </button>
        </label>
      </div>
    {/if}

    <div class="group">
      <label class="option">
        <input type="checkbox" bind:checked={$options.chunks.pointerlock}>
        {$_('options.pointerlock')}
      </label>
      <a href="https://experiments.turbowarp.org/pointerlock/" target="_blank" rel="noopener noreferrer">
        {$_('options.pointerlockHelp')}
      </a>
    </div>

    <div class="group">
      <label class="option">
        <input type="checkbox" bind:checked={$options.chunks.gamepad}>
        {$_('options.gamepad')}
      </label>
      <a href="https://turbowarp.org/addons#gamepad" target="_blank" rel="noopener noreferrer">
        {$_('options.gamepadHelp')}
      </a>
    </div>
  </div>
</Section>
{/if}

{#if $options.target !== 'switch'}
<Section
  accent="#FF8C1A"
  reset={cloudVariables.length === 0 ? null : () => {
    resetOptions([
      'cloudVariables'
    ]);
  }}
>
  <div>
    <h2>
      {$_('options.cloudVariables')}
      {#if cloudVariables.length > 0}
        <HelpTooltip text={$_('options.implicitCloudHint').replace('{cloud}', '☁')} />
      {/if}
    </h2>

    {#if cloudVariables.length > 0}
      <div class="option-with-tooltip">
        <label class="option">
          {$_('options.mode')}
          <select bind:value={$options.cloudVariables.mode}>
            <option value="ws">{$_('options.cloudVariables-ws')}</option>
            <option value="local">{$_('options.cloudVariables-local')}</option>
            <option value="">{$_('options.cloudVariables-ignore')}</option>
            <option value="custom">{$_('options.cloudVariables-custom')}</option>
          </select>
        </label>
        <HelpTooltip text={$_(getCloudVariablesHelpKey($options.cloudVariables.mode))} />
      </div>

      {#if $options.cloudVariables.mode === "custom"}
        <div transition:fade|local>
          {#each cloudVariables as variable}
            <div class="option-with-tooltip">
              <label class="option">
                <select bind:value={$options.cloudVariables.custom[variable]}>
                  <option value="ws">{$_('options.cloudVariables-ws')}</option>
                  <option value="local">{$_('options.cloudVariables-local')}</option>
                  <option value="">{$_('options.cloudVariables-ignore')}</option>
                </select>
                {variable}
              </label>
              <HelpTooltip text={$_(getCloudVariablesHelpKey($options.cloudVariables.custom[variable]))} />
            </div>
          {/each}
        </div>
      {/if}

      {#if $options.cloudVariables.mode === 'ws' || $options.cloudVariables.mode === 'custom'}
        <div transition:fade|local>
          <label class="option">
            {$_('options.cloudVariablesHost')}
            <!-- Examples of valid values: -->
            <!-- wss://clouddata.turbowarp.org -->
            <!-- ws:localhost:8080 -->
            <input type="text" bind:value={$options.cloudVariables.cloudHost} pattern="wss?:.*">
          </label>
        </div>
      {/if}

      <div class="option">
        <label>
          <input type="checkbox" bind:checked={$options.cloudVariables.specialCloudBehaviors}>
          {$_('options.specialCloudBehaviors')}
        </label>
        <HelpTooltip text={$_('options.specialCloudBehaviorsHelp')} />
      </div>

      <div class="option">
        <label>
          <input type="checkbox" bind:checked={$options.cloudVariables.unsafeCloudBehaviors}>
          {$_('options.unsafeCloudBehaviors')}
        </label>
        <HelpTooltip icon="!" text={$_('options.unsafeCloudBehaviorsHelp')} />
      </div>
      {#if $options.cloudVariables.unsafeCloudBehaviors}
        <p class="warning">{$_('options.unsafeCloudBehaviorsWarning')}</p>
      {/if}
    {:else}
      <p>{$_('options.noCloudVariables')}</p>
    {/if}
  </div>
</Section>
{/if}

{#if $options.target !== 'switch'}
<Section
  accent="#FF6680"
  reset={() => {
    resetOptions([
      'compiler',
      'bakeExtensions',
      'custom',
      'projectId',
      'maxTextureDimension'
    ]);
  }}
>
  <div>
    <h2>
      {$_('options.advancedOptions')}
      <HelpTooltip icon="!" text={$_('options.advancedSummary')} />
    </h2>
    <details open={advancedOptionsInitiallyOpen}>
      <summary>{$_('options.advancedSettingsDisclosure')}</summary>

      <div class="option">
        <label>
          <input type="checkbox" bind:checked={$options.compiler.enabled}>
          {$_('options.enableCompiler')}
        </label>
        <HelpTooltip icon="!" text={$_('options.enableCompilerHelp')} />
      </div>
      <div class="option">
        <label>
          <input type="checkbox" bind:checked={$options.compiler.warpTimer}>
          {$_('options.warpTimer')}
        </label>
        <HelpTooltip icon="!" text={$_('options.warpTimerHelp')} />
      </div>

      <label class="option">
        <input type="checkbox" bind:checked={$options.bakeExtensions}>
        {$_('options.bakeExtensions')}
      </label>

      <label class="option">
        {$_('options.customCSS')}
        <textarea bind:value={$options.custom.css}></textarea>
      </label>
      <label class="option">
        {$_('options.customJS')}
        <textarea bind:value={$options.custom.js}></textarea>
      </label>

      <div class="option-with-tooltip">
        <label class="option">
          {$_('options.projectId')}
          <input type="text" bind:value={$options.projectId}>
        </label>
        <HelpTooltip text={$_('options.projectIdHelp')} />
      </div>

      <label class="option">
        <input type="checkbox" bind:checked={$options.packagedRuntime} />
        {$_('options.packagedRuntime')}
      </label>

      <label class="option">
        <input type="checkbox" checked={$options.maxTextureDimension !== defaultOptions.maxTextureDimension} on:change={(e) => {
          $options.maxTextureDimension = defaultOptions.maxTextureDimension * (e.target.checked ? 2 : 1);
        }} />
        {$_('options.maxTextureDimension')}
      </label>
    </details>
  </div>
</Section>
{/if}

<Section
  accent="#0FBD8C"
  reset={() => {
    resetOptions([
      'target'
    ])
  }}
>
  <div>
    <h2>{$_('options.environment')}</h2>

    <div class="group">
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="html">
        <img class="environment-icon" src={getEnvironmentIcon('html')} alt="" aria-hidden="true">
        {$_('options.html')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="zip">
        <img class="environment-icon" src={getEnvironmentIcon('zip')} alt="" aria-hidden="true">
        {$_('options.zip')}
      </label>
    </div>

    <div class="group">
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="electron-win32">
        <img class="environment-icon" src={getEnvironmentIcon('electron-win32')} alt="" aria-hidden="true">
        <img class="environment-icon platform-icon" src={getPlatformIcon('electron-win32')} alt="" aria-hidden="true">
        {$_('options.application-win32').replace('{type}', 'Electron')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="webview-mac">
        <img class="environment-icon" src={getEnvironmentIcon('webview-mac')} alt="" aria-hidden="true">
        {$_('options.application-mac').replace('{type}', 'WKWebView')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="electron-linux64">
        <img class="environment-icon" src={getEnvironmentIcon('electron-linux64')} alt="" aria-hidden="true">
        <img class="environment-icon platform-icon" src={getPlatformIcon('electron-linux64')} alt="" aria-hidden="true">
        {$_('options.application-linux64').replace('{type}', 'Electron')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$options.target} value="android">
        <img class="environment-icon" src={getEnvironmentIcon('android')} alt="" aria-hidden="true">
        {$_('options.android')}
      </label>
    </div>

    <details open={otherEnvironmentsInitiallyOpen}>
    <summary>
      {$_('options.otherEnvironments')}
      <HelpTooltip icon="!" text={$_('options.otherEnvironmentsHelp')} />
    </summary>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="zip-one-asset">
          <img class="environment-icon" src={getEnvironmentIcon('zip-one-asset')} alt="" aria-hidden="true">
          {$_('options.zip-one-asset')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="switch" disabled={projectData.project.type !== 'sb3'}>
          <img class="environment-icon" src={getEnvironmentIcon('switch')} alt="" aria-hidden="true">
          {$_('options.nintendoSwitch')}
          <HelpTooltip icon={projectData.project.type === 'sb3' ? '?' : '!'} text={$_('options.switchHelp')} />
        </label>
      </div>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="electron-win64">
          <img class="environment-icon" src={getEnvironmentIcon('electron-win64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-win64')} alt="" aria-hidden="true">
          {$_('options.application-win64').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="electron-win-arm">
          <img class="environment-icon" src={getEnvironmentIcon('electron-win-arm')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-win-arm')} alt="" aria-hidden="true">
          {$_('options.application-win-arm').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="electron-mac">
          <img class="environment-icon" src={getEnvironmentIcon('electron-mac')} alt="" aria-hidden="true">
          {$_('options.application-mac').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="electron-linux-arm32">
          <img class="environment-icon" src={getEnvironmentIcon('electron-linux-arm32')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-linux-arm32')} alt="" aria-hidden="true">
          {$_('options.application-linux-arm32').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="electron-linux-arm64">
          <img class="environment-icon" src={getEnvironmentIcon('electron-linux-arm64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-linux-arm64')} alt="" aria-hidden="true">
          {$_('options.application-linux-arm64').replace('{type}', 'Electron')}
        </label>  
      </div>

      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="nwjs-win32">
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-win32')} alt="" aria-hidden="true">
          {$_('options.application-win32').replace('{type}', 'NW.js')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="nwjs-win64">
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-win64')} alt="" aria-hidden="true">
          {$_('options.application-win64').replace('{type}', 'NW.js')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="nwjs-mac">
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-mac')} alt="" aria-hidden="true">
          {$_('options.application-mac').replace('{type}', 'NW.js')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="nwjs-linux-x64">
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-linux-x64')} alt="" aria-hidden="true">
          {$_('options.application-linux64').replace('{type}', 'NW.js')}
        </label>
      </div>

      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="tauri-win64">
          <img class="environment-icon" src={getEnvironmentIcon('tauri-win64')} alt="" aria-hidden="true">
          {$_('options.experimentalDesktop').replace('{type}', 'Tauri').replace('{platform}', 'Windows x64')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="tauri-linux64">
          <img class="environment-icon" src={getEnvironmentIcon('tauri-linux64')} alt="" aria-hidden="true">
          {$_('options.experimentalDesktop').replace('{type}', 'Tauri').replace('{platform}', 'Linux x64')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="neutralino-win64">
          <img class="environment-icon" src={getEnvironmentIcon('neutralino-win64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('neutralino-win64')} alt="" aria-hidden="true">
          {$_('options.experimentalExecutable').replace('{type}', 'Neutralinojs').replace('{platform}', 'Windows x64')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="neutralino-linux64">
          <img class="environment-icon" src={getEnvironmentIcon('neutralino-linux64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('neutralino-linux64')} alt="" aria-hidden="true">
          {$_('options.experimentalExecutable').replace('{type}', 'Neutralinojs').replace('{platform}', 'Linux x64')}
        </label>
      </div>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="react-win64">
          <img class="environment-icon" src={getEnvironmentIcon('react-win64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('react-win64')} alt="" aria-hidden="true">
          {$_('options.experimentalExecutable').replace('{type}', 'React').replace('{platform}', 'Windows x64')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$options.target} value="react-linux64">
          <img class="environment-icon" src={getEnvironmentIcon('react-linux64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('react-linux64')} alt="" aria-hidden="true">
          {$_('options.experimentalExecutable').replace('{type}', 'React').replace('{platform}', 'Linux x64')}
        </label>
      </div>
    </details>
  </div>
</Section>

{#if $options.target !== 'html'}
  <div in:fade|local>
    <Section
      accent="#FF661A"
      reset={$options.target.startsWith('zip') ? null : () => {
        if ($options.target === 'switch') {
          $icon = null;
          resetOptions([
            'app.windowTitle',
            'app.version',
            'app.author',
            'app.description'
          ]);
          return;
        }
        resetOptions([
          'app.packageName',
          'app.windowMode',
          'app.escapeBehavior',
          'app.backgroundThrottling'
        ]);
      }}
    >
      <div>
        {#if $options.target === 'switch'}
          <h2>{$_('options.switchAppSettings')}</h2>
          <label class="option">
            {$_('options.switchAppName')}
            <input type="text" bind:value={$options.app.windowTitle}>
          </label>
          <label class="option">
            {$_('options.switchAuthor')}
            <input type="text" bind:value={$options.app.author} placeholder="Dante Packager">
          </label>
          <label class="option">
            {$_('options.switchDescription')}
            <input type="text" bind:value={$options.app.description} maxlength="512" placeholder={$_('options.switchDescriptionPlaceholder')}>
          </label>
          <div class="option">
            {$_('options.switchAppIcon')}
            <ImageInput bind:file={$icon} previewSizes={[[256, 256], [64, 64]]} />
          </div>
          <label class="option">
            {$_('options.version')}
            <input type="text" class="version" bind:value={$options.app.version} pattern="\d+\.\d+\.\d+" placeholder="1.0.0" minlength="1">
          </label>
          {#if SWITCH_NRO_BUILD_URL}
            <p>{$_('options.switchOnlineBuildInfo')}</p>
          {:else}
            <p>{$_('options.switchBuildInfo')}</p>
            <pre><code>npm run switch -- "mi-juego.switch.zip"</code></pre>
          {/if}
        {:else if $options.target.startsWith('zip')}
          <h2>Zip</h2>
          <p>The zip environment is intended to be used for publishing to a website. Other uses such as sending your project to a friend over a chat app or email should use "Plain HTML" instead as zip will not work.</p>
        {:else}
          <h2>{$_('options.applicationSettings')}</h2>
          <div class="option-with-tooltip">
            <label class="option">
              {$_('options.packageName')}
              <input type="text" bind:value={$options.app.packageName} pattern="[\w \-]+" minlength="1">
            </label>
            <HelpTooltip text={$_('options.packageNameHelp')} />
          </div>

          <div class="option-with-tooltip">
            <label class="option">
              {$_('options.version')}
              <input type="text" class="version" bind:value={$options.app.version} pattern="\d+\.\d+\.\d+" placeholder="1.0.0" minlength="1">
            </label>
            <HelpTooltip icon="!" text={$_('options.versionHelp')} />
          </div>

          {#if $options.target.includes('electron')}
            <label class="option">
              {$_('options.initalWindowSize')}
              <select bind:value={$options.app.windowMode}>
                <option value="window">{$_('options.startWindow')}</option>
                <option value="maximize">{$_('options.startMaximized')}</option>
                <option value="fullscreen">{$_('options.startFullscreen')}</option>
              </select>
            </label>

            <label class="option">
              {$_('options.escapeBehavior')}
              <select bind:value={$options.app.escapeBehavior}>
                <option value="unfullscreen-only">{$_('options.unFullscreenOnly')}</option>
                <option value="exit-only">{$_('options.exitOnly')}</option>
                <option value="unfullscreen-or-exit">{$_('options.unFullscreenOrExit')}</option>
                <option value="nothing">{$_('options.doNothing')}</option>
              </select>
            </label>

            <label class="option">
              {$_('options.windowControls')}
              <select bind:value={$options.app.windowControls}>
                <option value="default">{$_('options.defaultControls')}</option>
                <option value="frameless">{$_('options.noControls')}</option>
              </select>
            </label>

            <label class="option">
              <input type="checkbox" bind:checked={$options.app.backgroundThrottling}>
              {$_('options.backgroundThrottling')}
            </label>
          {/if}

          <div class="warning">
            <div>Creating native applications for specific platforms is discouraged. In most cases, Plain HTML or Zip will have numerous advantages:</div>
            <ul>
              <li>Can be run directly from a website on any platform, even phones</li>
              <li>Users are significantly less likely to be suspicious of a virus</li>
              <li>Significantly smaller file size</li>
              <li>Can still be downloaded locally and run offline</li>
            </ul>
            <div>If you don't truly need to make a self-contained application for each platform (we understand there are some cases where this is necessary), we recommend you don't.</div>
          </div>

          {#if $options.target.includes('win')}
            <div>
              <h2>Windows</h2>
              <p>All Windows applications generated by this site are unsigned, so users will see SmartScreen warnings when they try to run it for the first time. They can bypass these warnings by pressing "More info" then "Run anyways".</p>
              <p>To change the icon of the executable file or create an installer program, download and run <a href="https://github.com/TurboWarp/packager-extras/releases">TurboWarp Packager Extras</a> and select the output of this website.</p>
            </div>
          {:else if $options.target.includes('mac')}
            <div>
              <h2>macOS</h2>
              <p>Due to Apple policy, packaging for their platforms is troublesome. You either have to:</p>
              <ul>
                <li>Instruct users to ignore scary Gatekeeper warnings by opening Finder > Navigating to the application > Right click > Open > Open. This website generates applications that require this workaround.</li>
                <li>Or pay Apple $100/year for a developer account to sign and notarize the app (very involved process; reach out in feedback for more information)</li>
              </ul>
            </div>
          {:else if $options.target.includes('linux')}
            <div>
              <h2>Linux</h2>
              <p>Linux support is still experimental.</p>
            </div>
          {:else if $options.target === 'android'}
            <div>
              <h2>Android</h2>
              <p>{$_('options.androidInfo')}</p>
              {#if ANDROID_APK_BUILD_URL}
                <p>{$_('options.androidOnlineBuildInfo')}</p>
              {:else}
                <p>{$_('options.androidBuildHelp')}</p>
                <pre><code>npm run android -- "{title}.capacitor.zip"</code></pre>
                <p>{$_('options.androidResult')}</p>
              {/if}
              <p>{$_('options.androidAppId').replace('{appId}', androidAppId)}</p>
              <p>{$_('options.androidVersionCode').replace('{code}', String(androidVersionCode))}</p>
            </div>
          {/if}

          {#if $options.target.includes('electron')}
            <div>
              <h2>Electron</h2>
              <p>The Electron environment works by embedding a copy of Chromium (the open source part of Google Chrome) along with your project, which means the app will be very large.</p>

              {#if $options.target.includes('win')}
                {#if $options.target.includes('32')}
                  <p>Note: You have selected the 32-bit or 64-bit mode. This maximizes device compatibility but limits the amount of memory the app can use. If you encounter crashes, try going into "Other environments" and using the 64-bit only mode instead.</p>
                {/if}
              {:else if $options.target.includes('mac')}
                <p>On macOS, the app will run natively on both Intel Silicon and Apple Silicon Macs.</p>
              {:else if $options.target.includes('linux')}
                <p>On Linux, the application can be started by running <code>start.sh</code></p>
              {/if}
            </div>
          {:else if $options.target.includes('nwjs')}
            <div>
              <h2>NW.js</h2>
              <p>The NW.js environment works by embedding a copy of Chromium (the open source part of Google Chrome) along with your project, which means the app will be very large.</p>
              <p>For further help and steps, see <a href="https://docs.nwjs.io/en/latest/For%20Users/Package%20and%20Distribute/#linux">NW.js Documentation</a>.</p>
              {#if $options.target.includes('mac')}
                <p>On macOS, the app will run using Rosetta on Apple Silicon Macs.</p>
              {/if}
            </div>
          {:else if $options.target.includes('webview-mac')}
            <div>
              <h2>WKWebView</h2>
              <p>WKWebView is the preferred way to package for macOS. It will be hundreds of MB smaller than the other macOS-specific environments and typically run the fastest.</p>
              <p>The app will run natively on both Intel and Apple silicon Macs running macOS 10.13 or later.</p>
              <p>Note that:</p>
              <ul>
                <li>Video sensing and loudness blocks will only work in macOS 12 or later.</li>
                <li>Pointer lock will not work.</li>
                <li>Extremely large projects might not work properly.</li>
              </ul>
              <p>Use the "Electron macOS Application" (inside Other environments) or "Plain HTML" environments instead if you encounter these issues.</p>
            </div>
          {/if}
        {/if}
      </div>
    </Section>
  </div>
{/if}

{#if projectData.project.analysis.usesSteamworks && $options.target !== 'switch'}
  <Section
    accent="#136C9F"
    reset={() => {
      resetOptions([
        'steamworks'
      ]);
    }}
  >
    <h2>{$_('options.steamworksExtension')}</h2>
    {#if ['electron-win64', 'electron-linux64', 'electron-mac'].includes($options.target)}
      <p>{$_('options.steamworksAvailable').replace('{n}', '480')}</p>
      <label class="option">
        {$_('options.steamworksAppId')}
        <input pattern="\d+" minlength="1" bind:value={$options.steamworks.appId}>
      </label>
      <label class="option">
        {$_('options.steamworksOnError')}
        <select bind:value={$options.steamworks.onError}>
          <option value="ignore">{$_('options.steamworksIgnore')}</option>
          <option value="warning">{$_('options.steamworksWarning')}</option>
          <option value="error">{$_('options.steamworksError')}</option>
        </select>
      </label>

      {#if $options.target === 'electron-mac'}
        <p class="warning">
          {$_('options.steamworksMacWarning')}
        </p>
      {/if}
    {:else}
      <p>{$_('options.steamworksUnavailable')}</p>
      <ul>
        <li>{$_('options.application-win64').replace('{type}', 'Electron')}</li>
        <li>
          {$_('options.application-mac').replace('{type}', 'Electron')}
          <br>
          {$_('options.steamworksMacWarning')}
        </li>
        <li>{$_('options.application-linux64').replace('{type}', 'Electron')}</li>
      </ul>
    {/if}

    <p>
      <a href="https://extensions.turbowarp.org/steamworks">{$_('options.steamworksDocumentation')}</a>
    </p>
  </Section>
{/if}

<Section>
  <DropArea on:drop={(e) => importOptionsFromDataTransfer(e.detail)}>
    <div class="buttons">
      <div class="button">
        <Button on:click={exportOptions} secondary text={$_('options.export')} />
      </div>
      <div class="button">
        <Button on:click={importOptions} secondary text={$_('options.import')} />
      </div>
      <div class="side-buttons">
        <Button on:click={resetAll} dangerous text={$_('options.resetAll')} />
      </div>
    </div>
  </DropArea>
</Section>

<Section>
  <div class="buttons">
    <div class="button">
      <Button on:click={pack} text={$_('options.package')} />
    </div>
    <div clas="button">
      <Button on:click={preview} secondary text={$_('options.preview')} />
    </div>
  </div>
</Section>

{#if result}
  <Downloads
    name={result ? result.filename : null}
    url={result ? result.url : null}
    blob={result ? result.blob : null}
  />
{:else if !$progress.visible}
  <Section caption>
    <p>{$_('options.downloadsWillAppearHere')}</p>
  </Section>
{/if}
