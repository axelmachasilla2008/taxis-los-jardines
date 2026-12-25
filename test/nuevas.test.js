// Avisos al celular, viajes reservados y contraseñas.
process.env.OSRM_URL = process.env.PHOTON_URL = "http://127.0.0.1:9";      // sin servicios externos
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { Memoria } = require("../src/almacen");
const { crearApp } = require("../src/app");
const { cifrar, suscripcion } = require("../src/push");
const crearAlmacen = global.crearAlmacen || (() => new Memoria());
const CASA = { lat: 0.33, lng: -79.4712, nombre: "Casa" }, espera = ms => new Promise(r => setTimeout(r, ms)), de = s => Buffer.from(s, "base64url");

let base, srv, ctx, store, admin, n = 0; const enviados = []; let respuesta = 201;
const api = async (m, u, b, t) => { const r = await fetch(base + u, { method: m, headers: { ...(b && { "Content-Type": "application/json" }), ...(t && { Authorization: "Bearer " + t }) }, body: b && JSON.stringify(b) }); return { s: r.status, d: await r.json().catch(() => null) }; };
const pasajero = async () => { const telefono = "09800000" + String(++n).padStart(2, "0"); return { telefono, t: (await api("POST", "/api/pasajeros", { nombre: "Eva Prueba", telefono, clave: "secreta1" })).d.token }; };
async function taxista(pos) {
  const { d } = await api("POST", "/api/admin/taxistas", { nombre: "Tito Taxi", telefono: "+593 99 111 2233", unidad: "7" }, admin), usuario = "v" + d.id.slice(0, 10);
  await api("PUT", `/api/admin/taxistas/${d.id}/acceso`, { usuario, clave: "clave-larga" }, admin); const { d: l } = await api("POST", "/api/login", { usuario, clave: "clave-larga" });
  await api("POST", "/api/conductor/posicion", pos, l.token); await api("PUT", "/api/conductor/estado", { estado: "disponible" }, l.token); return { id: d.id, t: l.token };
}
function celular() {
  const ec = crypto.createECDH("prime256v1"); ec.generateKeys(); const auth = crypto.randomBytes(16), endpoint = "https://fcm.googleapis.com/fcm/send/" + crypto.randomBytes(6).toString("hex");
  const abrir = b => {
    const sal = b.subarray(0, 16), otro = b.subarray(21, 86), h = (k, s, i, l) => Buffer.from(crypto.hkdfSync("sha256", k, s, i, l));
    const ikm = h(ec.computeSecret(otro), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ec.getPublicKey(), otro]), 32), c = crypto.createDecipheriv("aes-128-gcm", h(ikm, sal, Buffer.from("Content-Encoding: aes128gcm\0"), 16), h(ikm, sal, Buffer.from("Content-Encoding: nonce\0"), 12));
    c.setAuthTag(b.subarray(-16)); const x = Buffer.concat([c.update(b.subarray(86, -16)), c.final()]); return JSON.parse(x.subarray(0, -1));
  };
  return { sub: { endpoint, keys: { p256dh: ec.getPublicKey().toString("base64url"), auth: auth.toString("base64url") } }, avisos: () => enviados.filter(e => e.url === endpoint).map(e => abrir(e.body)) };
}

before(async () => {
  store = crearAlmacen();
  ctx = await crearApp({ store, adminClave: "admin-prueba", secreto: "z".repeat(40), publico: __dirname, enviarHttp: async (url, o) => { enviados.push({ url, ...o }); return { status: respuesta }; },
    op: { ofertaMs: 900, ofertaPushMs: 1500, buscaMs: 2500, posFrescaMs: 700, relojMs: 100, reservas: { minimoMs: 300, antesMs: 200, toleranciaMs: 1200 } } });
  await new Promise(r => { srv = ctx.app.listen(0, r); }); base = "http://127.0.0.1:" + srv.address().port;
  admin = (await api("POST", "/api/admin/login", { clave: "admin-prueba" })).d.token;
});
after(() => { ctx.parar(); srv.closeAllConnections(); srv.close(); });

test("el cifrado de avisos coincide con el ejemplo oficial (RFC 8291)", () => {
  const b = cifrar("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { privada: de("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), sal: de("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(b.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("un taxista con el celular bloqueado recibe el pedido si activó los avisos", async () => {
  const p = await pasajero(), c = await taxista({ lat: 0.3302, lng: -79.4713 }), cel = celular(), suyo = celular();
  assert.equal(suscripcion({ ...cel.sub, endpoint: "https://malo.example/x" }), null, "solo servicios de avisos conocidos");
  assert.equal((await api("POST", "/api/avisos", { ...cel.sub, endpoint: "http://127.0.0.1/x" }, c.t)).s, 400);
  await espera(800);                                                              // la ubicación ya no es reciente
  assert.equal((await api("GET", "/api/taxistas/" + c.id)).d.enApp, false);
  assert.equal((await api("POST", "/api/avisos", cel.sub, c.t)).s, 200); await api("POST", "/api/avisos", suyo.sub, p.t);
  assert.equal((await api("GET", "/api/taxistas/" + c.id)).d.enApp, true);
  const { d: v } = await api("POST", "/api/viajes", { origen: CASA, pago: "efectivo" }, p.t); await espera(50);
  const a = cel.avisos()[0]; assert.match(a.titulo, /Pedido nuevo/); assert.match(a.texto, /Casa/); assert.equal(JSON.stringify(a).includes("098"), false, "sin teléfono en el aviso");
  const env = enviados.find(e => e.url === cel.sub.endpoint), [, jwt, k] = env.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/), [h, b, f] = jwt.split("."), pub = de(k);
  const llave = crypto.createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
  assert.equal(crypto.verify("sha256", Buffer.from(h + "." + b), { key: llave, dsaEncoding: "ieee-p1363" }, de(f)), true, "firma válida"); assert.equal(JSON.parse(de(b)).aud, "https://fcm.googleapis.com");
  assert.equal((await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, c.t)).s, 200);
  assert.equal((await api("GET", "/api/conductor/yo", null, c.t)).d.viaje.recogida, null);
  await api("POST", "/api/conductor/posicion", { lat: 0.3303, lng: -79.4713 }, c.t); await espera(150);
  assert.equal((await api("GET", "/api/conductor/yo", null, c.t)).d.viaje.recogida.linea.length > 1, true, "la ruta aparece al despertar");
  await api("POST", `/api/viajes/${v.id}/mensajes`, { texto: "Ya salgo" }, c.t); await espera(50);
  assert.deepEqual(suyo.avisos().map(x => x.titulo), ["Tu taxi va en camino", "Tito"]);
  respuesta = 410; await api("POST", `/api/viajes/${v.id}/mensajes`, { texto: "ok" }, p.t); await espera(50); respuesta = 201;
  assert.equal(ctx.push.tiene(c.id), false, "un celular dado de baja se borra"); assert.equal(await store.get("avisos", c.id), null);
  await api("POST", `/api/viajes/${v.id}/cancelar`, {}, p.t); await api("DELETE", "/api/admin/taxistas/" + c.id, null, admin);
});

test("el pasajero ve en cuántos minutos llega cada taxista y el reparto de estrellas", async () => {
  const p = await pasajero(), c = await taxista({ lat: 0.34567, lng: -79.47654 }), u = "/api/cerca?p=0.33,-79.4712";
  const libre = (await api("GET", u)).d, con = (await api("GET", u, null, p.t)).d;
  assert.equal(libre.min > 0, true); assert.deepEqual(libre.llegan, [], "sin cuenta no se dice quién es"); assert.deepEqual(libre.taxis[0], { lat: 0.346, lng: -79.477, rumbo: null });
  assert.deepEqual(con.llegan, [{ id: c.id, min: con.min }]); assert.equal(JSON.stringify(con.taxis).includes(c.id), false);
  const { d: v } = await api("POST", "/api/viajes", { origen: CASA, pago: "efectivo" }, p.t); assert.equal(v.oferta.id, c.id); assert.equal(v.oferta.segundos > 0, true);
  await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, c.t); for (const a of ["llego", "en_viaje", "finalizado"]) await api("POST", `/api/viajes/${v.id}/avanzar`, { a }, c.t);
  await api("POST", `/api/viajes/${v.id}/calificar`, { estrellas: 4, comentario: "Muy amable" }, p.t);
  const f = (await api("GET", "/api/taxistas/" + c.id)).d; assert.deepEqual(f.reparto, [0, 1, 0, 0, 0]); assert.equal(f.resenas[0].comentario, "Muy amable");
  await api("DELETE", "/api/admin/taxistas/" + c.id, null, admin);
});

test("una reserva se convierte en pedido a su hora y se puede cancelar", async () => {
  const p = await pasajero(), otro = await pasajero(), c = await taxista({ lat: 0.3302, lng: -79.4713 });
  const mover = setInterval(() => api("POST", "/api/conductor/posicion", { lat: 0.3302, lng: -79.4713 }, c.t).catch(() => {}), 250);
  const R = (ms, t = p.t) => api("POST", "/api/reservas", { origen: CASA, referencia: "Portón", pago: "efectivo", para: Date.now() + ms }, t);
  assert.equal((await R(100)).s, 400, "muy pronto"); assert.equal((await R(40 * 86400000)).s, 400, "muy lejos"); assert.equal((await api("POST", "/api/reservas", { origen: CASA, para: "mañana" }, p.t)).s, 400);
  const x = (await R(3600000)).d; assert.equal((await api("DELETE", "/api/reservas/" + x.id, null, otro.t)).s, 404, "nadie cancela la de otro");
  assert.equal((await api("GET", "/api/admin/resumen", null, admin)).d.reservas[0].pasajero.nombre, "Eva Prueba");
  assert.equal((await api("DELETE", "/api/reservas/" + x.id, null, p.t)).s, 200); assert.equal((await api("GET", "/api/pasajeros/yo", null, p.t)).d.reservas.length, 0);
  assert.equal((await R(700)).s, 200); assert.equal((await api("GET", "/api/pasajeros/yo", null, p.t)).d.viaje, null);
  await espera(850); const yo = (await api("GET", "/api/pasajeros/yo", null, p.t)).d;
  assert.equal(yo.viaje.estado, "buscando"); assert.equal(yo.viaje.reserva > 0, true); assert.equal(yo.viaje.origen.referencia, "Portón"); assert.equal(yo.reservas.length, 0);
  assert.equal((await api("GET", "/api/conductor/yo", null, c.t)).d.oferta.reserva, yo.viaje.reserva);
  await api("POST", `/api/viajes/${yo.viaje.id}/cancelar`, {}, p.t); clearInterval(mover);
  // Borrar la cuenta borra también sus reservas.
  const y = (await R(3600000, otro.t)).d; await api("DELETE", "/api/pasajeros/yo", null, otro.t); assert.equal(await store.get("reservas", y.id), null); assert.equal(ctx.reservas.lista.size, 0);
});

test("contraseña: la cambia el pasajero o la central, y las sesiones viejas dejan de servir", async () => {
  const p = await pasajero(), entrar = clave => api("POST", "/api/pasajeros/login", { telefono: p.telefono, clave });
  assert.equal((await api("POST", "/api/pasajeros/clave", { actual: "otra", nueva: "nueva-123" }, p.t)).s, 400);
  const { d } = await api("POST", "/api/pasajeros/clave", { actual: "secreta1", nueva: "nueva-123" }, p.t);
  assert.equal((await api("GET", "/api/pasajeros/yo", null, p.t)).s, 401); assert.equal((await api("GET", "/api/pasajeros/yo", null, d.token)).s, 200);
  assert.equal((await api("GET", "/api/admin/pasajeros?tel=" + p.telefono, null, d.token)).s, 403);
  const f = (await api("GET", "/api/admin/pasajeros?tel=" + p.telefono, null, admin)).d; assert.equal("hash" in f, false);
  assert.equal((await api("PUT", `/api/admin/pasajeros/${f.id}/clave`, { clave: "temporal-1" }, admin)).s, 200);
  assert.deepEqual([(await entrar("nueva-123")).s, (await entrar("temporal-1")).s, (await api("GET", "/api/pasajeros/yo", null, d.token)).s], [401, 200, 401]);
});

test("un pedido falso se reporta, la central bloquea el número y no sirve crear otra cuenta", async () => {
  const c = await taxista({ lat: 0.33, lng: -79.4712 }), tel = "0990077001", nueva = () => api("POST", "/api/pasajeros", { nombre: "Falso Prueba", telefono: tel, clave: "secreta1" });
  const p = (await nueva()).d.token, resumen = async () => (await api("GET", "/api/admin/resumen", null, admin)).d, pedir = t => api("POST", "/api/viajes", { origen: CASA, pago: "efectivo" }, t);
  const v = (await pedir(p)).d; assert.equal((await api("POST", `/api/viajes/${v.id}/reportar`, { motivo: "nadie" }, c.t)).s, 404, "solo reporta quien aceptó");
  await api("POST", `/api/conductor/oferta/${v.id}`, { acepta: true }, c.t);
  assert.equal((await api("POST", `/api/viajes/${v.id}/reportar`, { motivo: "nadie" }, p)).s, 403); assert.equal((await api("POST", `/api/viajes/${v.id}/reportar`, { motivo: "otro" }, c.t)).s, 400);
  assert.equal((await api("POST", `/api/viajes/${v.id}/reportar`, { motivo: "nadie" }, c.t)).s, 200); assert.equal((await api("GET", "/api/conductor/yo", null, c.t)).d.viaje, null, "reportar cierra el viaje");
  assert.equal((await api("POST", `/api/viajes/${v.id}/reportar`, { motivo: "broma" }, c.t)).s, 409, "un reporte por pedido");
  let r = (await resumen()).reportes; assert.equal(r.length, 1); assert.equal(r[0].motivo, "No había nadie"); assert.equal(r[0].pasajero.telefono, "+593990077001");
  assert.equal((await pedir(p)).s, 200, "un reporte solo no bloquea"); assert.equal((await api("POST", "/api/reservas", { origen: CASA, pago: "efectivo", para: Date.now() + 60000 }, p)).s, 200);
  assert.equal((await api("POST", "/api/admin/bloqueos", { telefono: tel }, p)).s, 403); assert.equal((await api("POST", "/api/admin/bloqueos", { telefono: "12" }, admin)).s, 400);
  assert.equal((await api("POST", "/api/admin/bloqueos", { telefono: tel }, admin)).s, 200);
  const yo = (await api("GET", "/api/pasajeros/yo", null, p)).d; assert.equal(yo.viaje, null, "se cancela lo pendiente"); assert.equal(yo.reservas.length, 0);
  r = await resumen(); assert.equal(r.reportes.length, 0); assert.equal(r.bloqueados[0].telefono, "+593990077001"); assert.equal(r.bloqueados[0].motivo, "No había nadie");
  assert.equal((await pedir(p)).s, 403); assert.equal((await api("POST", "/api/reservas", { origen: CASA, pago: "efectivo", para: Date.now() + 60000 }, p)).s, 403);
  await api("DELETE", "/api/pasajeros/yo", null, p); assert.equal((await nueva()).s, 403, "otra cuenta con el mismo número tampoco");
  assert.equal((await api("DELETE", "/api/admin/bloqueos/593990077001", null, admin)).s, 200); const q = await nueva(); assert.equal(q.s, 200); assert.equal((await pedir(q.d.token)).s, 200);
  await api("DELETE", "/api/admin/taxistas/" + c.id, null, admin);
});

test("el reporte cuenta los viajes de cada taxista con los días de Ecuador", async () => {
  const { reporte } = require("../src/reporte"), { Memoria } = require("../src/almacen"), m = new Memoria();
  const ahora = Date.UTC(2026, 11, 25, 2), h = 3600000;           // 24 de diciembre, 21:00 en Quinindé
  const pon = (id, hace, x) => m.set("viajes", id, { estado: "finalizado", creado: ahora - hace * h, conductorId: "a", conductor: { nombre: "Ana", unidad: "1" }, precioFinal: 2, ...x });
  await pon("1", 1); await pon("2", 20, { precioFinal: null, calif: { alConductor: { estrellas: 4 } } }); await pon("3", 22); await pon("4", 24 * 8); await pon("5", 1, { estado: "sin_taxi", conductorId: null }); await pon("6", 2, { conductorId: "z", conductor: { nombre: "Ya no está", unidad: "9" } });
  const ts = [{ id: "a", nombre: "Ana", unidad: "1" }, { id: "b", nombre: "Beto", unidad: "2" }], hoy = await reporte(m, ts, "hoy", ahora), sem = await reporte(m, ts, "semana", ahora);
  assert.equal(hoy.viajes, 3); assert.equal(hoy.sinTaxi, 1); assert.deepEqual(hoy.hora, { desde: 20, pedidos: 2 });
  assert.deepEqual(hoy.taxistas.map(t => [t.id, t.viajes, t.cobrado]), [["a", 2, 2], ["z", 1, 2], ["b", 0, 0]], "salen también los que no hicieron ninguno"); assert.equal(hoy.taxistas[0].estrellas, 4); assert.equal(hoy.taxistas[0].anotados, 1);
  assert.deepEqual(sem.taxistas[0].dias, [0, 0, 0, 0, 0, 1, 2]); assert.equal((await reporte(m, ts, "ayer", ahora)).viajes, 1); assert.equal((await reporte(m, ts, "mes", ahora)).viajes, 5);
  assert.equal((await api("GET", "/api/admin/reporte?periodo=hoy")).s, 401); const r = await api("GET", "/api/admin/reporte?periodo=mes", null, admin); assert.equal(r.s, 200); assert.equal(r.d.dias, 30);
});
