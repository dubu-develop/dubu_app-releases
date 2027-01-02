// Dubu service worker (web-pwa P3). tool/web/postbuild.dart fills the two
// placeholders and writes the result as sw.js; this template is removed from
// the build. Rules:
// - Install precaches every listed file of THIS build into its own cache,
//   fetched as `<path>?v=<build>` with no-store and its sha256 integrity.
//   Any failure fails the install and the previous worker stays; a cache
//   of this build that existed before the install is kept.
// - No skipWaiting except on the SKIP_WAITING message from the page.
// - Activate deletes the caches of other builds.
// - Fetch: navigations get the cached index.html; precached paths are
//   cache-first matched by pathname (query ignored); everything else,
//   including app-version.json, goes to the network and is never cached.
//   Only GET is handled; user data is never cached.
// - The emoji fallback font (fonts-fallback/, same origin, not precached:
//   the engine loads a chunk only when an emoji needs it) is cached on its
//   first successful load in FONT_CACHE, which every build keeps; a failed
//   cache write (storage full) still returns the fetched font. Activate
//   deletes font caches of other font versions only.
"use strict";

const BUILD = 1280;
const FILES = [["assets/AssetManifest.bin","sha256-tlSNshqaerADyYjAyDgKyrzVlXcyAH+zYznRBHVv2w0="],["assets/AssetManifest.bin.json","sha256-90ngUcRlBS91A80N7JI7QnA7urtftDe8zNwsPLU/wbk="],["assets/FontManifest.json","sha256-xbyJ//olphBt6AEz216qWgotLsuo12U0m2flZJc2JS8="],["assets/NOTICES","sha256-lVzH/2Zq8uMnDOJAuR0x1o6ammUST3XzaSD9FdMmaxo="],["assets/assets/trivia/questions.json","sha256-TEklB1xl1XhZ3+gErbSJa8/uvSxhmzkL/dCWEhBqDHs="],["assets/fonts/MaterialIcons-Regular.otf","sha256-XZd4TjI9jntGOssGXzcCQ+/W+vyXWTR9nuFmV8smOJ8="],["assets/fonts/fallback/Roboto-Regular.ttf","sha256-eehRQEZX2sIQaz0irSVtR4JKmldlRY7bcskQKkWBbZU="],["assets/packages/cupertino_icons/assets/CupertinoIcons.ttf","sha256-PZDDcKpM8A3FfuK5AvZlIUfA+B4D5IPfWEqcCLFofJ0="],["assets/shaders/ink_sparkle.frag","sha256-LcpauT1Owp6WP5lvORYyC6YIJelTffsUmmgAjHoWsCY="],["assets/shaders/stretch_effect.frag","sha256-q0EvB6W5tQtnqIWyTb4Wkpc4rihjBAfWSQySTK8KMiA="],["canvaskit-1280/canvaskit.js","sha256-u1WfYIDH0xKsKpErSr7J9o/z0wItSmA8d5a5sxRgZCs="],["canvaskit-1280/canvaskit.wasm","sha256-++1RekPoJFJAREZoPwDy6HbYNa7YRBBpV1nme2uwHNM="],["canvaskit-1280/chromium/canvaskit.js","sha256-YBixK9jtN+aVLu5y1Zwc961wfM23SgpFGQAQ937dkGg="],["canvaskit-1280/chromium/canvaskit.wasm","sha256-ro/x2FgUD3sTAM7T+on7jJ3OCkAKD08eEfbc+zMV/c8="],["drift_worker.js","sha256-MK1X2nzOTgRcWcslmEQmkTyy8IFOvQ2y8sPygEGJdfA="],["evolt_worker.js","sha256-4hNPmk8UTxexg8a0opfsMNGE80lFVnKkeXIAOM86hFA="],["favicon.png","sha256-S7n/y6NUfv7rClFeuuwDtjCx0cUuSDDOIo7jjaGARLo="],["flutter_bootstrap.js","sha256-yIcpXOeMgjx+TLULtRzsvcN4gq/twSNUXELrshcdrBY="],["icons/Icon-192.png","sha256-i1OVR+v34FWjvyvbqBBg97ptHp0izAL4deVQLCg4O2M="],["icons/Icon-512.png","sha256-dDRgib7k8r2KhdAeNZFk+BZVSSa4e0zJNcSrQECTaDA="],["icons/Icon-maskable-512.png","sha256-tSH0YRVKs9E4EOyt0avVwlbvtd/KEGmlwZypaoUiUuY="],["icons/apple-touch-icon.png","sha256-iZpo5ecEr5OiD0ImuI3uRj+dGd+HuKQm9j9dZHDgT4k="],["index.html","sha256-vVoILd54CTuGSc+TVUCYzlH4K4WjquaCl/h/mzNcvDc="],["main.dart.js","sha256-fu5qfYZ/CjCnOMPBB8lS6iKFN35p3DFVC07uabZuYXY="],["manifest.json","sha256-RA6Wi3lR8ME7fspdAglS0Y6f/isl4fJO2+npz7aAnxc="],["sqlite3.wasm","sha256-E9PxHQWzm6BhinEV+0FkCl1ItjAPXT8yX1VLQr1miKQ="]];
const PREFIX = "dubu-shell-";
const CACHE = PREFIX + BUILD;
const FONT_PREFIX = "dubu-fonts-";
const FONT_CACHE = FONT_PREFIX + "v32";
const SCOPE = new URL(self.registration.scope);
const KEYS = new Set(FILES.map((f) => new URL(f[0], SCOPE).pathname));
const INDEX = new URL("index.html", SCOPE).pathname;
const FONTS = new URL("fonts-fallback/", SCOPE).pathname;

function keyOf(pathname) {
  return new URL(pathname, SCOPE.origin).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // A cache of this build may already exist: the active worker's, when
      // a rollback reinstalls the running build. A failure keeps it.
      const existed = await caches.has(CACHE);
      const cache = await caches.open(CACHE);
      try {
        await Promise.all(
          FILES.map(async ([path, integrity]) => {
            const url = new URL(path, SCOPE);
            url.search = "v=" + BUILD;
            const res = await fetch(url.href, { cache: "no-store", integrity });
            if (!res.ok) throw new Error("precache " + path + ": " + res.status);
            await cache.put(keyOf(new URL(path, SCOPE).pathname), res);
          }),
        );
      } catch (e) {
        if (!existed) await caches.delete(CACHE);
        throw e;
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
        if (name.startsWith(FONT_PREFIX) && name !== FONT_CACHE) await caches.delete(name);
      }
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(fromCache(INDEX, req));
    return;
  }
  if (KEYS.has(url.pathname)) {
    event.respondWith(fromCache(url.pathname, req));
  } else if (url.pathname.startsWith(FONTS) && url.pathname.endsWith(".woff2")) {
    event.respondWith(fontFromCache(url.pathname, req));
  }
});

async function fontFromCache(pathname, req) {
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(keyOf(pathname));
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    try {
      await cache.put(keyOf(pathname), res.clone());
    } catch (e) {
      // Storage full: the font still loads, the next load tries again.
    }
  }
  return res;
}

async function fromCache(pathname, req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(keyOf(pathname));
  return hit || fetch(req);
}
