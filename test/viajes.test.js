// Pruebas del viaje completo contra el servidor real, en memoria: npm test
process.env.OSRM_URL = "http://127.0.0.1:9";     // sin servicios externos: usa la distancia aproximada
process.env.PHOTON_URL = "http://127.0.0.1:9";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { Memoria } = require("../src/almacen");
const crearAlmacen = global.crearAlmacen || (() => new Memoria()); // mongo.test.js pone otro
const { crearApp, telefono } = require("../src/app");
const T = require("../src/tarifas");

const CASA = { lat: 0.33, lng: -79.4712, nombre: "Casa" }, PARQUE = { lat: 0.3347, lng: -79.4697, nombre: "Parque" };
const espera = ms => new Promise(r => setTimeout(r, ms));
let base, srv, ctx, store, admin;
const api = async (met, url, body, token) => {
  const r = await fetch(base + url, { method: met, headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) }, body: body && JSON.stringify(body) });
  return { s: r.status, d: await r.json().catch(() => null) };
};
let n = 0;
const pasajero = async () => (await api("POST", "/api/pasajeros", { nombre: "Ana Prueba", telefono: "09900000" + String(++n).padStart(2, "0"), clave: "secreta1" })).d.token;
async function taxista(nombre, pos, estado = "disponible") {
  const { d } = await api("POST", "/api/admin/taxistas", { nombre, telefono: "+593 99 111 2233", unidad: String(++n) }, admin);
  await api("PUT", `/api/admin/taxistas/${d.id}/acceso`, { usuario: "u" + d.id.slice(0, 10), clave: "clave-larga" }, admin);
  const { d: l } = await api("POST", "/api/login", { usuario: "u" + d.id.slice(0, 10), clave: "clave-larga" });
  if (pos) await api("POST", "/api/conductor/posicion", pos, l.token);
  await api("PUT", "/api/conductor/estado", { estado }, l.token);
  return { id: d.id, t: l.token };
}
const yo = async t => (await api("GET", "/api/conductor/yo", null, t)).d;
const limpiar = async (...cs) => { for (const c of cs) await api("PUT", "/api/conductor/estado", { estado: "no" }, c.t); };

before(async () => {
  store = crearAlmacen();
  ctx = await crearApp({ store, adminClave: "admin-prueba", secreto: "x".repeat(40), publico: __dirname, op: { ofertaMs: 800, buscaMs: 1500, preferidoMs: 800, relojMs: 200 } });
  await new Promise(r => { srv = ctx.app.listen(0, r); }); base = "http://127.0.0.1:" + srv.address().port;
  admin = (await api("POST", "/api/admin/login", { clave: "admin-prueba" })).d.token;
});
after(() => { ctx.parar(); srv.closeAllConnections(); srv.close(); });

test("viaje completo: el más cercano recibe el pedido, chatean, viajan y califican", async () => {
  const p = await pasajero(), lejos = await taxista("Lejos", { lat: 0.35, lng: -79.48 }), cerca = await taxista("Cerca", { lat: 0.3302, lng: -79.4713 });
  const { d: v } = await api("POST", "/api/viajes", { origen: CASA, destino: PARQUE, referencia: "Portón verde", pago: "efectivo" }, p);
  assert.equal(v.estado, "buscando");
  const o = (await yo(cerca.t)).oferta;
  assert.equal(o.id, v.id); assert.equal((await yo(lejos.t)).oferta, null); assert.ok(o.pasajero.nombre && o.pasajero.id); assert.equal("telefono" in o.pasajero, false, "el teléfono se entrega al aceptar");
  assert.equal(JSON.stringify(o).includes("593990"), false, "el teléfono no se muestra antes de aceptar");
  assert.equal((await api("POST", `/api/viajes/${v.id}/mensajes`, { texto: "hola" }, p)).s, 409);
  assert.equal((await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, lejos.t)).s, 409, "solo acepta quien recibió el pedido");
  const ac = await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, cerca.t);
  assert.equal(ac.d.viaje.pasajero.telefono.startsWith("+59399"), true);
  assert.equal((await api("PUT", "/api/conductor/estado", { estado: "no" }, cerca.t)).s, 409);
  await api("POST", `/api/viajes/${v.id}/mensajes`, { texto: "  Estoy afuera " }, p);
  await api("POST", `/api/viajes/${v.id}/leido`, {}, cerca.t);
  const m = (await api("GET", "/api/pasajeros/yo", null, p)).d.viaje;
  assert.deepEqual([m.estado, m.chat[0].texto, m.chat[0].leido, m.conductor.nombre], ["en_camino", "Estoy afuera", true, "Cerca"]);
  assert.equal((await api("GET", `/api/viajes/${v.id}`, null, lejos.t)).s, 404, "otro taxista no ve el viaje");
  assert.equal((await api("POST", `/api/viajes/${v.id}/avanzar`, { a: "finalizado", precio: 2 }, cerca.t)).s, 409, "no se salta pasos");
  for (const x of ["llego", "en_viaje"]) assert.equal((await api("POST", `/api/viajes/${v.id}/avanzar`, { a: x }, cerca.t)).s, 200);
  assert.equal((await api("POST", `/api/viajes/${v.id}/cancelar`, {}, p)).s, 409);
  const s = (await api("GET", `/api/seguir/${v.compartir}`)).d;
  assert.equal(s.estado, "en_viaje"); assert.equal("chat" in s || JSON.stringify(s).includes("+593"), false, "el enlace no muestra chat ni teléfonos");
  assert.equal((await api("POST", `/api/viajes/${v.id}/avanzar`, { a: "finalizado", precio: "gratis" }, cerca.t)).s, 400);
  assert.equal((await api("POST", `/api/viajes/${v.id}/avanzar`, { a: "finalizado", precio: 2.5 }, cerca.t)).s, 200);
  const cal = { estrellas: 5, etiquetas: ["amable", "inventada"], comentario: "Muy bien" };
  assert.equal((await api("POST", `/api/viajes/${v.id}/calificar`, cal, p)).s, 200);
  assert.equal((await api("POST", `/api/viajes/${v.id}/calificar`, cal, p)).s, 409, "se califica una sola vez");
  const f = (await api("GET", `/api/taxistas/${cerca.id}`)).d;
  assert.deepEqual([f.estrellas, f.opiniones, f.viajes, f.estado, f.etiquetas.amable, f.etiquetas.inventada, f.resenas[0].nombre], [5, 1, 1, "disponible", 1, undefined, "Ana"]);
  assert.equal((await api("GET", "/api/conductor/ganancias", null, cerca.t)).d[0].precio, 2.5);
  assert.equal((await api("GET", "/api/pasajeros/viajes", null, p)).d.length, 1);
  await limpiar(lejos, cerca);
});

test("si no contesta o rechaza, pasa al siguiente; si cancela, busca otro", async () => {
  const p = await pasajero(), a = await taxista("A", { lat: 0.3301, lng: -79.4712 }), b = await taxista("B", { lat: 0.332, lng: -79.4712 }), c = await taxista("C", { lat: 0.334, lng: -79.4712 });
  const { d: v } = await api("POST", "/api/viajes", { origen: CASA }, p);
  assert.equal(v.metros, null); assert.equal((await yo(a.t)).oferta.id, v.id);
  await espera(1300);
  assert.equal((await yo(a.t)).oferta, null); assert.equal((await yo(b.t)).oferta.id, v.id);
  await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: false }, b.t);
  assert.equal((await yo(c.t)).oferta.id, v.id);
  await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, c.t);
  await api("POST", `/api/viajes/${v.id}/cancelar`, { motivo: "llanta" }, c.t);
  const w = (await api("GET", "/api/pasajeros/yo", null, p)).d.viaje;
  assert.equal(w.estado, "buscando"); assert.equal(w.reintento, true); assert.equal((await yo(a.t)).oferta.id, v.id);
  assert.equal((await api("POST", `/api/viajes/${v.id}/cancelar`, { motivo: "ya no" }, p)).s, 200);
  assert.equal((await yo(a.t)).oferta, null);
  await limpiar(a, b, c);
});

test("sin taxis avisa; un taxista elegido no se cambia por otro", async () => {
  const p = await pasajero(), x = await taxista("X", { lat: 0.3301, lng: -79.4712 }), y = await taxista("Y", { lat: 0.332, lng: -79.4712 });
  const { d: v } = await api("POST", "/api/viajes", { origen: CASA, preferido: y.id }, p);
  assert.equal((await yo(x.t)).oferta, null); assert.equal((await yo(y.t)).oferta.directo, true);
  await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: false }, y.t);
  const g = (await api("GET", `/api/viajes/${v.id}`, null, p)).d;
  assert.deepEqual([g.estado, g.fin.motivo], ["sin_taxi", "preferido"]);
  await limpiar(x, y);
  assert.equal((await api("POST", "/api/viajes", { origen: CASA, preferido: y.id }, p)).s, 409);
  const { d: z } = await api("POST", "/api/viajes", { origen: CASA }, p);
  assert.equal((await api("POST", "/api/viajes", { origen: CASA }, p)).s, 409, "un solo viaje a la vez");
  await espera(2000);
  assert.equal((await api("GET", `/api/viajes/${z.id}`, null, p)).d.estado, "sin_taxi");
});

test("permisos, teléfonos y fuera de zona", async () => {
  const p = await pasajero(), q = await pasajero(), c = await taxista("Z", null);
  for (const [m, u, t] of [["GET", "/api/admin/resumen", p], ["POST", "/api/admin/taxistas", c.t], ["GET", "/api/conductor/yo", p], ["POST", "/api/viajes", c.t]]) assert.equal((await api(m, u, m === "GET" ? null : {}, t)).s, 403, u);
  assert.equal((await api("GET", "/api/pasajeros/yo")).s, 401);
  assert.equal((await api("POST", "/api/viajes", { origen: { lat: 40, lng: -3 } }, p)).s, 400);
  await api("PATCH", "/api/conductor/yo", { nombre: "Otro", placa: "FALSA", bio: "Hola" }, c.t);
  const f = (await yo(c.t)).yo; assert.deepEqual([f.nombre, f.placa, f.bio], ["Z", "", "Hola"], "el taxista no cambia su nombre ni placa");
  assert.equal(JSON.stringify((await api("GET", "/api/taxistas")).d).includes("hash"), false);
  assert.equal(JSON.stringify((await api("GET", "/api/pasajeros/yo", null, q)).d).includes("hash"), false);
  assert.equal((await api("DELETE", "/api/pasajeros/yo", null, q)).s, 200); assert.equal((await api("GET", "/api/pasajeros/yo", null, q)).s, 401);
  assert.deepEqual(["0991234567", "991234567", "+593 99 123 4567", "00593991234567", "123"].map(telefono), ["+593991234567", "+593991234567", "+593991234567", "+593991234567", ""]);
});

test("un viaje en curso sobrevive a un reinicio y los datos de la versión anterior sirven", async () => {
  const s = crearAlmacen();
  await s.set("taxistas", "viejo", { nombre: "De Antes", telefono: "+593 99 222 3344", unidad: "7", creado: 1 });
  await s.set("credenciales", "viejo", { usuario: "deantes7", hash: await bcrypt.hash("clave-vieja", 4), creado: 1 });
  await s.set("estados", "viejo", { enLinea: true, actualizado: Date.now() });
  await s.set("config", "tarifas", { items: [{ destino: "Centro", dia: "$1", noche: "$2" }], nocheDesde: "20:00", nocheHasta: "05:00", ejemplo: false });
  await s.set("viajes", "v1", { estado: "en_viaje", conductorId: "viejo", pasajeroId: "p1", pasajero: { nombre: "Eva", telefono: "" }, creado: Date.now(), act: Date.now(), tiempos: {}, chat: [], calif: {} });
  const c2 = await crearApp({ store: s, adminClave: "", secreto: "y".repeat(40), publico: __dirname });
  try {
    assert.equal(c2.despacho.viajeDeConductor("viejo").id, "v1"); assert.equal(c2.despacho.estadoDe("viejo"), "disponible");
    const srv2 = await new Promise(r => { const x = c2.app.listen(0, () => r(x)); }), u = "http://127.0.0.1:" + srv2.address().port;
    const l = await fetch(u + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "deantes7", clave: "clave-vieja" }) }); assert.equal(l.status, 200);
    const cfg = await (await fetch(u + "/api/config")).json(); assert.equal(cfg.tarifas.items[0].destino, "Centro"); assert.equal(cfg.tarifas.nocheDesde, "20:00"); assert.equal(cfg.tarifas.calculo.minima > 0, true);
    assert.equal((await fetch(u + "/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{\"clave\":\"\"}" })).status, 401, "sin clave configurada nadie entra al Panel");
    srv2.closeAllConnections(); srv2.close();
  } finally { c2.parar(); }
});

test("la tarifa es opcional: apagada no hay precios y se puede terminar sin anotar el valor", async () => {
  const p = await pasajero(), c = await taxista("Opcional", { lat: 0.3302, lng: -79.4713 }), cfg = async () => (await api("GET", "/api/config")).d.tarifas;
  const viaje = async precio => {
    const { d: v } = await api("POST", "/api/viajes", { origen: CASA, destino: PARQUE, pago: "efectivo" }, p);
    await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, c.t);
    for (const a of ["llego", "en_viaje"]) await api("POST", `/api/viajes/${v.id}/avanzar`, { a }, c.t);
    assert.equal((await api("POST", `/api/viajes/${v.id}/avanzar`, { a: "finalizado", precio }, c.t)).s, 200); return v;
  };
  assert.deepEqual([(await cfg()).mostrar, (await cfg()).minimo], [false, null]);
  assert.equal((await viaje(null)).precio, null);
  assert.equal((await api("GET", "/api/conductor/ganancias", null, c.t)).d[0].precio, null);
  const antes = await cfg();
  assert.equal((await api("PUT", "/api/admin/tarifas", { ...antes, mostrar: true }, admin)).s, 200);
  assert.equal((await cfg()).minimo > 0, true); assert.equal((await viaje(3)).precio.valor > 0, true);
  await api("PUT", "/api/admin/tarifas", { mostrar: false }, admin);
  const fin = await cfg(); assert.deepEqual([fin.mostrar, fin.minimo, fin.items.length], [false, null, antes.items.length], "apagarla no borra la tabla");
  await limpiar(c);
});

test("tarifas: hora de Ecuador, mínima y recargo nocturno", () => {
  const t = T.limpiar({ calculo: { base: 1, porKm: 0.5, minima: 1.5, recargoNoche: 100 } }), dia = Date.UTC(2026, 0, 5, 17), noche = Date.UTC(2026, 0, 6, 1);
  assert.equal(T.esNoche(t, dia), false); assert.equal(T.esNoche(t, noche), true);
  assert.equal(T.estimar(100, t, dia).valor, 1.5); assert.equal(T.estimar(100, t, noche).valor, 3); assert.equal(T.estimar(4000, t, dia).valor, 3);
});
