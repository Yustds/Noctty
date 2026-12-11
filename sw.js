// ==========================================
// Noctty · Service Worker (offline completo, sin servidor)
// ==========================================
// Estrategia:
//  - Precarga de todo el "app shell" y las librerías locales al instalar.
//  - Archivos de la app (HTML/JS/CSS): red primero con respaldo en caché, para que
//    cada deploy en GitHub Pages llegue al usuario sin tener que cambiar versiones.
//  - Librerías y fuentes de vendor/ e íconos: caché primero (no cambian).
// Sube CACHE_VERSION cuando agregues o renombres archivos de la lista PRECACHE.

const CACHE_VERSION = 'noctty-v2.0.0';
const NETWORK_TIMEOUT_MS = 3500;

const PRECACHE = [
    './',
    './index.html',
    './manifest.json',
    './css/styles.css',
    './js/main.js',
    './js/store.js',
    './js/auth.js',
    './js/crypto.js',
    './js/ui.js',
    './js/icons.js',
    './js/images.js',
    './js/templates.js',
    './js/dashboard.js',
    './js/search.js',
    './js/settings.js',
    './js/editor/editor.js',
    './js/editor/blocks.js',
    './js/editor/sanitize.js',
    './js/editor/slash.js',
    './js/editor/toolbar.js',
    './js/editor/image-editor.js',
    './js/editor/export-pdf.js',
    './icons/favicon.svg',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/maskable-512.png',
    './icons/apple-touch-icon.png',
    './vendor/inter/inter-latin-wght-normal.woff2',
    './vendor/inter/inter-latin-ext-wght-normal.woff2',
    './vendor/hljs/highlight.min.js',
    './vendor/html2pdf/html2pdf.bundle.min.js',
    './vendor/katex/katex.min.js',
    './vendor/katex/katex.min.css',
    './vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
    './vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
    './vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Main-Bold.woff2',
    './vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
    './vendor/katex/fonts/KaTeX_Main-Italic.woff2',
    './vendor/katex/fonts/KaTeX_Main-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
    './vendor/katex/fonts/KaTeX_Math-Italic.woff2',
    './vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
    './vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
    './vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Script-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
    './vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2'
];

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_VERSION);
        // cache: 'reload' evita que la caché HTTP del navegador sirva versiones viejas.
        await Promise.all(PRECACHE.map(async url => {
            try {
                const res = await fetch(new Request(url, { cache: 'reload' }));
                if (res.ok) await cache.put(url, res);
            } catch (_) { /* un archivo opcional no debe romper la instalación */ }
        }));
        // Primera instalación: activar de inmediato. Actualizaciones: esperar al usuario.
        if (!self.registration.active) await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k.startsWith('noctty-') && k !== CACHE_VERSION).map(k => caches.delete(k)));
        await self.clients.claim();
    })());
});

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isImmutable(url) {
    return url.pathname.includes('/vendor/') || url.pathname.includes('/icons/');
}

async function cacheFirst(request) {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
}

async function networkFirst(request, fallbackUrl) {
    const cache = await caches.open(CACHE_VERSION);
    try {
        const res = await Promise.race([
            fetch(request),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS))
        ]);
        if (res && res.ok) {
            cache.put(fallbackUrl || request, res.clone());
            return res;
        }
        throw new Error('bad response');
    } catch (_) {
        const cached = await cache.match(fallbackUrl || request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate') {
            const shell = await cache.match('./index.html');
            if (shell) return shell;
        }
        return new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // YouTube y otros orígenes: directo a la red
    if (request.mode === 'navigate') {
        event.respondWith(networkFirst(request, './index.html'));
        return;
    }
    event.respondWith(isImmutable(url) ? cacheFirst(request) : networkFirst(request));
});
