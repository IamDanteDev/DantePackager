<script>
  import {slide} from 'svelte/transition';
  import {_} from '../locales/index.js';
  import Section from './Section.svelte';
  import HelpTooltip from './HelpTooltip.svelte';
  import {environmentTarget, environmentChosen} from './environment-store.js';
  import androidIcon from './icons/android.png';
  import htmlIcon from './icons/html.png';
  import linuxIcon from './icons/linux.png';
  import macosIcon from './icons/macos.png';
  import nwjsIcon from './icons/nwjs.png';
  import switchIcon from './icons/nintendo-switch.png';
  import windowsIcon from './icons/windows.png';
  import pwaIcon from './icons/pwa.png';
  import electronLogo from './icons/ElectronLogo.png';
  import tauriLogo from './icons/TauriLogo.png';
  import neutralinoLogo from './icons/Neutralino.png';
  import reactLogo from './icons/ReactLogo.png';

  // projectType is 'sb2'/'sb3' once a project is loaded; null before that.
  export let projectType = null;
  export let noProject = false;

  const getEnvironmentIcon = (target) => {
    if (target === 'android') return androidIcon;
    if (target === 'switch') return switchIcon;
    if (target === 'pwa') return pwaIcon;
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

  const desktopFrameworks = [
    {id: 'electron', name: 'Electron', icon: electronLogo, experimental: false},
    {id: 'nwjs', name: 'NW.js', icon: nwjsIcon, experimental: false},
    {id: 'neutralino', name: 'Neutralinojs', icon: neutralinoLogo, experimental: true},
    {id: 'react', name: 'React', icon: reactLogo, experimental: true},
    {id: 'tauri', name: 'Tauri', icon: tauriLogo, experimental: true}
  ];
  const desktopPlatforms = [
    {id: 'win64', icon: windowsIcon, label: 'options.desktopWindows'},
    {id: 'linux64', icon: linuxIcon, label: 'options.desktopLinux'}
  ];
  const desktopTargets = {
    'electron-win64': {framework: 'electron', platform: 'win64'},
    'electron-linux64': {framework: 'electron', platform: 'linux64'},
    'nwjs-win64': {framework: 'nwjs', platform: 'win64'},
    'nwjs-linux-x64': {framework: 'nwjs', platform: 'linux64'},
    'neutralino-win64': {framework: 'neutralino', platform: 'win64'},
    'neutralino-linux64': {framework: 'neutralino', platform: 'linux64'},
    'react-win64': {framework: 'react', platform: 'win64'},
    'react-linux64': {framework: 'react', platform: 'linux64'},
    'tauri-win64': {framework: 'tauri', platform: 'win64'},
    'tauri-linux64': {framework: 'tauri', platform: 'linux64'}
  };
  const desktopTargetFor = (framework, platform) => (
    framework === 'nwjs' && platform === 'linux64' ? 'nwjs-linux-x64' : `${framework}-${platform}`
  );
  const parseDesktopTarget = (target) => desktopTargets[target] || null;

  $: desktopSelection = parseDesktopTarget($environmentTarget);
  let desktopPlatform = desktopSelection ? desktopSelection.platform : 'win64';
  $: if (desktopSelection) {
    desktopPlatform = desktopSelection.platform;
  }
  const selectDesktopPlatform = (platform) => {
    desktopPlatform = platform;
    const framework = desktopSelection ? desktopSelection.framework : 'electron';
    environmentTarget.set(desktopTargetFor(framework, platform));
  };
  const selectDesktopFramework = (framework) => {
    environmentTarget.set(desktopTargetFor(framework, desktopPlatform));
  };
  const desktopFrameworkLabel = (framework, platform) => {
    if (!framework.experimental) {
      const key = platform === 'win64' ? 'options.application-win64' : 'options.application-linux64';
      return $_(key).replace('{type}', framework.name);
    }
    const key = framework.id === 'tauri' ? 'options.experimentalDesktop' : 'options.experimentalExecutable';
    return $_(key)
      .replace('{type}', framework.name)
      .replace('{platform}', platform === 'win64' ? 'Windows x64' : 'Linux x64');
  };

  const otherEnvironmentsInitiallyOpen = ![
    'html',
    'zip',
    'pwa',
    'switch',
    'webview-mac',
    'electron-win64',
    'electron-linux64',
    'nwjs-win64',
    'nwjs-linux-x64',
    'neutralino-win64',
    'neutralino-linux64',
    'react-win64',
    'react-linux64',
    'tauri-win64',
    'tauri-linux64'
  ].includes($environmentTarget);
</script>

<style>
  .option {
    display: block;
    margin: 4px 0;
  }
  .group {
    margin: 12px 0;
  }
  .environment-category {
    margin: 16px 0 4px;
    font-size: 0.9em;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.75;
  }
  .environment-subcategory {
    margin: 12px 0 4px;
    font-size: 0.85em;
    opacity: 0.8;
  }
  .environment-notice {
    margin: 8px 0;
    padding: 8px;
    border-left: 3px solid #FFAB19;
    background: rgba(255, 171, 25, 0.12);
    font-size: 0.9em;
    line-height: 1.4;
  }
  :global([theme="dark"]) .environment-notice {
    background: rgba(255, 171, 25, 0.15);
  }
  .switch-warning {
    margin: 8px 0 4px;
    padding: 8px;
    border-left: 3px solid #b00020;
    background: rgba(176, 0, 32, 0.08);
    font-size: 0.85em;
    line-height: 1.4;
  }
  :global([theme="dark"]) .switch-warning {
    border-left-color: #ff8080;
    background: rgba(255, 128, 128, 0.08);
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
  .desktop-frameworks {
    margin-left: 24px;
    padding-left: 12px;
    border-left: 2px solid #0FBD8C;
  }
</style>

<Section
  accent="#0FBD8C"
  reset={noProject ? null : () => {
    environmentChosen.set(false);
    environmentTarget.set('html');
  }}
>
  <div on:change={() => environmentChosen.set(true)}>
    <h2>{$_('options.environment')}</h2>
    {#if noProject}
      <p class="environment-notice">{$_('select.loadToContinue')}</p>
    {/if}

    <h3 class="environment-category">{$_('options.environmentWeb')}</h3>
    <div class="group">
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="html" disabled={noProject}>
        <img class="environment-icon" src={getEnvironmentIcon('html')} alt="" aria-hidden="true">
        {$_('options.html')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="zip" disabled={noProject}>
        <img class="environment-icon" src={getEnvironmentIcon('zip')} alt="" aria-hidden="true">
        {$_('options.zip')}
      </label>
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="pwa" disabled={noProject}>
        <img class="environment-icon" src={getEnvironmentIcon('pwa')} alt="" aria-hidden="true">
        {$_('options.pwa')}
      </label>
    </div>

    <h3 class="environment-category">{$_('options.environmentDesktop')}</h3>
    <div class="group">
      {#each desktopPlatforms as platform (platform.id)}
        <div>
          <label class="option">
            <input type="radio" name="environment" checked={desktopSelection && desktopSelection.platform === platform.id} disabled={noProject} on:change={() => selectDesktopPlatform(platform.id)}>
            <img class="environment-icon" src={platform.icon} alt="" aria-hidden="true">
            {$_(platform.label)}
          </label>
          {#if desktopSelection && desktopSelection.platform === platform.id}
            <div class="desktop-frameworks" transition:slide|local>
              <p>{$_('options.desktopFramework')}</p>
              {#each desktopFrameworks as framework (framework.id)}
                <label class="option">
                  <input type="radio" name="desktop-framework" checked={desktopSelection.framework === framework.id} disabled={noProject} on:change={() => selectDesktopFramework(framework.id)}>
                  <img class="environment-icon" src={framework.icon} alt="" aria-hidden="true">
                  {desktopFrameworkLabel(framework, platform.id)}
                </label>
              {/each}
            </div>
          {/if}
        </div>
      {/each}
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="webview-mac" disabled={noProject}>
        <img class="environment-icon" src={getEnvironmentIcon('webview-mac')} alt="" aria-hidden="true">
        {$_('options.application-mac').replace('{type}', 'WKWebView')}
      </label>
    </div>

    <h3 class="environment-category">{$_('options.environmentMobile')}</h3>
    <div class="group">
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="android" disabled={noProject}>
        <img class="environment-icon" src={getEnvironmentIcon('android')} alt="" aria-hidden="true">
        {$_('options.android')}
      </label>
    </div>

    <h3 class="environment-category">{$_('options.environmentConsoles')}</h3>
    <div class="group">
      <label class="option">
        <input type="radio" name="environment" bind:group={$environmentTarget} value="switch" disabled={noProject || projectType !== 'sb3'}>
        <img class="environment-icon" src={getEnvironmentIcon('switch')} alt="" aria-hidden="true">
        {$_('options.nintendoSwitch')}
        <HelpTooltip icon={projectType === 'sb3' ? '?' : '!'} text={$_('options.switchHelp')} />
      </label>
      {#if $environmentTarget === 'switch'}
        <p class="switch-warning">{$_('options.switchLegalWarning')}</p>
      {/if}
    </div>

    <details open={otherEnvironmentsInitiallyOpen}>
    <summary>
      {$_('options.otherEnvironments')}
      <HelpTooltip icon="!" text={$_('options.otherEnvironmentsHelp')} />
    </summary>
      <h3 class="environment-subcategory">{$_('options.environmentSpecial')}</h3>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="zip-one-asset" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('zip-one-asset')} alt="" aria-hidden="true">
          {$_('options.zip-one-asset')}
        </label>
      </div>
      <h3 class="environment-subcategory">{$_('options.environmentElectronVariants')}</h3>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="electron-win32" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('electron-win32')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-win32')} alt="" aria-hidden="true">
          {$_('options.application-win32').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="electron-win-arm" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('electron-win-arm')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-win-arm')} alt="" aria-hidden="true">
          {$_('options.application-win-arm').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="electron-mac" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('electron-mac')} alt="" aria-hidden="true">
          {$_('options.application-mac').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="electron-linux-arm32" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('electron-linux-arm32')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-linux-arm32')} alt="" aria-hidden="true">
          {$_('options.application-linux-arm32').replace('{type}', 'Electron')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="electron-linux-arm64" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('electron-linux-arm64')} alt="" aria-hidden="true">
          <img class="environment-icon platform-icon" src={getPlatformIcon('electron-linux-arm64')} alt="" aria-hidden="true">
          {$_('options.application-linux-arm64').replace('{type}', 'Electron')}
        </label>
      </div>

      <h3 class="environment-subcategory">{$_('options.environmentNwjsVariants')}</h3>
      <div class="group">
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="nwjs-win32" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-win32')} alt="" aria-hidden="true">
          {$_('options.application-win32').replace('{type}', 'NW.js')}
        </label>
        <label class="option">
          <input type="radio" name="environment" bind:group={$environmentTarget} value="nwjs-mac" disabled={noProject}>
          <img class="environment-icon" src={getEnvironmentIcon('nwjs-mac')} alt="" aria-hidden="true">
          {$_('options.application-mac').replace('{type}', 'NW.js')}
        </label>
      </div>

    </details>
  </div>
</Section>
