/* PALEOKLICK · private Fassung. Wird von tools/privat-online.mjs erzeugt, Stand 69268f8d97c6c4bdb5ce5225f5eed0c3.
   Auf dem Server und im Speicher des Geräts liegt alles verschlüsselt. Entschlüsselt wird erst hier, mit dem Schlüssel, den die Passwortseite ablegt. */
const LAGER = 'paleoklick-privat',
  VERZEICHNIS = 'd/69268f8d97c6c4bdb5ce5225f5eed0c3';
const wurzel = new URL('./', location.href),
  MERKER = new URL('__alles__', wurzel).href,
  adresse = n => new URL(n, wurzel).href;
const pfadVon = url => decodeURIComponent(url.pathname.slice(wurzel.pathname.length)) || 'index.html';
const TYP = { js: 'text/javascript', html: 'text/html; charset=utf-8', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', glb: 'model/gltf-binary', wasm: 'application/wasm' };
let merk; // {schluessel, D}
const ausDb = () =>
  new Promise(ok => {
    const q = indexedDB.open('paleoklick-tor', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('s');
    q.onerror = () => ok();
    q.onsuccess = () => {
      const g = q.result.transaction('s').objectStore('s').get('k');
      g.onsuccess = () => (q.result.close(), ok(g.result));
      g.onerror = () => (q.result.close(), ok());
    };
  });
const oeffne = async (schluessel, b, name) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: new TextEncoder().encode(name) }, schluessel, b.slice(12));
// Wackelt das Netz, versucht es die Datei bis zu dreimal
async function netz(adresse) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(new Request(adresse, { cache: 'no-cache' }));
      if (res.status === 200) return res;
      throw Error(`${res.status} ${adresse}`);
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise(ok => setTimeout(ok, 400 * 2 ** i));
    }
  }
}
// streng: Beim Speichern für offline muss jede Datei wirklich liegen. Sonst zählt nur, dass die App sie bekommt, auch bei vollem Speicher
async function hole(c, n, streng) {
  const res = await netz(adresse(n)),
    legt = c.put(adresse(n), res.clone());
  streng ? await legt : legt.catch(() => {});
  return res;
}
async function offen() {
  if (merk) return merk;
  const schluessel = await ausDb();
  if (!schluessel) return null;
  try {
    const c = await caches.open(LAGER),
      r = (await c.match(adresse(VERZEICHNIS))) || (await hole(c, VERZEICHNIS)),
      j = JSON.parse(new TextDecoder().decode(await oeffne(schluessel, await r.arrayBuffer(), 'verzeichnis')));
    return (merk = { schluessel, ...j });
  } catch {
    return null; // anderes Passwort oder kein Netz
  }
}
async function speichere(c, namen, melde) {
  const da = new Set((await c.keys()).map(r => r.url)),
    rest = namen.filter(n => !da.has(adresse(n))),
    gesamt = namen.length;
  let fertig = gesamt - rest.length;
  melde?.(fertig, gesamt);
  const arbeiter = async () => {
    while (rest.length) {
      await hole(c, rest.shift(), true);
      melde?.(++fertig, gesamt);
    }
  };
  await Promise.all(Array.from({ length: 6 }, arbeiter));
}
self.addEventListener('install', e =>
  e.waitUntil(
    (async () => {
      const m = await offen(),
        c = await caches.open(LAGER);
      if (m) await speichere(c, (await c.match(MERKER)) ? Object.values(m.D) : m.K.map(p => m.D[p]));
      await self.skipWaiting();
    })()
  )
);
self.addEventListener('activate', e =>
  e.waitUntil(
    (async () => {
      const m = await offen();
      if (m) {
        const c = await caches.open(LAGER),
          gut = new Set([MERKER, adresse(VERZEICHNIS), ...Object.values(m.D).map(adresse)]);
        for (const r of await c.keys()) if (!gut.has(r.url)) await c.delete(r);
      }
      await self.clients.claim();
    })()
  )
);
self.addEventListener('fetch', e => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(wurzel.pathname)) return;
  const seite = req.mode === 'navigate',
    pfad = seite ? 'index.html' : pfadVon(url);
  if (pfad.startsWith('d/') || pfad === 'sw.js' || (seite && url.searchParams.has('raus'))) return;
  e.respondWith(
    (async () => {
      const m = await offen(),
        n = m?.D[pfad];
      if (!n) return fetch(req);
      const c = await caches.open(LAGER),
        r = (await c.match(adresse(n))) || (await hole(c, n)),
        b = await oeffne(m.schluessel, await r.arrayBuffer(), pfad),
        kopf = { 'Content-Type': TYP[pfad.split('.').pop()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' },
        range = req.headers.get('range');
      if (!range) return new Response(b, { headers: kopf });
      // Safari spielt Ton nur ab, wenn Teilstücke beantwortet werden
      const t = /bytes=(\d*)-(\d*)/.exec(range) || [],
        von = t[1] ? +t[1] : Math.max(0, b.byteLength - +(t[2] || 0)),
        bis = t[1] && t[2] ? Math.min(+t[2], b.byteLength - 1) : b.byteLength - 1;
      return new Response(b.slice(von, bis + 1), { status: 206, headers: { ...kopf, 'Content-Range': `bytes ${von}-${bis}/${b.byteLength}` } });
    })()
  );
});
self.addEventListener('message', e => {
  const antwort = d => e.source?.postMessage({ pk: 1, ...d });
  if (e.data === 'neu') merk = null;
  if (e.data === 'stand')
    e.waitUntil(
      (async () => {
        const m = await offen();
        if (!m) return;
        const da = new Set((await (await caches.open(LAGER)).keys()).map(r => r.url)),
          l = Object.values(m.D);
        antwort({ fertig: l.filter(n => da.has(adresse(n))).length, gesamt: l.length });
      })()
    );
  if (e.data === 'alles')
    e.waitUntil(
      (async () => {
        try {
          const m = await offen(),
            c = await caches.open(LAGER);
          await speichere(c, Object.values(m.D), (fertig, gesamt) => antwort({ fertig, gesamt, laeuft: 1 }));
          await c.put(MERKER, new Response('1'));
          antwort({ alles: 1 });
        } catch (x) {
          antwort({ fehler: String(x.message || x) });
        }
      })()
    );
});
