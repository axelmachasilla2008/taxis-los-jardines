// Distancias, rutas por calle y búsqueda de direcciones (datos de OpenStreetMap).
// Los servicios gratuitos sirven para empezar; con mucho uso, cambia las direcciones con variables de entorno.

const OSRM = process.env.OSRM_URL || "https://router.project-osrm.org";
const PHOTON = process.env.PHOTON_URL || "https://photon.komoot.io";
const CENTRO = { lat: 0.33, lng: -79.4712 };          // centro de Quinindé
const VEL_CIUDAD = 22 / 3.6;                          // m/s, para calcular minutos cuando no hay ruta
const FACTOR_CALLE = 1.35;                            // las calles son más largas que la línea recta

const rad = g => g * Math.PI / 180;
function distancia(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
const segundosA = metros => Math.round(metros * FACTOR_CALLE / VEL_CIUDAD);

// Coordenada válida dentro de Ecuador continental (evita basura y ubicaciones simuladas lejanas).
function punto(v) {
  const lat = Number(v?.lat), lng = Number(v?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -5.2 || lat > 1.7 || lng < -81.5 || lng > -75) return null;
  return { lat: +lat.toFixed(6), lng: +lng.toFixed(6) };
}

const cache = new Map();
function guardarCache(k, v) { if (cache.size > 800) cache.delete(cache.keys().next().value); cache.set(k, v); return v; }
async function pedir(url) {
  const r = await fetch(url, { headers: { "User-Agent": "taxi-app/2.0" }, signal: AbortSignal.timeout(4500) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
const redondo = p => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`;

async function ruta(de, a) {
  const k = `r:${redondo(de)};${redondo(a)}`;
  if (cache.has(k)) return cache.get(k);
  const recta = distancia(de, a);
  try {
    const j = await pedir(`${OSRM}/route/v1/driving/${redondo(de)};${redondo(a)}?overview=${recta > 15000 ? "simplified" : "full"}&geometries=geojson`);
    const r = j.routes?.[0]; if (!r) throw new Error("sin ruta");
    let linea = r.geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]);
    if (linea.length > 400) { const paso = Math.ceil(linea.length / 400); linea = linea.filter((_, i) => i % paso === 0 || i === linea.length - 1); }
    return guardarCache(k, { linea, metros: Math.round(r.distance), segundos: Math.round(r.duration), exacta: true });
  } catch {
    // Sin servicio de rutas: línea recta y distancia aproximada. No se guarda, para reintentar luego.
    return { linea: [[de.lat, de.lng], [a.lat, a.lng]], metros: Math.round(recta * FACTOR_CALLE), segundos: segundosA(recta), exacta: false };
  }
}

const unir = (...p) => [...new Set(p.filter(Boolean))].join(", ");
function lugarDe(f) {
  const p = f.properties || {}, [lng, lat] = f.geometry.coordinates;
  const calle = p.street ? unir([p.street, p.housenumber].filter(Boolean).join(" ")) : "";
  const nombre = p.name || calle || p.district || p.city;
  return nombre ? { nombre, detalle: unir(p.name ? calle : "", p.district, p.city || p.county), lat: +lat.toFixed(6), lng: +lng.toFixed(6), pais: p.countrycode } : null;
}
async function buscar(q) {
  const k = "b:" + q.toLowerCase();
  if (cache.has(k)) return cache.get(k);
  const j = await pedir(`${PHOTON}/api/?q=${encodeURIComponent(q)}&lat=${CENTRO.lat}&lon=${CENTRO.lng}&zoom=12&limit=8&bbox=-80.6,-1.2,-78.2,1.4`);
  return guardarCache(k, (j.features || []).map(lugarDe).filter(l => l && l.pais === "EC").slice(0, 6));
}
async function inverso(p) {
  const k = `i:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
  if (cache.has(k)) return cache.get(k);
  const j = await pedir(`${PHOTON}/reverse?lat=${p.lat}&lon=${p.lng}&limit=1`);
  const f = j.features?.[0], l = f && lugarDe(f);
  // Solo sirve si está cerca del punto; si no, es engañoso.
  return guardarCache(k, l && distancia(p, l) < 150 ? { nombre: l.nombre, detalle: l.detalle } : null);
}

module.exports = { CENTRO, distancia, segundosA, punto, ruta, buscar, inverso };
