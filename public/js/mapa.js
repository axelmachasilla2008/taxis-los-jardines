// Mapa (Leaflet + OpenStreetMap): taxis, puntos y recorridos.
/* global L */

const TAXI = `<svg width="30" height="46" viewBox="0 0 30 46" aria-hidden="true"><rect x="3" y="2" width="24" height="42" rx="8" fill="#ffc414" stroke="#1c1a08" stroke-width="2"/><path d="M6.500 14.500q8.500-4 17 0l-1.500 5.500h-14z" fill="#1c1a08"/><path d="M8 34h14l1.200 4.500q-8.200 2.500-16.400 0z" fill="#1c1a08"/><rect x="10" y="24" width="10" height="5.500" rx="1.500" fill="#fff" stroke="#1c1a08" stroke-width="1.300"/><path d="M4 22v9M26 22v9" stroke="#1c1a08" stroke-width="2" stroke-dasharray="2.200 2.200"/></svg>`;

export function crearMapa(el, cfg, { tapado = () => 0 } = {}) {
  const map = L.map(el, { zoomControl: false, attributionControl: true }).setView([cfg.centro.lat, cfg.centro.lng], 15);
  map.attributionControl.setPrefix(false);
  L.tileLayer(cfg.tiles, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  if (matchMedia("(pointer: fine)").matches) L.control.zoom({ position: "bottomright", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(map);
  const autos = new Map(), pines = new Map(); let lineas = [];
  // Mientras se mueve o acerca el mapa, los taxis no deben "deslizarse".
  map.on("zoomstart", () => el.classList.add("sin-anim")).on("zoomend", () => setTimeout(() => el.classList.remove("sin-anim"), 60));

  function auto(id, p, { rumbo = p.rumbo, titulo = "", ocupado = false, alTocar } = {}) {
    let m = autos.get(id);
    if (!m) {
      m = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: "auto", html: TAXI, iconSize: [30, 46], iconAnchor: [15, 23] }), keyboard: false, interactive: !!alTocar, zIndexOffset: 500 }).addTo(map);
      if (titulo) m.bindTooltip(titulo, { permanent: true, direction: "right", offset: [14, 0], className: "num" });
      if (alTocar) m.on("click", alTocar);
      autos.set(id, m);
    } else m.setLatLng([p.lat, p.lng]);
    const e = m.getElement(); if (e) { e.classList.toggle("ocupado", ocupado); if (rumbo != null) {
      const s = e.firstElementChild, a = m._r ?? rumbo, g = a + ((rumbo - a + 540) % 360) - 180;       // gira por el lado corto
      m._r = g; s.style.rotate = g + "deg"; } }
    return m;
  }
  const soloAutos = ids => { for (const [id, m] of autos) if (!ids.has(id)) { m.remove(); autos.delete(id); } };
  function pin(tipo, p, late = false) {
    const m = pines.get(tipo), k = p && `${p.lat},${p.lng},${late}`;
    if (m && m._k === k) return; m?.remove(); pines.delete(tipo);
    if (!p) return;
    const n = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: `pin ${tipo} ${late ? "late" : ""}`, html: "<i></i>", iconSize: [28, 28] }), interactive: false, keyboard: false }).addTo(map); n._k = k; pines.set(tipo, n);
  }
  let clave = "";
  function ruta(linea, punteada = false) {
    const k = linea ? linea.length + ":" + linea[0] + ":" + linea.at(-1) + punteada : ""; if (k === clave) return; clave = k;
    lineas.forEach(l => l.remove()); lineas = [];
    if (linea?.length > 1) lineas = [L.polyline(linea, { color: "#1c1a08", weight: 9, opacity: 0.85, interactive: false }), L.polyline(linea, { color: "#ffc414", weight: 5, interactive: false, ...(punteada && { dashArray: "2 10" }) })].map(l => l.addTo(map));
  }
  // Muestra todos los puntos en la parte del mapa que no tapa la hoja.
  function encuadrar(puntos, zoom = 16) {
    puntos = puntos.filter(Boolean).map(p => (Array.isArray(p) ? p : [p.lat, p.lng])); if (!puntos.length) return;
    map.invalidateSize({ animate: false });
    map.fitBounds(L.latLngBounds(puntos), { paddingTopLeft: [46, 96], paddingBottomRight: [46, 40 + Math.min(tapado(), map.getSize().y - 260)], maxZoom: zoom, animate: !matchMedia("(prefers-reduced-motion: reduce)").matches });
  }
  new ResizeObserver(() => map.invalidateSize({ animate: false })).observe(el);
  return { map, auto, soloAutos, pin, ruta, encuadrar };
}
