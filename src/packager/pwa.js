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
    ctx.drawImage(image, 0, 0, size, size);
    const resizedBlob = await canvasToBlob(canvas);
    const buffer = await resizedBlob.arrayBuffer();
    return buffer;
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const getPWAMetadata = (options) => {
  const pwaConfig = options.pwa || {};
  // PWA config takes precedence; falls back to app/HTML config when empty.
  const appName = String(pwaConfig.name || options.app.windowTitle || '').trim() || APP_NAME;
  const description = String(pwaConfig.description || options.app.description || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 512);
  const themeColor = pwaConfig.themeColor ||
    (options.appearance && options.appearance.accent) ||
    '#4c97ff';
  return {
    appName,
    description,
    themeColor,
    outputName: slugify(appName),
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
    background_color: '#ffffff',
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

export const generatePWAServiceWorker = () => {
  // Cache-first service worker for the app shell.
  const CACHE_NAME = 'pwa-app-shell-v1';
  const APP_SHELL = [
    './',
    './index.html',
    './script.js',
    `./${PWA_MANIFEST_FILE}`,
    `./${PWA_ICON_192}`,
    `./${PWA_ICON_512}`
  ];

  return `// Service worker for ${APP_NAME} PWA build
const CACHE_NAME = '${CACHE_NAME}';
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
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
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