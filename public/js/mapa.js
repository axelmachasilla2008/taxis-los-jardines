// Mapa (MapLibre con datos de OpenStreetMap): dibuja calles y letras a la resolución de cada pantalla, así se ven nítidas.
/* global maplibregl */

const TAXI = `<svg width="30" height="54" viewBox="0 0 30 54" aria-hidden="true"><defs><linearGradient id="tx" x1="0" x2="1"><stop offset="0" stop-color="#f2ae00"/><stop offset=".22" stop-color="#ffd02e"/><stop offset=".78" stop-color="#ffd02e"/><stop offset="1" stop-color="#f2ae00"/></linearGradient></defs>
  <path d="M2.600 18.500 1 20.500v2l2-.5zM27.400 18.500l1.600 2v2l-2-.5z" fill="#d99a00"/><path d="M15 1.500c5 0 8.800 1.300 10.200 4.300.9 2 1.300 5 1.300 9v25c0 4-.3 7.200-1.300 9.200-1.300 2.500-5 3.500-10.200 3.500S6.100 51.500 4.800 49c-1-2-1.300-5.200-1.300-9.200v-25c0-4 .4-7 1.300-9C6.200 2.800 10 1.500 15 1.500z" fill="url(#tx)" stroke="#b37d00" stroke-width=".8"/>
  <path d="M5.800 17.500C8 14.800 11 13.800 15 13.800s7 1 9.200 3.700l-2 6.300c-2-1-4.400-1.400-7.200-1.400s-5.200.4-7.200 1.400z" fill="#20262e"/><path d="M7.800 41.500c2 .8 4.400 1.200 7.200 1.200s5.200-.4 7.200-1.200l1.500 4.300c-2.200 1.500-5 2.200-8.700 2.200s-6.500-.7-8.700-2.200z" fill="#20262e"/>
  <path d="M5.300 20.500 7 25.500v14l-1.700 3.700zM24.700 20.500 23 25.500v14l1.700 3.700z" fill="#20262e"/><rect x="9.500" y="28.500" width="11" height="5.500" rx="1.600" fill="#fff" stroke="#c9c9c9" stroke-width=".5"/><path d="M12.300 30.300h5.400M12.300 32.200h5.400" stroke="#20262e" stroke-width=".9"/>
  <path d="M5.700 6.400c.8-1.600 2-2.400 3.800-2.900l-1 2.700zM24.300 6.400c-.8-1.600-2-2.400-3.800-2.900l1 2.700z" fill="#fff"/><path d="M5.500 49.500l3.500 1.600M24.500 49.500 21 51.100" stroke="#e0301e" stroke-width="1.500" stroke-linecap="round"/></svg>`;

// Colores parecidos a los de un mapa de iPhone: suelo claro, calles blancas y vías principales en amarillo suave.
const CLARO = { suelo: "#f6f4ef", barrio: "#f1efe9", verde: "#d3ebc6", bosque: "#c6e3b8", agua: "#a5d5f2", letraAgua: "#3d7ea6", casa: "#eae6de", casaBorde: "#dfdad0", calle: "#ffffff", borde: "#dedad1", media: "#ffffff", via: "#ffe08a", viaBorde: "#eec45c", sendero: "#e3ddd0", letra: "#5c5f66", halo: "#ffffff", lugar: "#2c2c2e", salud: "#f0f0f3" };
const OSCURO = { suelo: "#1f2226", barrio: "#22252a", verde: "#22382b", bosque: "#1f3327", agua: "#16354a", letraAgua: "#7fb3d4", casa: "#2a2e34", casaBorde: "#32373e", calle: "#3b4048", borde: "#1a1c20", media: "#474d57", via: "#75653a", viaBorde: "#2a2517", sendero: "#33383f", letra: "#b9bdc6", halo: "#1b1d21", lugar: "#f2f2f7", salud: "#282b31" };
const RUTA = "#0a7aff";

function estilo(base, oscuro, ruta) {
  const c = oscuro ? OSCURO : CLARO, en = (...v) => ["in", ["get", "class"], ["literal", v]];
  const ancho = (a, b, d, e) => ["interpolate", ["exponential", 1.5], ["zoom"], 11, a, 14, b, 16, d, 19, e];
  const MENOR = ["minor", "service"], MEDIA = ["tertiary", "secondary"], VIA = ["primary", "trunk", "motorway"];
  const via = (id, clases, color, w, minzoom = 11) => ({ id, type: "line", source: "m", "source-layer": "transportation", minzoom, filter: ["all", ["==", ["geometry-type"], "LineString"], en(...clases)], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": w } });
  const nombre = ["coalesce", ["get", "name:es"], ["get", "name:latin"], ["get", "name"]];
  const texto = (color, extra = {}) => ({ "text-color": color, "text-halo-color": c.halo, "text-halo-width": 1.4, ...extra });
  const poi = (id, clases, color, minzoom) => ({ id, type: "symbol", source: "m", "source-layer": "poi", minzoom, filter: ["all", en(...clases), ["has", "name"]], layout: { "text-field": ["format", "●\n", { "font-scale": 1.1 }, nombre, {}], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-max-width": 8, "text-padding": 8, "symbol-sort-key": ["get", "rank"] }, paint: texto(color) });
  return {
    version: 8, glyphs: base + "/fonts/{fontstack}/{range}.pbf",
    sources: { m: { type: "vector", url: base + "/planet", attribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, datos de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }, ruta: { type: "geojson", data: ruta } },
    layers: [
      { id: "suelo", type: "background", paint: { "background-color": c.suelo } },
      { id: "barrio", type: "fill", source: "m", "source-layer": "landuse", filter: en("residential", "commercial", "retail", "industrial"), paint: { "fill-color": c.barrio } },
      { id: "salud", type: "fill", source: "m", "source-layer": "landuse", filter: en("hospital", "school", "university", "college"), paint: { "fill-color": c.salud } },
      { id: "bosque", type: "fill", source: "m", "source-layer": "landcover", filter: en("wood", "forest"), paint: { "fill-color": c.bosque, "fill-opacity": 0.6 } },
      { id: "pasto", type: "fill", source: "m", "source-layer": "landcover", filter: en("grass", "farmland"), paint: { "fill-color": c.verde, "fill-opacity": 0.5 } },
      { id: "parque", type: "fill", source: "m", "source-layer": "landuse", filter: en("pitch", "playground", "cemetery", "stadium"), paint: { "fill-color": c.verde } },
      { id: "parque2", type: "fill", source: "m", "source-layer": "park", paint: { "fill-color": c.verde, "fill-opacity": 0.5 } },
      { id: "rio", type: "line", source: "m", "source-layer": "waterway", paint: { "line-color": c.agua, "line-width": ancho(1, 2, 4, 12) } },
      { id: "agua", type: "fill", source: "m", "source-layer": "water", paint: { "fill-color": c.agua } },
      { id: "casa", type: "fill", source: "m", "source-layer": "building", minzoom: 15, paint: { "fill-color": c.casa, "fill-outline-color": c.casaBorde, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, 1] } },
      { ...via("sendero", ["path", "track"], c.sendero, ancho(0.4, 1, 2, 5), 14), layout: { "line-cap": "butt" } },
      via("menorB", MENOR, c.borde, ancho(0.6, 4, 11, 32), 13), via("mediaB", MEDIA, c.borde, ancho(1.5, 6.5, 15, 40)), via("viaB", VIA, c.viaBorde, ancho(3, 8, 17, 44), 8),
      via("menor", MENOR, c.calle, ancho(0.4, 2.8, 9, 29), 12), via("media", MEDIA, c.media, ancho(1, 5, 13, 37)), via("via", VIA, c.via, ancho(2, 6.5, 15, 41), 8),
      { id: "rutaB", type: "line", source: "ruta", filter: ["!", ["get", "puntos"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0050b8", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 6, 17, 12] } },
      { id: "ruta", type: "line", source: "ruta", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": oscuro ? "#409cff" : RUTA, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 4, 17, 8] } },
      { id: "calleN", type: "symbol", source: "m", "source-layer": "transportation_name", minzoom: 14, layout: { "symbol-placement": "line", "text-field": nombre, "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 14, 10.5, 18, 14], "symbol-spacing": 320, "text-padding": 6 }, paint: texto(c.letra) },
      { id: "aguaN", type: "symbol", source: "m", "source-layer": "waterway", minzoom: 13, layout: { "symbol-placement": "line", "text-field": nombre, "text-font": ["Noto Sans Italic"], "text-size": 12 }, paint: { "text-color": c.letraAgua, "text-halo-color": c.agua, "text-halo-width": 1 } },
      poi("poiVerde", ["park", "pitch", "stadium", "garden", "cemetery"], oscuro ? "#6fce8a" : "#2f8a45", 15.5),
      poi("poiCompra", ["shop", "grocery", "restaurant", "fast_food", "cafe", "bank", "fuel", "lodging", "clothing_store", "bakery"], oscuro ? "#f0b35f" : "#a85f00", 16.4),
      poi("poiCivil", ["school", "college", "town_hall", "place_of_worship", "bus", "library", "police", "post"], oscuro ? "#a9b4c8" : "#5d6b85", 15.4),
      poi("poiSalud", ["hospital", "pharmacy", "doctors", "clinic"], oscuro ? "#ff8c86" : "#d0312d", 14.4),
      { id: "barrioN", type: "symbol", source: "m", "source-layer": "place", minzoom: 12, filter: en("suburb", "neighbourhood", "quarter", "hamlet", "village"), layout: { "text-field": nombre, "text-font": ["Noto Sans Regular"], "text-size": 12.5, "text-max-width": 7 }, paint: texto(c.letra) },
      { id: "ciudadN", type: "symbol", source: "m", "source-layer": "place", maxzoom: 15, filter: en("city", "town"), layout: { "text-field": nombre, "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 8, 12, 14, 20] }, paint: texto(c.lugar) }
    ]
  };
}

export function crearMapa(el, cfg, { tapado = () => 0, alTocar } = {}) {
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches, esOscuro = () => document.documentElement.dataset.theme === "dark", vacia = { type: "FeatureCollection", features: [] };
  const autos = new Map(), pines = new Map(); let datosRuta = vacia, clave = "", map;
  const lnglat = p => (Array.isArray(p) ? [p[1], p[0]] : [p.lng, p.lat]);
  try {
    maplibregl.setWorkerUrl("/vendor/maplibre/maplibre-gl-csp-worker.js");
    map = new maplibregl.Map({ container: el, style: estilo(cfg.mapa, esOscuro(), vacia), center: lnglat(cfg.centro), zoom: 14, minZoom: 6, maxZoom: 19, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: 150, locale: { "NavigationControl.ZoomIn": "Acercar", "NavigationControl.ZoomOut": "Alejar", "AttributionControl.ToggleAttribution": "Datos del mapa" } });
  } catch (e) {
    // Un celular sin WebGL se queda sin el dibujo del mapa, pero puede pedir taxi igual.
    console.error(e); el.innerHTML = `<p class="sin-mapa">Este navegador no puede mostrar el mapa. Actualízalo o usa Chrome.</p>`; let c = cfg.centro; const nada = () => {};
    return { auto: nada, soloAutos: nada, pin: nada, ruta: nada, encuadrar: nada, ir: p => { c = p; }, centro: () => c, vista: () => null, ponerVista: nada, alMover: nada, quitar: nada };
  }
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left"); map.once("load", () => el.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));
  if (matchMedia("(pointer: fine)").matches) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
  const obs = new MutationObserver(() => { if (el.isConnected) map.setStyle(estilo(cfg.mapa, esOscuro(), datosRuta)); }); obs.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  const tam = new ResizeObserver(() => map.resize()); tam.observe(el);

  if (alTocar) { map.on("dragstart", alTocar); map.on("click", alTocar); }

  function auto(id, p, { rumbo = p.rumbo, titulo = "", ocupado = false, alTocar: toca } = {}) {
    let a = autos.get(id);
    if (!a) {
      const n = document.createElement(toca ? "button" : "div"); n.className = "auto"; n.innerHTML = `<span class="giro">${TAXI}</span>${titulo ? `<span class="num"></span>` : ""}`; if (toca) { n.setAttribute("aria-label", "Taxi " + titulo); n.addEventListener("click", e => { e.stopPropagation(); toca(); }); }
      a = { n, lat: p.lat, lng: p.lng, r: rumbo ?? 0, m: new maplibregl.Marker({ element: n }).setLngLat([p.lng, p.lat]).addTo(map) }; autos.set(id, a); n.firstChild.style.rotate = a.r + "deg";
    }
    a.n.classList.toggle("ocupado", ocupado); if (titulo) a.n.lastChild.textContent = titulo;
    const r = rumbo == null ? a.r : a.r + ((rumbo - a.r + 540) % 360 + 360) % 360 - 180;                                   // gira por el lado corto
    if (a.a && a.a.lat === p.lat && a.a.lng === p.lng && a.a.r === r) return;
    a.a = { lat: p.lat, lng: p.lng, r }; cancelAnimationFrame(a.f); const d = { lat: a.lat, lng: a.lng, r: a.r }, t0 = performance.now(), dura = quieto || document.hidden ? 0 : 1100;
    const paso = t => {
      const k = dura ? Math.min(1, Math.max(0, (t - t0) / dura)) : 1, g = Math.min(1, k * 2.2);
      a.lat = d.lat + (p.lat - d.lat) * k; a.lng = d.lng + (p.lng - d.lng) * k; a.r = d.r + (r - d.r) * g; a.m.setLngLat([a.lng, a.lat]); a.n.firstChild.style.rotate = a.r + "deg"; if (k < 1) a.f = requestAnimationFrame(paso);
    };
    dura ? (a.f = requestAnimationFrame(paso)) : paso(t0);
  }
  const soloAutos = ids => { for (const [id, a] of autos) if (!ids.has(id)) { cancelAnimationFrame(a.f); a.m.remove(); autos.delete(id); } };
  // La etiqueta muestra, por ejemplo, los minutos que faltan sobre el punto de recogida.
  function pin(tipo, p, { late = false, etiqueta = "" } = {}) {
    let x = pines.get(tipo); if (!p) { x?.m.remove(); pines.delete(tipo); return; }
    if (!x) { const n = document.createElement("div"); n.className = "pin " + tipo; n.innerHTML = `<b hidden></b><i></i>`; x = { n, m: new maplibregl.Marker({ element: n }).setLngLat([p.lng, p.lat]).addTo(map) }; pines.set(tipo, x); }
    x.m.setLngLat([p.lng, p.lat]); x.n.classList.toggle("late", late); x.n.firstChild.hidden = !etiqueta; x.n.firstChild.textContent = etiqueta;
  }
  function ruta(linea, puntos = false) {
    const k = linea ? linea.length + ":" + linea[0] + ":" + linea.at(-1) + puntos : ""; if (k === clave) return; clave = k;
    datosRuta = linea?.length > 1 ? { type: "FeatureCollection", features: [{ type: "Feature", properties: { puntos }, geometry: { type: "LineString", coordinates: linea.map(lnglat) } }] } : vacia;
    const poner = () => map.getSource("ruta")?.setData(datosRuta); map.getSource("ruta") ? poner() : map.once("styledata", poner);
  }
  // Muestra todos los puntos en la parte del mapa que no tapa la hoja.
  function encuadrar(puntos, zoom = 15.5) {
    puntos = puntos.filter(Boolean).map(lnglat); if (!puntos.length) return;
    const b = puntos.reduce((x, p) => x.extend(p), new maplibregl.LngLatBounds(puntos[0], puntos[0])), alto = el.clientHeight, abajo = Math.min(tapado(), Math.max(0, alto - 280));
    map.fitBounds(b, { padding: { top: 110, left: 56, right: 56, bottom: 50 + abajo }, maxZoom: zoom, duration: quieto ? 0 : 650, essential: true });
  }
  return {
    auto, soloAutos, pin, ruta, encuadrar,
    ir: (p, zoom = 16) => map.jumpTo({ center: lnglat(p), zoom }), centro: () => { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
    vista: () => ({ center: map.getCenter(), zoom: map.getZoom() }), ponerVista: v => map.jumpTo(v), alMover: f => map.on("moveend", f), quitar: () => { obs.disconnect(); tam.disconnect(); map.remove(); }
  };
}
