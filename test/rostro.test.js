// Reconocimiento facial: registrar, confirmar, exigirlo para trabajar y borrarlo. Rostros inventados: solo números.
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http"), bcrypt = require("bcryptjs");
const { Memoria } = require("../src/almacen"), { crearApp } = require("../src/app");
const cara = (semilla, ruido = 0) => Array.from({ length: 128 }, (_, i) => +(Math.sin(semilla * 97 + i * semilla) * 0.12 + (i % 2 ? ruido : -ruido)).toFixed(5));
const FOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]).toString("base64");
let ctx, srv, base, store, admin; const espera = ms => new Promise(r => setTimeout(r, ms));
const api = async (m, u, b, t) => { const r = await fetch(base + u, { method: m, headers: { ...(b ? { "Content-Type": "application/json" } : {}), ...(t ? { Authorization: "Bearer " + t } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, d: await r.json().catch(() => null) }; };
const entrar = async () => (await api("POST", "/api/login", { usuario: "tito", clave: "clave-prueba" })).d.token;
const registro = (s, x = {}) => ({ datos: [cara(s), cara(s, 0.004), cara(s, 0.008)], foto: FOTO, acepto: true, ...x });

test.before(async () => {
  store = new Memoria(); await store.set("taxistas", "t1", { nombre: "Tito Prueba", unidad: "001", telefono: "+593 00", creado: 1 });
  await store.set("credenciales", "t1", { usuario: "tito", hash: await bcrypt.hash("clave-prueba", 4), creado: 1 });
  ctx = await crearApp({ store, adminClave: "admin-prueba", secreto: "x".repeat(40), publico: __dirname, op: { relojMs: 60, rostros: { vigenciaMs: 1200 } } });
  srv = http.createServer(ctx.app).listen(0); await new Promise(r => srv.once("listening", r)); base = "http://127.0.0.1:" + srv.address().port;
  admin = (await api("POST", "/api/admin/login", { clave: "admin-prueba" })).d.token;
});
test.after(() => { ctx.parar(); srv.closeAllConnections?.(); srv.close(); });

test("se registra con permiso, se compara y se exige para trabajar", async () => {
  const t = await entrar(), estado = () => api("PUT", "/api/conductor/estado", { estado: "disponible" }, t);
  assert.equal((await estado()).s, 200, "apagado no cambia nada");
  await api("PUT", "/api/admin/rostro", { pedir: true }, admin); await espera(150);
  assert.equal(ctx.despacho.estadoDe("t1"), "no", "al encenderlo, quien no lo confirmó deja de recibir pedidos");
  assert.equal((await estado()).s, 409); assert.equal((await api("PUT", "/api/admin/taxistas/t1/estado", { estado: "disponible" }, admin)).s, 409);
  assert.equal((await api("POST", "/api/conductor/rostro", registro(3, { acepto: false }), t)).s, 400, "sin aceptar no se guarda");
  assert.equal((await api("POST", "/api/conductor/rostro", registro(3, { datos: [cara(3), cara(3), cara(5)] }), t)).s, 400, "las tres lecturas deben ser de la misma persona");
  assert.equal((await api("POST", "/api/conductor/rostro", registro(3, { datos: [[1], [2], [3]] }), t)).s, 400);
  const r = await api("POST", "/api/conductor/rostro", registro(3), t); assert.equal(r.s, 200); assert.deepEqual(r.d.yo.rostro, { pedir: true, tiene: true, ok: true });
  assert.equal((await api("POST", "/api/conductor/rostro", registro(5), t)).s, 409, "no se puede cambiar por otro sin la central");
  assert.equal((await estado()).s, 200);
  await espera(1400); assert.equal(ctx.despacho.estadoDe("t1"), "no", "al vencerse se vuelve a pedir"); assert.equal((await estado()).s, 409);
  assert.equal((await api("POST", "/api/conductor/rostro/confirmar", { datos: [cara(5), cara(5)] }, t)).s, 422, "otra persona no pasa");
  assert.equal((await api("POST", "/api/conductor/rostro/confirmar", { datos: [cara(3, 0.006), cara(5)] }, t)).s, 422, "las dos lecturas deben coincidir");
  const f = (await api("GET", "/api/admin/resumen", null, admin)).d.taxistas[0].rostro; assert.equal(f.fallos, 2); assert.equal(f.ok, false);
  assert.equal((await api("POST", "/api/conductor/rostro/confirmar", { datos: [cara(3, 0.006), cara(3, 0.01)] }, t)).s, 200); assert.equal((await estado()).s, 200);
});

test("vale solo para el celular que lo confirmó, no se filtra y la central lo autoriza o lo borra", async () => {
  const t = await entrar(); await api("POST", "/api/conductor/rostro/confirmar", { datos: [cara(3), cara(3)] }, t); await espera(1000);
  const otro = await entrar(); if (otro !== t) assert.equal((await api("GET", "/api/conductor/yo", null, otro)).d.yo.rostro.ok, false, "otro celular con la misma clave debe confirmarlo");
  for (const u of ["/api/taxistas", "/api/taxistas/t1", "/api/config"]) assert.equal(/datos|"foto":"|"visto"|permiso/.test(JSON.stringify((await api("GET", u)).d)), false, u + " no muestra datos del rostro");
  assert.equal((await api("GET", "/api/admin/taxistas/t1/rostro", null, t)).s, 403); assert.equal((await api("GET", "/api/admin/taxistas/t1/rostro")).s, 401);
  assert.equal((await api("GET", "/api/admin/taxistas/t1/rostro", null, admin)).d.foto, FOTO);
  await espera(400); assert.equal((await api("PUT", "/api/conductor/estado", { estado: "disponible" }, t)).s, 409);
  await api("POST", "/api/admin/taxistas/t1/rostro/permitir", {}, admin); assert.equal((await api("PUT", "/api/conductor/estado", { estado: "disponible" }, t)).s, 200, "autorizado por la central");
  await api("DELETE", "/api/admin/taxistas/t1/rostro", null, admin); assert.equal(await store.get("rostros", "t1"), null); assert.equal((await api("GET", "/api/conductor/yo", null, t)).d.yo.rostro.tiene, false);
  await api("POST", "/api/conductor/rostro", registro(7), t); await api("DELETE", "/api/admin/taxistas/t1", null, admin); assert.equal(await store.get("rostros", "t1"), null, "al quitar al taxista se borra su rostro");
});
