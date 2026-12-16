const CACHE = "etr-visor-v8";
const ARCHIVOS = ["./", "./index.html", "./manifest.json", "./libro_obra.js", "./libro_formatos.js", "./libro_obra.css", "./libro_obra_enganche.js", "./icon-192.png", "./icon-512.png", "./icon-512-maskable.png", "./apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      Promise.all(ARCHIVOS.map((url) =>
        fetch(url, { cache: "no-store" }).then((resp) => c.put(url, resp)).catch(() => {})
      ))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

// Primero internet, para nunca quedarse pegado con una copia vieja (por ejemplo
// si el celular guardó una copia justo en el instante en que se estaba publicando
// una actualización). Recién si no hay señal, usa la última copia guardada.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" })
      .then((resp) => {
        const copia = resp.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia)).catch(() => {});
        return resp;
      })
      .catch(() => caches.match(e.request))
  );
});
