// API y páginas. Quién puede hacer qué: público, pasajero, conductor y administración.

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const path = require("path");
const geo = require("./geo");
const T = require("./tarifas");
const { Avisos } = require("./avisos");
const { Push } = require("./push");
const { Rostros, sesion } = require("./rostro");
const { Bloqueos } = require("./bloqueos");
const { reporte } = require("./reporte");
const { Despacho, Fallo, ESTADOS, newId, primerNombre, promedio } = require("./despacho");
const { Reservas } = require("./reservas");

const { str } = T;
const idOk = id => /^[A-Za-z0-9_-]{1,40}$/.test(id);
const SERVICIOS = ["aire", "maletero", "mascotas", "ninos", "silla_ruedas", "fuera_ciudad", "encomiendas", "transferencia"];
const MAPA = (process.env.MAPA_URL || "https://tiles.openfreemap.org").replace(/\/+$/, "");
const CENTRAL = { telefono: "+593 6 273 6353", whatsapp: "", facebook: "https://www.facebook.com/people/Taxis-Los-Jardines/100010078952578/", confirmado: false };

// Teléfonos de Ecuador en un solo formato: 0991234567 -> +593991234567
function telefono(v) {
  const s = String(v ?? "").trim(); let d = s.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (/^0\d{8,9}$/.test(d)) d = "593" + d.slice(1);
  else if (/^9\d{8}$/.test(d)) d = "593" + d;
  return d.length >= 10 && d.length <= 15 ? "+" + d : "";
}

function limpiarTaxista(b, admin) {
  const o = {};
  if (admin) {
    if ("nombre" in b) o.nombre = str(b.nombre, 60);
    if ("telefono" in b) o.telefono = str(b.telefono, 25);
    if ("unidad" in b) o.unidad = str(b.unidad, 6);
    if ("placa" in b) o.placa = str(b.placa, 10).toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if ("modelo" in b) o.modelo = str(b.modelo, 40);
    if ("color" in b) o.color = str(b.color, 20);
    if ("desde" in b) { const a = Math.round(Number(b.desde)); o.desde = a >= 1950 && a <= new Date().getFullYear() ? a : null; }
  }
  if ("bio" in b) o.bio = str(b.bio, 280);
  if ("horario" in b) o.horario = str(b.horario, 60);
  if ("servicios" in b) o.servicios = SERVICIOS.filter(s => Array.isArray(b.servicios) && b.servicios.includes(s));
  return o;
}

async function crearApp({ store, adminClave, secreto, publico, op, demo, enviarHttp }) {
  await store.indices();
  const avisos = new Avisos();
  let tarifas = T.completar(await store.get("config", "tarifas"));
  if (!(await store.get("config", "tarifas"))) await store.set("config", "tarifas", tarifas);
  let central = { ...CENTRAL, ...(await store.get("config", "central")) };
  const push = new Push({ store, enviarHttp, sitio: process.env.RENDER_EXTERNAL_URL || "https://taxis-los-jardines.onrender.com" });
  await push.iniciar();
  const d = new Despacho({ store, avisos, tarifas: () => tarifas, push, op });
  await d.iniciar();
  const reservas = new Reservas({ store, despacho: d, avisos, push, op: op?.reservas });
  await reservas.iniciar();
  const rostros = new Rostros({ store, despacho: d, avisos, push, op: op?.rostros });
  await rostros.iniciar();
  const bloqueos = new Bloqueos({ store, despacho: d, reservas, avisos });
  await bloqueos.iniciar();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "DENY",
      "Permissions-Policy": "geolocation=(self), screen-wake-lock=(self), camera=(self), microphone=()",
      "Content-Security-Policy": `default-src 'self'; img-src 'self' data: blob:; connect-src 'self' ${new URL(MAPA).origin}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
    });
    next();
  });
  app.use(express.json({ limit: "50kb" }));

  // Los errores de una función async llegan al manejador del final.
  const a = f => (req, res, next) => Promise.resolve(f(req, res, next)).catch(next);

  // Límite de peticiones por clave (IP o cuenta).
  const usos = new Map();
  setInterval(() => { const h = Date.now(); for (const [k, u] of usos) if (u.fin < h) usos.delete(k); }, 60000).unref();
  function limite(clave, max, ms) {
    const h = Date.now(), u = usos.get(clave);
    if (!u || u.fin < h) { usos.set(clave, { n: 1, fin: h + ms }); return; }
    if (++u.n > max) throw new Fallo(429, "Demasiados intentos. Espera unos minutos.");
  }

  // ---------- Quién hace la petición ----------
  app.use("/api", a(async (req, _res, next) => {
    req.quien = null;
    const h = req.get("authorization") || "";
    if (h.startsWith("Bearer ")) {
      let t = null; try { t = jwt.verify(h.slice(7), secreto); } catch {}
      if (t?.role === "admin") req.quien = { rol: "admin", id: "admin" };
      else if (t?.role === "driver") {
        const c = await store.get("credenciales", t.sub);
        // Si la cooperativa cambió la contraseña o quitó al taxista, la sesión deja de servir.
        if (c && c.creado === t.v && d.taxistas.has(t.sub)) req.quien = { rol: "conductor", id: t.sub };
      } else if (t?.role === "passenger") {
        const p = await store.get("pasajeros", t.sub);
        if (p && p.v === t.v) req.quien = { rol: "pasajero", id: t.sub, datos: p };
      }
    }
    next();
  }));
  const solo = (...roles) => (req, res, next) => roles.includes(req.quien?.rol) ? next() : res.status(req.quien ? 403 : 401).json({ error: "Vuelve a entrar a tu cuenta." });
  const ok = res => res.json({ ok: true });

  app.get("/healthz", (_req, res) => res.send("ok"));

  // ---------- Público ----------
  app.get("/api/config", (_req, res) => res.json({
    centro: geo.CENTRO, mapa: MAPA, central, demo: demo || null, push: push.publica,
    tarifas: { ...tarifas, noche: T.esNoche(tarifas), mostrar: !!tarifas.mostrar, minimo: tarifas.mostrar ? T.estimar(0, tarifas).valor : null }
  }));
  const directorio = () => [...d.taxistas.values()].map(t => d.perfil(t));
  app.get("/api/taxistas", (_req, res) => res.json(directorio()));
  app.get("/api/taxistas/:id", a(async (req, res) => {
    const t = d.taxistas.get(req.params.id); if (!t) throw new Fallo(404, "Ese taxista ya no está en la cooperativa.");
    const vs = await store.buscar("viajes", { conductorId: t.id, estado: "finalizado" }, { orden: "creado", limite: 80 });
    const resenas = vs.filter(v => v.data.calif?.alConductor?.comentario).slice(0, 15)
      .map(({ data: v }) => ({ nombre: primerNombre(v.pasajero.nombre), estrellas: v.calif.alConductor.estrellas, comentario: v.calif.alConductor.comentario, t: v.calif.alConductor.t }));
    const reparto = [5, 4, 3, 2, 1].map(n => vs.filter(v => v.data.calif?.alConductor?.estrellas === n).length);
    res.json({ ...d.perfil(t), resenas, reparto, confirmado: rostros.confirmadoHoy(t.id) });
  }));
  const puntoTexto = s => { const [lat, lng] = String(s || "").split(","); return lng === undefined ? null : geo.punto({ lat, lng }); };
  app.get("/api/cerca", (req, res) => { const p = puntoTexto(req.query.p); res.json(d.cerca(p || geo.CENTRO, req.quien?.rol === "pasajero")); });
  app.get("/api/buscar", a(async (req, res) => {
    limite("geo" + req.ip, 240, 60000);
    const q = str(req.query.q, 80); if (q.length < 3) return res.json([]);
    try { res.json(await geo.buscar(q)); } catch { res.json([]); }        // sin el buscador externo siguen los lugares guardados
  }));
  app.get("/api/lugar", a(async (req, res) => {
    limite("geo" + req.ip, 240, 60000);
    const p = puntoTexto(req.query.p); if (!p) return res.json(null);
    try { res.json(await geo.inverso(p)); } catch { res.json(null); }
  }));
  app.get("/api/cotizar", a(async (req, res) => {
    limite("geo" + req.ip, 240, 60000);
    const de = puntoTexto(req.query.de), hasta = puntoTexto(req.query.a);
    if (!de || !hasta) throw new Fallo(400, "Elige el punto de recogida y el destino.");
    const r = await geo.ruta(de, hasta);
    res.json({ ...r, precio: tarifas.mostrar ? T.estimar(r.metros, tarifas) : null });
  }));
  app.get("/api/foto/:id", a(async (req, res) => {
    const f = idOk(req.params.id) && await store.get("fotos", req.params.id);
    if (!f) return res.status(404).end();
    res.set({ "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable" }).send(Buffer.from(f.datos, "base64"));
  }));
  // Seguir el viaje de un familiar: el enlace secreto es el permiso.
  const porEnlace = async t => {
    if (!/^[a-f0-9]{24}$/.test(t || "")) return null;
    for (const v of d.viajes.values()) if (v.compartir === t) return v;
    const r = await store.findOne("viajes", "compartir", t); return r && { id: r.id, ...r.data };
  };
  app.get("/api/seguir/:t", a(async (req, res) => {
    limite("seg" + req.ip, 60, 60000);
    const v = await porEnlace(req.params.t);
    if (!v || Date.now() - v.creado > 24 * 3600000) throw new Fallo(404, "Este enlace ya no está disponible.");
    res.json(d.vistaSeguidor(v));
  }));

  // ---------- Avisos en vivo ----------
  app.post("/api/eventos/boleto", (req, res) => res.json({ t: avisos.boleto(req.quien && { rol: req.quien.rol, id: req.quien.id }) }));
  app.get("/api/eventos", a(async (req, res) => {
    if (req.query.seguir) { const v = await porEnlace(req.query.seguir); if (!v) return res.status(404).end(); return avisos.conectar(req, res, { rol: "seguidor", id: v.id }); }
    avisos.conectar(req, res, avisos.canjear(req.query.t));
  }));

  // ---------- Cuentas ----------
  const firmar = (role, sub, v, dias) => jwt.sign({ role, sub, v }, secreto, { expiresIn: dias + "d" });
  // En redes móviles muchas personas comparten la misma IP: el límite estricto es por cuenta.
  const limiteLogin = (req, cuenta) => { limite("login" + req.ip, 80, 600000); limite("login" + req.ip + cuenta, 10, 600000); };
  const VACIO = bcrypt.hashSync(crypto.randomBytes(8).toString("hex"), 10);   // compara siempre, exista o no la cuenta

  app.post("/api/admin/login", (req, res) => {
    limite("login" + req.ip, 12, 600000);
    const x = Buffer.from(String(req.body?.clave || "")), y = Buffer.from(adminClave || "");
    if (!y.length || x.length !== y.length || !crypto.timingSafeEqual(x, y)) throw new Fallo(401, "Clave de administración incorrecta.");
    res.json({ token: jwt.sign({ role: "admin" }, secreto, { expiresIn: "30d" }) });
  });
  app.post("/api/login", a(async (req, res) => {
    const usuario = str(req.body?.usuario, 24).toLowerCase(); limiteLogin(req, usuario);
    const f = usuario ? await store.findOne("credenciales", "usuario", usuario) : null;
    const bien = await bcrypt.compare(String(req.body?.clave || ""), f?.data.hash || VACIO);
    if (!bien || !f || !d.taxistas.has(f.id)) throw new Fallo(401, "Usuario o contraseña incorrectos. Revisa los datos que te dio la cooperativa.");
    res.json({ id: f.id, token: firmar("driver", f.id, f.data.creado, 90) });
  }));

  const claveOk = c => typeof c === "string" && c.length >= 6 && c.length <= 60;
  app.post("/api/pasajeros", a(async (req, res) => {
    limite("reg" + req.ip, 40, 3600000);
    const nombre = str(req.body?.nombre, 60), tel = telefono(req.body?.telefono), clave = req.body?.clave;
    if (nombre.length < 2) throw new Fallo(400, "Escribe tu nombre.");
    if (!tel) throw new Fallo(400, "Escribe tu celular completo, por ejemplo 099 123 4567.");
    if (!claveOk(clave)) throw new Fallo(400, "La contraseña necesita al menos 6 caracteres.");
    bloqueos.exigir(tel);
    if (await store.findOne("pasajeros", "telefono", tel)) throw new Fallo(409, "Ese número ya tiene cuenta. Entra con tu contraseña.");
    const id = newId(), v = Date.now();
    try { await store.set("pasajeros", id, { nombre, telefono: tel, hash: await bcrypt.hash(clave, 10), v, creado: v, favoritos: [], lugares: {}, emergencia: null, foto: 0, viajes: 0 }); }
    catch (e) { if (e.code === 11000) throw new Fallo(409, "Ese número ya tiene cuenta. Entra con tu contraseña."); throw e; }
    res.json({ token: firmar("passenger", id, v, 180) });
  }));
  app.post("/api/pasajeros/login", a(async (req, res) => {
    const tel = telefono(req.body?.telefono); limiteLogin(req, tel);
    const f = tel ? await store.findOne("pasajeros", "telefono", tel) : null;
    const bien = await bcrypt.compare(String(req.body?.clave || ""), f?.data.hash || VACIO);
    if (!bien || !f) throw new Fallo(401, "Celular o contraseña incorrectos.");
    res.json({ token: firmar("passenger", f.id, f.data.v, 180) });
  }));

  // ---------- Pasajero ----------
  const soyPasajero = p => ({
    id: p.id, nombre: p.nombre, telefono: p.telefono, foto: p.foto || 0, favoritos: p.favoritos || [], lugares: p.lugares || {}, emergencia: p.emergencia || null,
    estrellas: promedio(p.calif), viajes: p.viajes || 0, creado: p.creado
  });
  app.get("/api/pasajeros/yo", solo("pasajero"), a(async (req, res) => {
    const v = d.viajeDePasajero(req.quien.id);
    res.json({ yo: soyPasajero({ id: req.quien.id, ...req.quien.datos }), viaje: v ? d.vistaPasajero(v) : null, reservas: reservas.de(req.quien.id) });
  }));
  app.patch("/api/pasajeros/yo", solo("pasajero"), a(async (req, res) => {
    const b = req.body || {}, o = {};
    if ("nombre" in b) { o.nombre = str(b.nombre, 60); if (o.nombre.length < 2) throw new Fallo(400, "Escribe tu nombre."); }
    if ("emergencia" in b) {
      const tel = telefono(b.emergencia?.telefono), nombre = str(b.emergencia?.nombre, 40);
      if (b.emergencia && (!tel || !nombre)) throw new Fallo(400, "Escribe el nombre y el celular de tu contacto.");
      o.emergencia = b.emergencia ? { nombre, telefono: tel } : null;
    }
    if ("lugares" in b) {
      o.lugares = {};
      for (const k of ["casa", "trabajo"]) { const p = geo.punto(b.lugares?.[k]); if (p) o.lugares[k] = { ...p, nombre: str(b.lugares[k].nombre, 80) || "Punto en el mapa", referencia: str(b.lugares[k].referencia, 140) }; }
    }
    if ("favoritos" in b) o.favoritos = (Array.isArray(b.favoritos) ? b.favoritos : []).filter(id => d.taxistas.has(id)).slice(0, 50);
    if (Object.keys(o).length) await store.update("pasajeros", req.quien.id, o);
    res.json({ yo: soyPasajero({ id: req.quien.id, ...req.quien.datos, ...o }) });
  }));
  app.delete("/api/pasajeros/yo", solo("pasajero"), a(async (req, res) => {
    if (d.viajeDePasajero(req.quien.id)) throw new Fallo(409, "Termina o cancela tu viaje antes de borrar la cuenta.");
    const suyos = await store.buscar("viajes", { pasajeroId: req.quien.id }, { limite: 5000 });
    // Los viajes quedan para las cuentas de la cooperativa, pero sin datos de la persona.
    for (const v of suyos) await store.update("viajes", v.id, { pasajero: { nombre: "Cuenta borrada", telefono: "" }, pasajeroId: "borrado", chat: [], origen: null, destino: null, ruta: null, nota: "" });
    await reservas.borrarDe(req.quien.id); await push.quitar(req.quien.id);
    await store.delete("fotos", req.quien.id); await store.delete("pasajeros", req.quien.id);
    ok(res);
  }));
  app.get("/api/pasajeros/viajes", solo("pasajero"), a(async (req, res) => {
    const vs = await store.buscar("viajes", { pasajeroId: req.quien.id, estado: { $in: ["finalizado", "cancelado"] } }, { orden: "creado", limite: 40 });
    res.json(vs.map(v => ({ ...d.vistaPasajero({ id: v.id, ...v.data }), chat: undefined })));
  }));
  const lugar = p => { const q = geo.punto(p); return q && { ...q, nombre: str(p.nombre, 100) || "Punto en el mapa" }; };
  const puntos = b => { const destino = lugar(b.destino); if (b.destino && !destino) throw new Fallo(400, "Ese destino está fuera de la zona de servicio."); return { origen: lugar(b.origen), destino }; };
  app.post("/api/viajes", solo("pasajero"), a(async (req, res) => {
    bloqueos.exigir(req.quien.datos.telefono); limite("pedir" + req.quien.id, 15, 3600000);
    const b = req.body || {};
    const v = await d.pedir({ id: req.quien.id, ...req.quien.datos }, { ...puntos(b), referencia: b.referencia, nota: b.nota, pago: b.pago, preferido: b.preferido ? String(b.preferido) : null });
    res.json(d.vistaPasajero(v));
  }));

  app.post("/api/reservas", solo("pasajero"), a(async (req, res) => {
    bloqueos.exigir(req.quien.datos.telefono); limite("reservar" + req.quien.id, 20, 3600000); const b = req.body || {};
    res.json(await reservas.crear({ id: req.quien.id, ...req.quien.datos }, { ...puntos(b), referencia: b.referencia, pago: b.pago, para: b.para }));
  }));
  app.delete("/api/reservas/:id", solo("pasajero", "admin"), a(async (req, res) => { await reservas.cancelar(req.quien, req.params.id); ok(res); }));
  app.post("/api/pasajeros/clave", solo("pasajero"), a(async (req, res) => {
    limiteLogin(req, req.quien.id); const { actual, nueva } = req.body || {};
    if (!(await bcrypt.compare(String(actual || ""), req.quien.datos.hash))) throw new Fallo(400, "La contraseña actual no es correcta.");
    if (!claveOk(nueva)) throw new Fallo(400, "La contraseña nueva necesita al menos 6 caracteres.");
    const v = Date.now(); await store.update("pasajeros", req.quien.id, { hash: await bcrypt.hash(nueva, 10), v });
    res.json({ token: firmar("passenger", req.quien.id, v, 180) });
  }));

  // ---------- Avisos al celular ----------
  app.post("/api/avisos", solo("pasajero", "conductor"), a(async (req, res) => { limite("avisos" + req.quien.id, 60, 3600000); if (!(await push.agregar(req.quien.id, req.body))) throw new Fallo(400, "Este navegador no permite recibir avisos."); ok(res); }));
  app.delete("/api/avisos", solo("pasajero", "conductor"), a(async (req, res) => { await push.quitar(req.quien.id, String(req.body?.endpoint || "")); ok(res); }));

  // ---------- Durante el viaje (pasajero y conductor) ----------
  async function miViaje(req) {
    const id = req.params.id, { rol, id: yo } = req.quien;
    let v = d.viajes.get(id);
    if (!v && idOk(id)) { const g = await store.get("viajes", id); v = g && { id, ...g }; }
    if (!v || (rol === "pasajero" ? v.pasajeroId : v.conductorId) !== yo) throw new Fallo(404, "No encontramos ese viaje.");
    return v;
  }
  const partes = solo("pasajero", "conductor");
  app.get("/api/viajes/:id", partes, a(async (req, res) => { const v = await miViaje(req); res.json(req.quien.rol === "pasajero" ? d.vistaPasajero(v) : d.vistaConductor(v)); }));
  app.post("/api/viajes/:id/mensajes", partes, a(async (req, res) => { limite("chat" + req.quien.id, 40, 60000); res.json(d.mensaje(req.quien.rol, await miViaje(req), req.body?.texto)); }));
  app.post("/api/viajes/:id/leido", partes, a(async (req, res) => { d.leer(req.quien.rol, await miViaje(req)); ok(res); }));
  app.post("/api/viajes/:id/escribiendo", partes, a(async (req, res) => { d.escribiendo(req.quien.rol, await miViaje(req)); ok(res); }));
  app.post("/api/viajes/:id/calificar", partes, a(async (req, res) => { await d.calificar(req.quien.rol, req.quien.id, await miViaje(req), req.body || {}); ok(res); }));
  app.post("/api/viajes/:id/alerta", partes, a(async (req, res) => {
    const v = await miViaje(req); if (!d.viajes.has(v.id)) throw new Fallo(409, "El viaje ya terminó.");
    d.alerta(req.quien.rol, v); ok(res);
  }));
  app.post("/api/viajes/:id/cancelar", solo("pasajero", "conductor", "admin"), a(async (req, res) => { await d.cancelar(req.quien, req.params.id, req.body?.motivo); ok(res); }));

  // ---------- Conductor ----------
  const conductor = solo("conductor");
  app.post("/api/viajes/:id/reportar", conductor, a(async (req, res) => { limite("reportar" + req.quien.id, 10, 3600000); await bloqueos.reportar(await miViaje(req), req.body?.motivo); ok(res); }));
  const yoDe = req => ({ ...d.perfil(d.taxistas.get(req.quien.id)), rostro: rostros.paraTaxista(req.quien.id, sesion(req)) });
  app.get("/api/conductor/yo", conductor, (req, res) => {
    const id = req.quien.id, v = d.viajeDeConductor(id), o = d.ofertaDe(id);
    res.json({ yo: yoDe(req), viaje: v ? d.vistaConductor(v) : null, oferta: o ? d.vistaOferta(o) : null });
  });
  app.patch("/api/conductor/yo", conductor, a(async (req, res) => {
    await store.update("taxistas", req.quien.id, limpiarTaxista(req.body || {}, false));
    await d.recargarTaxista(req.quien.id);
    res.json({ yo: yoDe(req) });
  }));
  app.put("/api/conductor/estado", conductor, a(async (req, res) => {
    const e = req.body?.estado; if (!ESTADOS.includes(e)) throw new Fallo(400, "Estado no válido.");
    if (d.viajeDeConductor(req.quien.id)) throw new Fallo(409, "Termina el viaje en curso antes de cambiar tu estado.");
    if (e === "disponible") rostros.exigir(req.quien.id, sesion(req));
    await d.ponerEstado(req.quien.id, e); ok(res);
  }));
  app.post("/api/conductor/rostro", conductor, a(async (req, res) => { limite("rostro" + req.quien.id, 10, 600000); await rostros.registrar(req.quien.id, sesion(req), req.body); res.json({ yo: yoDe(req) }); }));
  app.post("/api/conductor/rostro/confirmar", conductor, a(async (req, res) => { limite("rostro" + req.quien.id, 10, 600000); await rostros.confirmar(req.quien.id, sesion(req), req.body); res.json({ yo: yoDe(req) }); }));
  app.post("/api/conductor/posicion", conductor, a(async (req, res) => {
    const p = geo.punto(req.body); if (!p) throw new Fallo(400, "Ubicación no válida.");
    d.posicion(req.quien.id, p, req.body.rumbo == null ? NaN : Number(req.body.rumbo)); res.status(204).end();
  }));
  app.post("/api/conductor/oferta/:id", conductor, a(async (req, res) => {
    if (req.body?.acepta === true) rostros.exigir(req.quien.id, sesion(req));
    const v = d.responder(req.quien.id, req.params.id, req.body?.acepta === true); res.json({ viaje: v ? d.vistaConductor(v) : null });
  }));
  app.post("/api/viajes/:id/avanzar", conductor, a(async (req, res) => { const v = await d.avanzar(req.quien.id, req.params.id, req.body?.a, req.body?.precio); res.json({ viaje: d.vistaConductor(v) }); }));
  app.get("/api/conductor/ganancias", conductor, a(async (req, res) => {
    const desde = Date.now() - 7 * 86400000;
    const vs = await store.buscar("viajes", { conductorId: req.quien.id, estado: "finalizado", creado: { $gte: desde } }, { orden: "creado", limite: 500 });
    res.json(vs.map(({ id, data: v }) => ({ id, t: v.tiempos.fin || v.creado, precio: v.precioFinal ?? null, pago: v.pago, metros: v.metros, origen: v.origen?.nombre || "", destino: v.destino?.nombre || "", pasajero: primerNombre(v.pasajero.nombre), estrellas: v.calif?.alConductor?.estrellas || 0 })));
  }));

  // ---------- Fotos de perfil ----------
  const cuerpoFoto = express.raw({ type: "image/jpeg", limit: "200kb" });
  app.put("/api/foto/:id?", solo("pasajero", "conductor", "admin"), cuerpoFoto, a(async (req, res) => {
    const { rol } = req.quien, id = rol === "admin" ? String(req.params.id || "") : req.quien.id, f = req.body;
    if (!Buffer.isBuffer(f) || f.length < 100 || f[0] !== 0xff || f[1] !== 0xd8 || f[2] !== 0xff) throw new Fallo(400, "La foto no se pudo leer. Prueba con otra.");
    if (rol === "admin" && !d.taxistas.has(id)) throw new Fallo(404, "Ese taxista ya no existe.");
    const v = Date.now();
    await store.set("fotos", id, { datos: f.toString("base64"), v });
    await store.update(rol === "pasajero" ? "pasajeros" : "taxistas", id, { foto: v });
    if (rol !== "pasajero") await d.recargarTaxista(id);
    res.json({ foto: v });
  }));

  // ---------- Administración ----------
  const admin = solo("admin");
  app.get("/api/admin/resumen", admin, a(async (_req, res) => {
    const e = T.enEcuador(), hoy = Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate()) + 5 * 3600000;
    const [vs, cr] = await Promise.all([store.buscar("viajes", { creado: { $gte: hoy - 6 * 86400000 } }, { orden: "creado", limite: 3000 }), store.list("credenciales")]);
    const usuarios = Object.fromEntries(cr.map(c => [c.id, c.data.usuario]));
    const todos = vs.map(v => d.vistaAdmin(d.viajes.get(v.id) || { id: v.id, ...v.data }));
    const dias = Array.from({ length: 7 }, (_, i) => { const t = hoy - (6 - i) * 86400000, l = todos.filter(v => v.creado >= t && v.creado < t + 86400000); return { t, viajes: l.filter(v => v.estado === "finalizado").length, sinTaxi: l.filter(v => v.estado === "sin_taxi").length, total: +l.reduce((s, v) => s + (v.estado === "finalizado" ? v.precioFinal || 0 : 0), 0).toFixed(2) }; });
    res.json({
      taxistas: directorio().map(t => ({ ...t, usuario: usuarios[t.id] || "", pos: d.posicionFresca(t.id), rostro: rostros.paraCentral(t.id) })), pedirRostro: rostros.pedir, dias,
      activos: [...d.viajes.values()].map(v => d.vistaAdmin(v)), recientes: todos.slice(0, 60), reservas: reservas.todas(), reportes: bloqueos.pendientes(), bloqueados: bloqueos.todos(), tarifas, central
    });
  }));
  app.get("/api/admin/reporte", admin, a(async (req, res) => { res.json(await reporte(store, d.taxistas.values(), String(req.query.periodo || ""))); }));
  app.post("/api/admin/taxistas", admin, a(async (req, res) => {
    const x = limpiarTaxista(req.body || {}, true);
    if (!x.nombre || (x.telefono || "").replace(/\D/g, "").length < 8) throw new Fallo(400, "Escribe el nombre y un teléfono de al menos 8 dígitos.");
    const id = newId(); await store.set("taxistas", id, { ...x, creado: Date.now() }); await d.recargarTaxista(id); await d.ponerEstado(id, "no");
    res.json({ id });
  }));
  const existe = req => { if (!d.taxistas.has(req.params.id)) throw new Fallo(404, "Ese taxista ya no existe."); return req.params.id; };
  app.patch("/api/admin/taxistas/:id", admin, a(async (req, res) => {
    const id = existe(req), x = limpiarTaxista(req.body || {}, true);
    if ("nombre" in x && !x.nombre) throw new Fallo(400, "Escribe el nombre.");
    if ("telefono" in x && x.telefono.replace(/\D/g, "").length < 8) throw new Fallo(400, "El teléfono necesita al menos 8 dígitos.");
    if (Object.keys(x).length) await store.update("taxistas", id, x); await d.recargarTaxista(id); ok(res);
  }));
  app.put("/api/admin/taxistas/:id/estado", admin, a(async (req, res) => {
    const id = existe(req); if (!ESTADOS.includes(req.body?.estado)) throw new Fallo(400, "Estado no válido.");
    if (d.viajeDeConductor(id)) throw new Fallo(409, "Ese taxista tiene un viaje en curso.");
    if (req.body.estado === "disponible") rostros.exigir(id);
    await d.ponerEstado(id, req.body.estado); ok(res);
  }));
  app.put("/api/admin/rostro", admin, a(async (req, res) => { await rostros.activar(req.body?.pedir === true); ok(res); }));
  app.get("/api/admin/taxistas/:id/rostro", admin, a(async (req, res) => { res.set("Cache-Control", "no-store").json({ foto: await rostros.foto(existe(req)) }); }));
  app.post("/api/admin/taxistas/:id/rostro/permitir", admin, a(async (req, res) => { await rostros.permitir(existe(req)); ok(res); }));
  app.delete("/api/admin/taxistas/:id/rostro", admin, a(async (req, res) => { await rostros.borrar(existe(req)); ok(res); }));
  app.put("/api/admin/taxistas/:id/acceso", admin, a(async (req, res) => {
    const id = existe(req), usuario = str(req.body?.usuario, 24).toLowerCase(), clave = req.body?.clave;
    if (!/^[a-z0-9]{3,24}$/.test(usuario)) throw new Fallo(400, "El usuario lleva de 3 a 24 letras minúsculas o números.");
    if (!claveOk(clave)) throw new Fallo(400, "La contraseña necesita al menos 6 caracteres.");
    const otro = await store.findOne("credenciales", "usuario", usuario); if (otro && otro.id !== id) throw new Fallo(409, "Ese usuario ya lo tiene otro taxista.");
    await store.set("credenciales", id, { usuario, hash: await bcrypt.hash(clave, 10), creado: Date.now() }); ok(res);
  }));
  app.delete("/api/admin/taxistas/:id", admin, a(async (req, res) => {
    const id = existe(req); if (d.viajeDeConductor(id)) throw new Fallo(409, "Ese taxista tiene un viaje en curso.");
    for (const c of ["taxistas", "estados", "credenciales", "fotos"]) await store.delete(c, id);
    await rostros.borrar(id); await push.quitar(id);
    await d.recargarTaxista(id); ok(res);
  }));
  // Un pasajero que olvidó su contraseña llama a la central. No hay SMS: la central confirma quién es.
  app.get("/api/admin/pasajeros", admin, a(async (req, res) => {
    const tel = telefono(req.query.tel), f = tel && await store.findOne("pasajeros", "telefono", tel);
    if (!f) throw new Fallo(404, "No hay una cuenta con ese celular."); res.json({ id: f.id, nombre: f.data.nombre, telefono: f.data.telefono, viajes: f.data.viajes || 0, creado: f.data.creado, bloqueado: bloqueos.tiene(tel) });
  }));
  app.post("/api/admin/bloqueos", admin, a(async (req, res) => { const tel = telefono(req.body?.telefono); if (!tel) throw new Fallo(400, "Escribe el celular completo, por ejemplo 099 123 4567."); await bloqueos.bloquear(tel, req.body?.motivo); ok(res); }));
  app.delete("/api/admin/bloqueos/:tel", admin, a(async (req, res) => { await bloqueos.desbloquear(req.params.tel); ok(res); }));
  app.delete("/api/admin/reportes/:id", admin, a(async (req, res) => { await bloqueos.cerrarReporte(req.params.id, "descartado"); ok(res); }));
  app.put("/api/admin/pasajeros/:id/clave", admin, a(async (req, res) => {
    const { id } = req.params; if (!claveOk(req.body?.clave)) throw new Fallo(400, "La contraseña necesita al menos 6 caracteres.");
    if (!idOk(id) || !(await store.update("pasajeros", id, { hash: await bcrypt.hash(req.body.clave, 10), v: Date.now() }))) throw new Fallo(404, "Esa cuenta ya no existe.");
    await push.quitar(id); ok(res);
  }));
  app.put("/api/admin/tarifas", admin, a(async (req, res) => { const m = req.body?.mostrar === true; tarifas = T.limpiar({ ...(m ? req.body : tarifas), mostrar: m, ejemplo: m ? false : tarifas.ejemplo, calculoEjemplo: m ? false : tarifas.calculoEjemplo }); await store.set("config", "tarifas", tarifas); avisos.todos("config"); ok(res); }));
  app.put("/api/admin/central", admin, a(async (req, res) => {
    const b = req.body || {}, fb = str(b.facebook, 200);
    central = { telefono: str(b.telefono, 25), whatsapp: str(b.whatsapp, 25), facebook: /^https:\/\//.test(fb) ? fb : "", confirmado: true };
    await store.set("config", "central", central); avisos.todos("config"); ok(res);
  }));

  app.use("/api", (_req, res) => res.status(404).json({ error: "No existe." }));
  app.use(express.static(publico, { extensions: ["html"], setHeaders: (res, f) => { if (/[\\/](fonts|vendor|img)[\\/]/.test(f)) res.set("Cache-Control", "public, max-age=604800"); else res.set("Cache-Control", "no-cache"); } }));

  app.use((err, _req, res, _next) => {
    if (res.headersSent) return res.end();
    if (err instanceof Fallo) return res.status(err.codigo).json({ error: err.message });
    if (err.type === "entity.too.large") return res.status(413).json({ error: "El archivo es muy grande." });
    if (err.status === 400) return res.status(400).json({ error: "Datos no válidos." });
    console.error(err); res.status(500).json({ error: "Algo falló en el servidor. Intenta de nuevo." });
  });

  const reloj = setInterval(() => { d.revisar(); rostros.revisar(); }, op?.relojMs || 1000), resv = setInterval(() => reservas.revisar().catch(e => console.error("Reservas:", e.message)), op?.relojMs || 5000), sinc = setInterval(() => d.sincronizar().catch(() => {}), 60000);
  return { app, despacho: d, reservas, push, parar() { clearInterval(reloj); clearInterval(resv); clearInterval(sinc); for (const c of avisos.clientes) c.res.end(); } };
}

module.exports = { crearApp, telefono, limpiarTaxista };
