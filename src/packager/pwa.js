import {APP_NAME} from './brand.js';

export const PWA_MANIFEST_FILE = 'manifest.json';
export const PWA_SW_FILE = 'sw.js';
export const PWA_ICON_192 = 'icon-192.png';
export const PWA_ICON_512 = 'icon-512.png';

const slugify = (value) => value
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48)
  .replace(/-+$/g, '') || 'scratch-project';

const canvasToBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Could not create icon blob'));
  }, 'image/png');
});

/**
 * Resize an icon ArrayBuffer (PNG) to the given size using a canvas.
 * Preserves aspect ratio and pads with transparency (no deformation).
 * Returns a Promise<ArrayBuffer> of the resized PNG.
 */
export const resizeIcon = async (iconBuffer, size) => {
  const blob = new Blob([iconBuffer], {type: 'image/png'});
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not load icon for resizing'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Cannot get canvas rendering context for PWA icon');
    }
    const scale = Math.min(size / image.width, size / image.height);
    const drawWidth = Math.round(image.width * scale);
    const drawHeight = Math.round(image.height * scale);
    const offsetX = Math.round((size - drawWidth) / 2);
    const offsetY = Math.round((size - drawHeight) / 2);
    ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight);
    const resizedBlob = await canvasToBlob(canvas);
    const buffer = await resizedBlob.arrayBuffer();
    return buffer;
  } finally {
    URL.revokeObjectURL(url);
  }
};

const cleanText = (value) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();

const stableId = (value) => {
  const input = String(value || '');
  // FNV-1a 32-bit; stable across runs and environments.
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const getPWAMetadata = (options) => {
  const pwaConfig = options.pwa || {};
  // PWA config takes precedence; falls back to app/HTML config when empty.
  // Trim before fallback so whitespace-only values don't block the fallback.
  const appName = cleanText(pwaConfig.name) || cleanText(options.app.windowTitle) || APP_NAME;
  const description = (cleanText(pwaConfig.description) || cleanText(options.app.description)).slice(0, 512);
  const themeColor = cleanText(pwaConfig.themeColor) ||
    (options.appearance && cleanText(options.appearance.accent)) ||
    '#4c97ff';
  const backgroundColor = (options.appearance && cleanText(options.appearance.background)) || '#ffffff';
  const outputName = slugify(appName);
  // Stable hash of the original project identifier (not normalized name) to avoid collisions from
  // slugify collapsing different/empty IDs. Prefix is keyed by project to clean old caches on rename.
  const projectKey = stableId(options.projectId || '');
  const cachePrefix = `dante-pwa-${projectKey}-`;
  return {
    appName,
    description,
    themeColor,
    backgroundColor,
    outputName,
    // Unique per-app cache name; prefix scopes deletion to old caches of this same PWA build only.
    cacheName: `${cachePrefix}v1`,
    cachePrefix,
    hasCustomIcon: Boolean(pwaConfig.icon) || Boolean(options.app.icon)
  };
};

export const generatePWAManifest = (metadata) => {
  const manifest = {
    name: metadata.appName,
    short_name: metadata.appName.slice(0, 30),
    description: metadata.description,
    start_url: '.',
    display: 'standalone',
    background_color: metadata.backgroundColor,
    theme_color: metadata.themeColor,
    icons: [
      {
        src: PWA_ICON_192,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any'
      },
      {
        src: PWA_ICON_512,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any'
      }
    ]
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
};

export const generatePWAServiceWorker = (metadata) => {
  // Cache-first service worker for the app shell.
  // Cache name is unique per app; activation only deletes old caches belonging to this same app.
  const CACHE_NAME = metadata.cacheName;
  const CACHE_PREFIX = metadata.cachePrefix || `dante-pwa-${metadata.outputName}-`;
  const APP_SHELL = [
    './',
    './index.html',
    './script.js',
    `./${PWA_MANIFEST_FILE}`,
    `./${PWA_ICON_192}`,
    `./${PWA_ICON_512}`
  ];

  return `// Service worker for ${APP_NAME} PWA build
const CACHE_NAME = ${JSON.stringify(CACHE_NAME)};
const CACHE_PREFIX = ${JSON.stringify(CACHE_PREFIX)};
const APP_SHELL = ${JSON.stringify(APP_SHELL, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // Cache successful same-origin GET responses for offline use.
        if (response.ok && event.request.url.startsWith(self.location.origin)) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => {
        // Offline fallback for navigation requests.
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
`;
};