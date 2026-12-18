<p align="center">
  <img src="static/DantePackagerLogo.svg" alt="Dante Packager logo" width="560">
</p>

<p align="center">
  Turn Scratch projects into shareable websites, archives, Android apps, and desktop applications.
</p>

<p align="center">
  <a href="https://iamdantedev.github.io/DantePackager/"><img src="https://img.shields.io/badge/Launch%20Packager-Open%20the%20app-5b5bd6?style=for-the-badge" alt="Launch Packager"></a>
  <a href="https://github.com/IamDanteDev/DantePackager/releases"><img src="https://img.shields.io/badge/Releases-Download-25292e?style=for-the-badge&logo=github" alt="GitHub releases"></a>
</p>

<p align="center">
  <strong>🌐 Language:</strong>
  <a href="readme/README.md">Español</a> ·
  <a href="readme/README.pt.md">Português</a> ·
  <a href="README.md">English</a> ·
  <a href="readme/README.it.md">Italiano</a> ·
  <a href="readme/README.zh.md">简体中文</a> ·
  <a href="readme/README.ja.md">日本語</a>
</p>

<h2 align="center">Technical documentation</h2>

<p align="center">
  <a href="node-api-docs/README.md"><img src="https://img.shields.io/badge/Node.js%20API-Read%20the%20guide-43853d?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js API documentation"></a>
  <a href="scaffolding-api-docs/README.md"><img src="https://img.shields.io/badge/Scaffolding%20API-Read%20the%20guide-6c47b8?style=for-the-badge" alt="Scaffolding API documentation"></a>
  <a href="#android-apk"><img src="https://img.shields.io/badge/Android%20APK-Build%20guide-3ddc84?style=for-the-badge&logo=android&logoColor=white" alt="Android APK build guide"></a>
</p>

<hr>

## Development

Install dependencies:

```
npm ci
```

Start in development mode:

```
npm start
```

Then visit http://localhost:8947. Manually refresh to see changes.

Packaged projects generated while in development mode should not be distributed. Instead, you should run a production build to significantly reduce file size of both the website and the packager.

```
npm run build-prod
```

Output will be located in the `dist` folder.

The general layout of `src` is:

 - packager: The code that downloads and packages projects.
 - p4: The Svelte website for the packager. "p4" is the name that the packager uses internally to refer to itself.
 - scaffolding: A minimal Scratch project player. Handles most of the boring details of running Scratch projects like handling mouse inputs.
 - common: Some files used by both scaffolding and the packager.
 - addons: Optional addons such as gamepad support or pointerlock.
 - locales: Translations. en.json contains the original English messages. The other languages are translated by volunteers and imported by an automated script. ([you can help](https://docs.turbowarp.org/translate))
 - build: Various build-time scripts such as webpack plugins and loaders.

## Tips for forks

We strive to make the packager easy to fork, even for mods that aren't based on TurboWarp. Reading this section, at least the first half, should make it much easier to do so.

### Packages

If you want to change the scratch-vm/scratch-render/scratch-audio/scratch-storage/etc. used, this is simple:

 - `npm install` or `npm link` your package. The package name does not matter.
 - Update src/scaffolding/scratch-libraries.js to import the packages with the name you have. (some of our packages are prefixed with `@turbowarp/` while others are still just `scratch-vm` -- just make sure they match yours)

Then just rebuild. You can even install a vanilla scratch-vm and all core functionality will still work (but optional features such as interpolation, high quality pen, stage size, etc. may not work)

Note that npm is a very buggy piece of software and our dependency tree is very large. Occasionally you might get errors about missing dependencies, which should go away if you run `npm install`.

### Deployment

The packager is deployed as a simple static website. You can host it anywhere by just copying the `dist` folder after a build.

We use GitHub Actions and GitHub Pages to manage our deployment. If you want to do this too:

 - Fork the repository on GitHub and push your changes.
 - Go to your fork's settings on GitHub and enable GitHub Pages with the source set to GitHub Actions.
 - Go to the "Actions" tab and enable GitHub Actions if it isn't already enabled.
 - Push commits to the "master" branch.
 - In a few minutes, your site will automatically be built and deployed to GitHub Pages.

### Branding

We ask that you at least take a moment to rename the website by editting `src/packager/brand.js` with your own app name, links, etc.

### Large files

Large files such as NW.js, Electron, and WKWebView executables are stored on an external server outside of this repository. While we aren't actively removing old files (the server still serves files unused since November 2020), we can't promise they will exist forever. The packager uses a secure checksum to validate these downloads. Forks are free to use our servers, but it's easy to setup your own if you'd prefer (it's just a static file server; see `src/packager/large-assets.js` for more information).

### Service worker

Set the environment variable `ENABLE_SERVICE_WORKER` to `1` to enable service worker for offline support (experimental, not 100% reliable). This is not recommended in development. Our GitHub Actions deploy script uses this by default.

## Standalone builds

The packager supports generating "standalone builds" that are single HTML files containing the entire packager. Large files such as Electron binaries will still be downloaded from a remote server as needed. You can download prebuilt standalone builds from [Dante Packager releases](https://github.com/IamDanteDev/DantePackager/releases). These can be useful if our website is blocked or you don't have a reliable internet connection. Note that standalone builds do not contain an update checker, so do check on your own occasionally.

To make a production standalone build locally:

```
npm run build-standalone-prod
```

The build outputs to `dist/standalone.html`.

## Environments and how each one is built

Every environment produces its output entirely in the browser; the steps below
describe what happens under the hood and, where applicable, how to build the
same artifact outside the website.

### Plain HTML and Zip

No native toolchain involved. The packager bundles the project with the
scaffolding runtime into a single `index.html` (Plain HTML) or a zip archive
(Zip). Both are ready to use as soon as the download finishes.

### Electron and NW.js

The website downloads the generic prebuilt runtime for the selected platform
from the asset server listed in `src/packager/large-assets.js` (verified with
SHA-256), injects the packaged web app into the runtime's resources directory,
applies the app icon, and repacks everything into a zip. No compilation
happens locally or remotely; the result is a portable app folder.

### Neutralinojs and React (experimental executables)

Both targets reuse the generic Neutralinojs host binary (downloaded and
SHA-256-verified like the Electron runtimes) and pack the web app into a
`resources.neu` ASAR archive generated in the browser:

- Neutralino: `neutralino.config.json` plus the packaged web app go into the
  archive; the host binary is renamed to the app name.
- React: the same host, but the archive contains a React loader (with bundled
  React UMD files) that reads the project from `project/` inside the archive.
  React is the host UI; the Scratch project runs as a web document.

The download is a zip with the executable, `resources.neu`, a README and the
license files. Unzip and run the executable next to `resources.neu`. Runtime
requirements: Microsoft Edge WebView2 on Windows, or `libwebkit2gtk-4.0-37` /
`libwebkit2gtk-4.1-0` on Linux.

### Tauri (experimental bundle)

Tauri has no generic redistributable shell: its configuration is compiled into
the binary. This environment therefore produces a project bundle with `www/`
and build instructions; compiling the native app requires the Rust toolchain
and the Tauri CLI on a machine of the target platform.

### Android (APK)

The "Android application (APK project)" environment packages the project into a
Capacitor project: `www/` holds the same web app as the "Zip" environment,
`capacitor.config.json` holds the app name and application ID, and
`android-project.json` holds the metadata that the build script applies. The app
name, version, application ID and launcher icon come from the options in the UI.

The website can download `<name>.capacitor.zip` for a local build, or build the APK
online when the optional GitHub Actions relay is configured. Without that relay,
compile the bundle into an installable APK with Node.js:

```
npm run android -- "My Game.capacitor.zip"
```

The script accepts the Capacitor bundle, a plain HTML file from the "Plain HTML"
environment, a zip from the "Zip" environment, or a directory containing
`index.html`. It installs Capacitor in a work directory, runs `cap add android` and
`cap sync android`, applies the app name, version, application ID and launcher
icons, and runs `gradlew assembleDebug`. The path of the generated APK is printed at
the end.

Requirements:

- Node.js 24 or newer (Capacitor 9 requires it).
- A JDK on `PATH`. Capacitor recommends JDK 21; its Gradle wrapper requires JDK 17 or newer.
- The Android SDK with `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) pointing to it, and the
  `platforms` and `build-tools` packages for the `compileSdk` that Capacitor uses
  installed. See the Android command line tools documentation:
  https://developer.android.com/studio#command-line-tools-only

Useful flags: `--prepare-only` stops after the native project is generated (works
without the Android SDK), `--title`, `--version`, `--app-id`, `--version-code`,
`--icon` and `--out` override the metadata, and `--release` with `--keystore`,
`--keystore-password` and `--key-alias` signs a release APK. Run
`npm run android -- --help` for the complete list.

For the optional online build, see the
[Cloudflare Workers and KV relay setup](tools/android/relay/README.md).

### Nintendo Switch homebrew (NRO)

Choose the Nintendo Switch (Homebrew) environment for an SB3 project. When the
online build relay is configured, Package builds and downloads the finished
`.nro`. Otherwise, it downloads a `.switch.zip` bundle containing the project,
app name, version, optional Homebrew Menu icon, and the controller mapping
(`project.sb3.json`). The bundled project starts directly without the
ScratchEverywhere menu or loading screen. There is no separate application ID
in this NRO format.

To compile a downloaded bundle locally from a Dante Packager checkout:

```
npm run switch -- "My Game.switch.zip"
```

The script downloads ScratchEverywhere 1.3, patches it so embedded projects
also read the controller mapping file, embeds the project and mapping into the
romfs, and builds the `.nro` with CMake. It uses a configured DevkitPro Switch
toolchain when available, otherwise Docker or Podman (the `devkitpro/devkita64`
container image). Git is required for downloading the source; a full first
build downloads dependencies and may take some time. The controller mapping is
edited in the website with the on-screen controller editor (WASD and Retro
presets, fully customizable); see [Switch controller mapping](readme/switch-controller-mapping.md)
for the button conventions, the Scratch key set, and the runtime's swapped
trigger names. Use `npm run switch -- --help` for the output and build-method
options.

### WKWebView (macOS)

The macOS environment uses the same web-app packaging as the other desktop
targets but wraps it with a minimal WKWebView application shell. The shell is a
fixed template downloaded as a large asset and filled with the packaged files;
no Xcode build is required.

## Node.js module and API

See [node-api-docs/README.md](node-api-docs/README.md) for Node.js API documentation.

To build the Node.js module locally:

```
npm run build-node-prod
```

## License

<!-- Make sure to also update COPYRIGHT_NOTICE in src/packager/brand.js -->

Copyright (C) 2021-2024 Thomas Weber

This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
