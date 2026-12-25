// Pantalla del taxista: recibir pedidos, llevar el viaje paso a paso, chatear, ver ganancias y editar su perfil.
/* global qrcode */
import { $, $$, esc, digitos, primerNombre, guardado, dinero, distTxt, unosMin, minTxt, llegaTxt, horaTxt, SERVICIOS, ESTADO, ico, crearApi, conectar, toast, ventana, confirmar, hacer, copiar, avatar, estrella, puerta, elegirFoto, sonar, distancia, segundosA, restante, cambiarTema, cartelDemo, portada } from "./comun.js";
import { estadoAvisos, renovarAvisos, quitarAvisos, tarjetaAvisos, escucharActivar, tarjetaInstalar } from "./celular.js";
import { crearMapa } from "./mapa.js";
import { crearHoja } from "./hoja.js";
import { crearChat } from "./chat.js";
import { reconocer, tarjetaRostro } from "./rostro.js";

const s = { cfg: null, yo: null, viaje: null, oferta: null, pos: null, vista: "manejar", gps: "pidiendo", ganancias: null };
const raiz = $("#raiz");
const token = () => guardado.get("sesionTaxista")?.token;
const api = crearApi(token, () => { if (token()) { guardado.set("sesionTaxista", null); location.reload(); } });
let m, hoja, chat, dOferta, timbre, vence, cambiosOferta = 0, cortar;
const VISTAS_OK = ["manejar", "ganancias", "perfil"];

// ---------- Entrada ----------
function entrada() {
  raiz.innerHTML = `<main class="entrada">${portada("Hola, compañero taxista", "", { antes: `<img src="img/sello.png" alt="Cooperativa en Taxi Los Jardines" width="64" height="64">` })}<p class="gris">Entra con el usuario y la contraseña que te dio la cooperativa.</p>
    <form class="pila" novalidate><div class="campo"><label for="u">Usuario</label><input id="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="24"></div>
    <div class="campo"><label for="c">Contraseña</label><input id="c" type="password" autocomplete="current-password" maxlength="60"></div><p class="error" role="alert" hidden></p>
    <button class="btn pri alto ancho">Entrar</button>${s.cfg.demo ? `<button type="button" class="btn ancho" data-demo>Usar la cuenta de prueba</button>` : ""}</form>
    <div class="acciones"><a class="accion" href="/">${ico("usuario")}Soy pasajero</a><a class="accion" href="/panel">${ico("ayuda")}Modo administrador</a></div></main>`;
  const f = $("form"); f.onsubmit = e => { e.preventDefault(); $(".error", f).hidden = true; hacer($(".btn.pri", f), async () => { const r = await api("POST", "/api/login", { usuario: $("#u").value.trim(), clave: $("#c").value }); guardado.set("sesionTaxista", r); await iniciar(); }); };
  const d = $("[data-demo]"); if (d) d.onclick = () => { $("#u").value = s.cfg.demo.conductor.usuario; $("#c").value = s.cfg.demo.conductor.clave; f.requestSubmit(); };
}

// ---------- Ubicación: se envía mientras la pantalla está abierta ----------
let ultimoEnvio = 0, enviada = null, vigia = null, candado = null;
function nuevaPos(p, rumbo) {
  if (rumbo == null && s.pos && distancia(s.pos, p) > 8) { const r = Math.PI / 180; rumbo = (Math.atan2(p.lng - s.pos.lng, (p.lat - s.pos.lat)) / r + 360) % 360; }
  s.pos = { ...p, rumbo: rumbo ?? s.pos?.rumbo ?? 0 }; if (s.gps !== "bien") { s.gps = "bien"; pintar(); }
  enviarPos(); pintarMapa(false); actualizarTextos();
}
async function enviarPos(forzar) {
  const t = Date.now(); if (!s.pos || !s.yo || (s.yo.estado === "no" && !s.viaje)) return;
  if (!forzar && (t - ultimoEnvio < 3500 || (enviada && distancia(enviada, s.pos) < 10 && t - ultimoEnvio < 20000))) return;
  ultimoEnvio = t; enviada = s.pos; await api("POST", "/api/conductor/posicion", s.pos).catch(() => {});
}
function vigilar() {
  if (vigia != null) navigator.geolocation.clearWatch(vigia);
  if (!navigator.geolocation) { s.gps = "sin"; return pintar(); }
  vigia = navigator.geolocation.watchPosition(p => {
    const q = { lat: p.coords.latitude, lng: p.coords.longitude };
    if (s.cfg.demo && distancia(q, s.cfg.centro) > 45000) { if (s.gps !== "bien") { s.gps = "lejos"; pintar(); } return; }
    nuevaPos(q, p.coords.speed > 1.5 ? p.coords.heading : null);
  }, e => { if (s.gps !== "bien" || e.code === 1) { s.gps = e.code === 1 ? "negada" : "sin"; pintar(); } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
setInterval(() => enviarPos(), 5000);
// Mantiene la pantalla encendida mientras trabaja: con el celular bloqueado no llegan los pedidos.
async function pantallaEncendida() {
  const quiere = !document.hidden && s.yo && (s.yo.estado !== "no" || s.viaje);
  try { if (quiere && !candado) { candado = await navigator.wakeLock?.request("screen"); candado?.addEventListener("release", () => { candado = null; }); } else if (!quiere && candado) await candado.release(); } catch {}
}
document.addEventListener("visibilitychange", () => { pantallaEncendida(); if (!document.hidden) enviarPos(true); });

// Solo en la demostración: ubicación de prueba que recorre la ruta del viaje.
let sim = null;
function ubicacionDePrueba() {
  if (vigia != null) { navigator.geolocation.clearWatch(vigia); vigia = null; }
  let clave = "", k = 0; nuevaPos({ lat: 0.33342, lng: -79.4721 }, 200);
  sim = setInterval(() => {
    const v = s.viaje, l = v && (v.estado === "en_camino" ? v.recogida?.linea : v.estado === "en_viaje" ? v.ruta : null); if (!l) return;
    if (clave !== v.id + v.estado) { clave = v.id + v.estado; k = 0; }
    let falta = 45; while (falta > 0 && k < l.length) { const h = { lat: l[k][0], lng: l[k][1] }, t = distancia(s.pos, h), g = (Math.atan2(h.lng - s.pos.lng, h.lat - s.pos.lat) * 180 / Math.PI + 360) % 360; if (t <= falta) { s.pos = { ...h, rumbo: t > 1 ? g : s.pos.rumbo }; k++; falta -= t; } else { const f = falta / t; s.pos = { lat: s.pos.lat + (h.lat - s.pos.lat) * f, lng: s.pos.lng + (h.lng - s.pos.lng) * f, rumbo: g }; falta = 0; } }
    ultimoEnvio = 0; nuevaPos({ lat: s.pos.lat, lng: s.pos.lng }, s.pos.rumbo);
  }, 1100);
}

// ---------- Mapa ----------
const meta = () => s.viaje && (s.viaje.estado === "en_viaje" ? s.viaje.destino : s.viaje.origen);
function pintarMapa(enc = true) {
  if (!m) return; const v = s.viaje || s.oferta, va = s.viaje?.estado === "en_viaje";
  if (s.pos) m.auto("yo", s.pos);
  m.pin("origen", v && !va ? v.origen : null, { late: !!s.oferta && !s.viaje }); m.pin("destino", v?.destino || null);
  m.ruta(s.viaje ? (va ? v.ruta : v.recogida?.linea) : null);
  if (enc) m.encuadrar(v ? [s.pos, va ? null : v.origen, va ? v.destino : null] : [s.pos || s.cfg.centro], 16);
}

// ---------- Hoja ----------
const estadoSeg = () => `<div class="seg estado" role="radiogroup" aria-label="Mi estado">${["disponible", "carrera", "no"].map(k => `<button role="radio" data-a="estado" data-v="${k}" aria-checked="${s.yo.estado === k}">${ESTADO[k]}</button>`).join("")}</div>`;
const avisoGps = () => {
  if (s.gps === "bien" || s.yo.estado === "no") return "";
  const t = { pidiendo: ["Permite la ubicación", "Sin ella no te llegan pedidos."], negada: ["La ubicación está bloqueada", "Ábrela en los permisos del navegador para esta página y recarga."], sin: ["No encontramos tu ubicación", "Enciende el GPS del celular."], lejos: ["Estás fuera de Quinindé", "Para la demostración, usa la ubicación de prueba."] }[s.gps];
  return `<div class="nota roja"><b>${t[0]}</b><p>${t[1]}</p>${s.gps !== "negada" ? `<button class="enlace rojo" data-a="gps">Reintentar</button>` : ""}</div>`;
};
const demoBotones = () => (s.cfg.demo ? `<div class="nota azul pila"><p><b>Demostración</b></p>${s.gps !== "bien" ? `<button class="btn ancho" data-a="pruebaGps">Usar ubicación de prueba</button>` : s.yo.estado === "disponible" ? `<button class="btn ancho" data-a="pruebaPedido">Simular un pedido</button>` : `<p>Ponte Disponible para simular un pedido.</p>`}</div>` : "");
const avisoRostro = () => (s.yo.rostro?.pedir && !s.yo.rostro.ok ? `<div class="nota azul pila"><div><b>${s.yo.rostro.tiene ? "Confirma tu rostro" : "Registra tu rostro"}</b><p>La cooperativa lo pide ${s.yo.rostro.tiene ? "al empezar el día" : "una sola vez, y luego lo confirmas al empezar el día"}.</p></div><button class="btn ancho" data-a="rostro">${s.yo.rostro.tiene ? "Confirmar ahora" : "Registrar ahora"}</button></div>` : "");
function espera() {
  const e = s.yo.estado, hoy = (s.ganancias || []).filter(v => esHoy(v.t));
  const [t, x] = { disponible: ["Esperando pedidos", estadoAvisos() === "si" ? "Te avisaremos aunque bloquees el celular. Abre la aplicación de vez en cuando para actualizar tu ubicación." : "Deja esta pantalla abierta. Te sonará cuando alguien pida cerca."], carrera: ["Estás en carrera", "No recibes pedidos. Vuelve a Disponible al terminar."], no: ["No estás recibiendo pedidos", "Ponte Disponible cuando empieces a trabajar."] }[e];
  return `<div class="pila"><div data-corte="min">${estadoSeg()}</div><div data-corte="med" style="padding-inline:4px"><h2>${t}</h2><p class="gris chico">${x}</p></div>${avisoRostro()}${avisoGps()}${e === "no" ? "" : tarjetaAvisos("Recibe los pedidos aunque el celular esté bloqueado.")}
    <div class="cifras bloque"><div><b>${dinero(hoy.reduce((a, v) => a + v.precio, 0))}</b><span>hoy</span></div><div><b>${hoy.length}</b><span>${hoy.length === 1 ? "viaje" : "viajes"}</span></div><div><b>${s.yo.estrellas ? String(s.yo.estrellas).replace(".", ",") : "Nuevo"}</b><span>calificación</span></div></div>${demoBotones()}</div>`;
}
const PASO = { en_camino: ["llego", "Ya llegué"], llego: ["en_viaje", "Iniciar viaje"], en_viaje: ["finalizado", "Terminar viaje"] };
// Metros y segundos que faltan, por la ruta si se conoce.
function faltan() {
  const v = s.viaje, a = meta(), l = v.estado === "en_viaje" ? v.ruta : v.recogida?.linea; if (!s.pos || !a) return null;
  const m = (l && restante(l, s.pos)) ?? distancia(s.pos, a) * 1.35; return { m, seg: segundosA(m / 1.35) };
}
function titular() {
  const v = s.viaje, f = v.estado === "llego" ? null : faltan(), n = esc(primerNombre(v.pasajero.nombre));
  const t = v.estado === "llego" ? `Esperando a ${n}` : v.estado === "en_viaje" ? (v.destino ? `Hacia ${esc(v.destino.nombre)}` : `En viaje con ${n}`) : `Recoge a ${n}`;
  return `<div class="crece"><h2 aria-live="polite">${t}</h2>${f ? `<p class="gris">${distTxt(f.m)}, ${minTxt(f.seg)}</p>` : ""}</div>${f ? `<p class="hora">Llegas<b>${llegaTxt(f.seg)}</b></p>` : ""}`;
}
function enViaje() {
  const v = s.viaje, a = meta(), n = chat.sinLeer(v), p = v.pasajero;
  return `<div class="pila"><div class="pila" data-corte="min"><div class="llegada" id="titular">${titular()}</div><button class="btn pri alto ancho" data-a="avanzar">${PASO[v.estado][1]}</button></div>
    <div class="pila" data-corte="med">${v.estado !== "en_viaje" ? `<div class="nota">${v.reserva ? `<p><b>Reservado para las ${horaTxt(v.reserva)}</b></p>` : ""}<b>${esc(v.origen.nombre)}</b>${v.origen.referencia ? `<p>${esc(v.origen.referencia)}</p>` : ""}</div>` : ""}
    <div class="acciones">${a ? `<button class="accion" data-a="navegar">${ico("ir")}Navegar</button>` : ""}<button class="accion" data-a="chat">${ico("chat")}Chat${n ? `<span class="globo" aria-label="${n} sin leer">${n}</span>` : ""}</button><a class="accion" href="tel:+${digitos(p.telefono)}">${ico("tel")}Llamar</a><button class="accion rojo" data-a="ayuda">${ico("ayuda")}Ayuda</button></div></div>
    <div class="fila bloque">${avatar(p)}<div class="crece"><b>${esc(p.nombre)}</b><p class="gris chico">${datosCliente(p)}</p><p class="chico num">${esc(p.telefono)}</p></div><div style="text-align:right"><b class="num">${v.precio ? dinero(v.precio.valor) : "A convenir"}</b><p class="gris">${v.pago}</p></div></div>
    ${v.destino && v.estado !== "en_viaje" ? `<p class="gris">Destino: ${esc(v.destino.nombre)}${v.metros ? `, ${distTxt(v.metros)}` : ""}</p>` : !v.destino ? `<p class="gris">El pasajero te dirá el destino.</p>` : ""}
    ${v.estado !== "en_viaje" ? `<button class="enlace rojo" data-a="cancelar" style="justify-self:center">No puedo hacer este viaje</button>` : ""}</div>`;
}
function actualizarTextos() { const t = $("#titular"); if (t && s.viaje) t.innerHTML = titular(); }

function pintar(enc = false) {
  const h = $("#hoja"); if (!h || !s.yo) return;
  const man = s.vista === "manejar";
  h.hidden = !man; $("#pantalla").hidden = man; document.body.classList.toggle("sin-barra", man && !!s.viaje);
  hoja.pintar(s.viaje ? enViaje() : espera(), s.viaje ? s.viaje.estado : "espera");
  $("#pestanas").innerHTML = [["manejar", "Manejar", "auto"], ["ganancias", "Ganancias", "dinero"], ["perfil", "Mi perfil", "usuario"]].map(([k, t, i]) => `<a href="#${k}" ${k === s.vista ? 'aria-current="page"' : ""}>${ico(i, 23)}${t}</a>`).join("");
  pintarMapa(enc); pantallaEncendida();
}

// ---------- Pedido nuevo ----------
const datosCliente = p => `${p.estrellas ? estrella(p.estrellas) : "Sin calificar"}, ${p.viajes ? `${p.viajes} ${p.viajes === 1 ? "viaje" : "viajes"}` : "es su primer viaje"}`;
function mostrarOferta(o) {
  if (dOferta) { if (s.oferta?.id === o.id) return; quitarOferta(); } if (s.viaje) return;
  s.oferta = o; pintarMapa();
  const llama = () => sonar([988, 1319, 988, 1319], [250, 120, 250]); llama(); timbre = setInterval(llama, 2600);
  dOferta = ventana(`<div class="dlg"><div class="cuenta" style="--dur:${o.restante}ms"><i style="animation-duration:${o.restante}ms"></i></div>
    <div><p class="gris">${o.reserva ? `Reserva para las ${horaTxt(o.reserva)}` : o.directo ? "Te eligió a ti" : "Pedido nuevo"}</p><h1>A ${distTxt(o.hasta.metros)}, ${unosMin(o.hasta.segundos)}</h1></div>
    <div class="nota fila">${avatar(o.pasajero)}<div class="crece"><b>${esc(o.pasajero.nombre)}</b><p class="gris chico">${datosCliente(o.pasajero)}</p></div></div>
    <div class="tramo"><p><i></i><span class="crece"><small>Recoger en</small><b>${esc(o.origen.nombre)}</b>${o.origen.referencia ? `<small>${esc(o.origen.referencia)}</small>` : ""}</span></p><p><i class="fin"></i><span class="crece"><small>Destino</small><b>${o.destino ? esc(o.destino.nombre) : "Te dirá el destino"}</b>${o.metros ? `<small>${distTxt(o.metros)}, ${unosMin(o.segundos)}</small>` : ""}</span></p></div>
    <div class="precio" style="justify-content:space-between"><span>${o.precio ? `<b>${dinero(o.precio.valor)}</b> <span class="gris">${o.destino ? "aprox." : "mínimo"}, ${o.pago}</span>` : `<strong>Valor a convenir</strong><span class="gris">, ${o.pago}</span>`}</span></div>
    <div class="par"><button class="btn alto" data-r="0">Rechazar</button><button class="btn pri alto" data-r="1">Aceptar</button></div></div>`, { fija: true });
  dOferta.setAttribute("aria-label", "Pedido nuevo"); $('[data-r="1"]', dOferta).focus({ focusVisible: false });
  // Cada ventana maneja su propio cierre: si el mismo pedido vuelve a llegar, la anterior no deja suelta a la nueva.
  const d = dOferta; let respondido = false;
  d.addEventListener("click", e => {
    const b = e.target.closest("[data-r]"); if (!b || respondido) return; respondido = true; clearInterval(timbre); const si = b.dataset.r === "1";
    if (!si) quitarOferta();
    hacer(b, async () => { try { const r = await api("POST", `/api/conductor/oferta/${o.id}`, { acepta: si }); if (dOferta === d) quitarOferta(); if (r.viaje) ponerViaje(r.viaje); else pintarMapa(); } catch (x) { if (dOferta === d) quitarOferta(); pintarMapa(); throw x; } });
  });
  // Por si el aviso de cierre no llega (sin internet): al vencer el tiempo se cierra sola.
  vence = setTimeout(() => { if (dOferta === d) { quitarOferta("Se acabó el tiempo para aceptar"); sincronizar(); } }, o.restante + 2500);
}
function quitarOferta(msg) {
  const d = dOferta; dOferta = null; s.oferta = null; clearInterval(timbre); clearTimeout(vence); d?.close();
  navigator.serviceWorker?.getRegistration().then(r => r?.getNotifications({ tag: "oferta" })).then(l => l?.forEach(n => n.close())).catch(() => {});
  if (msg) { toast(msg); pintarMapa(); }
}

function ponerViaje(v) {
  const antes = s.viaje?.estado; s.viaje = v; chat.poner(v);
  if (v && s.vista !== "manejar") location.hash = "#manejar"; pintar(v?.estado !== antes);
}
function alAviso(e) {
  if (e.tipo.startsWith("oferta")) cambiosOferta++;
  if (e.tipo === "oferta") mostrarOferta(e.oferta);
  else if (e.tipo === "oferta_fin" && s.oferta?.id === e.id) quitarOferta(e.motivo === "cancelado" ? "El pasajero canceló el pedido" : "Se acabó el tiempo para aceptar");
  else if (e.tipo === "viaje") ponerViaje(e.viaje);
  else if (e.tipo === "estado") { s.yo.estado = e.estado; pintar(); }
  else if (e.tipo === "rostro") sincronizar();
  else if (e.tipo === "viaje_fin" && s.viaje?.id === e.id) {
    const p = s.viaje.pasajero, id = s.viaje.id; chat.cerrar(); s.viaje = null; traerGanancias(); pintar(true);
    if (e.estado === "finalizado") calificar(id, p, e.precio);
    else if (e.por === "pasajero") { sonar([660, 440], 300); const d = ventana(`<p>${esc(primerNombre(p.nombre))} canceló el viaje. Ya estás disponible para otros pedidos.</p><button class="btn pri ancho" data-cierra>Entendido</button><button class="enlace rojo" data-falso style="justify-self:center">Reportar pedido falso</button>`, { titulo: "Viaje cancelado" }); $("[data-falso]", d).onclick = () => { d.close(); reportar(id); }; }
    else if (e.por === "central") toast("La central canceló el viaje");
  } else if (["mensaje", "leido", "escribiendo"].includes(e.tipo)) { if (chat.al(e, s.viaje) && !chat.abierto()) toast(`${primerNombre(s.viaje.pasajero.nombre)}: ${e.m.texto}`); if (e.tipo === "mensaje") pintar(); }
  else if (e.tipo === "config") api("GET", "/api/config").then(c => { s.cfg = c; });
}
// El taxista solo reporta: bloquear el número lo decide la central.
function reportar(id, activo) {
  const d = ventana(`<p>${activo ? "Se cancela el viaje y se avisa" : "Se avisa"} a la central, que decide si bloquea el número. ¿Qué pasó?</p><div class="pila">${[["nadie", "No había nadie"], ["no_contesta", "No contesta"], ["broma", "Fue una broma"]].map(([k, t]) => `<button class="btn ancho" data-q="${k}">${t}</button>`).join("")}</div><button class="enlace" data-cierra style="justify-self:center">No reportar</button>`, { titulo: "Reportar pedido falso" });
  d.addEventListener("click", e => { const b = e.target.closest("[data-q]"); if (b) hacer(b, async () => { await api("POST", `/api/viajes/${id}/reportar`, { motivo: b.dataset.q }); d.close(); toast("Reporte enviado a la central"); }); });
}
function calificar(id, p, precio) {
  const d = ventana(`${precio == null ? "" : `<p style="font-size:2.4rem;font-weight:700;line-height:1" class="num">${dinero(precio)}</p>`}<p>¿Cómo fue el viaje con ${esc(primerNombre(p.nombre))}?</p><div class="estrellas">${[1, 2, 3, 4, 5].map(i => `<button data-n="${i}" aria-label="${i} ${i === 1 ? "estrella" : "estrellas"}">${ico("estrella")}</button>`).join("")}</div><button class="btn ancho" data-cierra>Ahora no</button>`, { titulo: "Viaje terminado" });
  $(".estrellas", d).onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; $$("[data-n]", d).forEach(x => x.classList.toggle("on", +x.dataset.n <= +b.dataset.n)); hacer(b, async () => { await api("POST", `/api/viajes/${id}/calificar`, { estrellas: +b.dataset.n }); toast("Calificación enviada"); d.close(); }); };
}
async function sincronizar() {
  const antes = cambiosOferta, d = await api("GET", "/api/conductor/yo").catch(() => null); if (!d) return;
  s.yo = d.yo; const cambio = s.viaje?.estado !== d.viaje?.estado; if (s.viaje && !d.viaje) { chat.cerrar(); toast("El viaje ya terminó"); traerGanancias(); } s.viaje = d.viaje; if (d.viaje) chat.poner(d.viaje);
  // Si mientras tanto llegó un aviso en vivo, ese es más nuevo que esta respuesta.
  if (antes === cambiosOferta) { if (d.oferta) mostrarOferta(d.oferta); else if (dOferta) quitarOferta(); } pintar(cambio); enviarPos(true);
}

// ---------- Ganancias y perfil ----------
const esHoy = t => new Date(t).toDateString() === new Date().toDateString();
async function traerGanancias() { s.ganancias = await api("GET", "/api/conductor/ganancias").catch(() => s.ganancias); if (s.vista === "manejar") { if (!s.viaje) pintar(); } else if (s.vista === "ganancias") VISTAS.ganancias(); }
const VISTAS = {
  ganancias() {
    const l = s.ganancias || [], suma = x => x.reduce((a, v) => a + v.precio, 0), hoy = l.filter(v => esHoy(v.t)), dias = new Map();
    l.forEach(v => { const k = new Date(v.t).toDateString(); (dias.get(k) || dias.set(k, []).get(k)).push(v); });
    $("#pantalla").innerHTML = `<div class="pila-l">${portada("Tus ganancias", "Lo que anotaste al terminar cada viaje.")}<div class="bloque cifras"><div><b>${dinero(suma(hoy))}</b><span>hoy, ${hoy.length} ${hoy.length === 1 ? "viaje" : "viajes"}</span></div><div><b>${dinero(suma(l))}</b><span>7 días, ${l.length} ${l.length === 1 ? "viaje" : "viajes"}</span></div></div>
      ${[...dias].map(([k, vs]) => `<section class="bloque"><div class="fila" style="justify-content:space-between"><h2>${esHoy(k) ? "Hoy" : new Date(k).toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" })}</h2><b class="num">${dinero(suma(vs))}</b></div>
        <table><tbody>${vs.map(v => `<tr><td class="num gris">${horaTxt(v.t)}</td><td>${esc(v.destino || v.origen || "Viaje")}<br><span class="gris chico">${esc(v.pasajero)}, ${v.pago}${v.estrellas ? `, te dio ${v.estrellas} de 5` : ""}</span></td><td class="d">${v.precio == null ? `<span class="gris">Sin anotar</span>` : `<b>${dinero(v.precio)}</b>`}</td></tr>`).join("")}</tbody></table></section>`).join("")
      || `<div class="vacio"><b>Aún no hay viajes esta semana</b>Los viajes que termines aparecerán aquí con su valor.</div>`}</div>`;
  },
  perfil() {
    const y = s.yo;
    $("#pantalla").innerHTML = `<div class="pila-l">${portada("Tu perfil", "Así te ven los pasajeros.")}${puerta(y, { toca: false })}<p class="pie-l" style="margin-top:-16px">El nombre, la unidad, la placa y el vehículo los cambia la administración.</p>
      <div class="acciones"><button class="accion" data-a="foto">${ico("camara")}${y.foto ? "Cambiar foto" : "Subir foto"}</button><button class="accion" data-a="qr">${ico("qr")}Mi código QR</button><button class="accion" data-a="tema">${ico("luna")}Tema</button></div>
      ${tarjetaRostro(y.rostro)}${tarjetaInstalar("Queda con su ícono en tu celular y se abre como cualquier otra.")}
      <form class="bloque pila" id="fPerfil"><div class="campo"><label for="bio">Sobre ti</label><textarea id="bio" maxlength="280" placeholder="Conozco todos los barrios. Hago viajes a Esmeraldas con reserva.">${esc(y.bio)}</textarea></div>
      <div class="campo"><label for="hor">Horario</label><input id="hor" maxlength="60" placeholder="06:00 a 20:00" value="${esc(y.horario)}"></div>
      <div class="campo"><span class="rotulo">Lo que ofreces</span><div class="fichas dobla">${Object.entries(SERVICIOS).map(([k, t]) => `<button type="button" class="ficha" data-serv="${k}" aria-pressed="${y.servicios.includes(k)}">${t}</button>`).join("")}</div></div>
      <p class="error" role="alert" hidden></p><button class="btn pri ancho">Guardar perfil</button></form>
      <button class="enlace" data-a="salir" style="justify-self:start">Cerrar sesión</button></div>`;
    $("#fPerfil").onclick = e => { const b = e.target.closest("[data-serv]"); if (b) b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); };
    $("#fPerfil").onsubmit = e => { e.preventDefault(); hacer($("#fPerfil .btn.pri"), async () => { s.yo = (await api("PATCH", "/api/conductor/yo", { bio: $("#bio").value, horario: $("#hor").value, servicios: $$('[data-serv][aria-pressed="true"]').map(b => b.dataset.serv) })).yo; toast("Perfil guardado"); }); };
  }
};

const A = {
  async rostro() { const y = await reconocer(api, s.yo); if (!y) return false; s.yo = y; if (s.vista === "perfil") VISTAS.perfil(); else pintar(); return true; },
  async estado(d, b) { if (s.yo.estado === d.v) return; if (d.v === "disponible" && s.yo.rostro?.pedir && !s.yo.rostro.ok && !(await A.rostro())) return; const antes = s.yo.estado; s.yo.estado = d.v; pintar(); api("PUT", "/api/conductor/estado", { estado: d.v }).then(() => { enviarPos(true); toast({ disponible: "Los pasajeros ya te ven disponible", carrera: "Marcado en carrera", no: "Quedaste como no disponible" }[d.v]); }).catch(e => { s.yo.estado = antes; pintar(); toast(e.message); }); },
  gps: () => { s.gps = "pidiendo"; pintar(); vigilar(); }, pruebaGps: ubicacionDePrueba,
  pruebaPedido: (_, b) => hacer(b, () => api("POST", "/api/demo/pedido", {})),
  avanzar(_, b) {
    const v = s.viaje, [a] = PASO[v.estado];
    if (a !== "finalizado") return hacer(b, async () => ponerViaje((await api("POST", `/api/viajes/${v.id}/avanzar`, { a })).viaje));
    const d = ventana(`<form class="pila" novalidate><div class="campo"><label for="pf">Valor cobrado, en dólares (opcional)</label><input id="pf" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${v.precio ? v.precio.valor.toFixed(2).replace(".", ",") : ""}" style="font-size:2rem;font-weight:700;min-height:64px"><small>${v.precio ? `Estimado: ${dinero(v.precio.valor)}. ` : ""}Paga con ${v.pago}. Si lo anotas, se suma a tus ganancias.</small></div><p class="error" role="alert" hidden></p><button class="btn pri alto ancho">Terminar viaje</button></form>`, { titulo: "Terminar el viaje" });
    $("#pf", d).select(); $("form", d).onsubmit = e => { e.preventDefault(); const t = $("#pf", d).value.trim().replace(",", "."); hacer($(".btn.pri", d), async () => { if (t && !/^\d+(\.\d{1,2})?$/.test(t)) throw Object.assign(new Error("Escribe el valor en números, por ejemplo 2,50, o déjalo vacío."), { codigo: 400 }); await api("POST", `/api/viajes/${v.id}/avanzar`, { a, precio: t ? +t : null }); d.close(); }); };
  },
  navegar() { const p = meta(); ventana(`<div class="pila"><a class="btn pri alto ancho" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving" target="_blank" rel="noopener" data-cierra>Google Maps</a><a class="btn alto ancho" href="https://waze.com/ul?ll=${p.lat},${p.lng}&navigate=yes" target="_blank" rel="noopener" data-cierra>Waze</a></div><p class="gris">Al salir de esta pantalla, el pasajero deja de ver tu avance hasta que regreses.</p>`, { titulo: "Abrir la ruta en" }); },
  chat() { chat.abrir(s.viaje); },
  ayuda() { const v = s.viaje, c = s.cfg.central, d = ventana(`<p>Si estás en peligro, llama primero al 911.</p><div class="pila"><a class="btn rojo alto ancho" href="tel:911">${ico("tel")}Llamar al 911</a>${c.telefono ? `<a class="btn ancho" href="tel:+${digitos(c.telefono)}">${ico("tel", 19)}Llamar a la central</a>` : ""}<button class="btn ancho" data-al>${ico("ayuda", 19)}Enviar alerta a la central</button></div>`, { titulo: "Ayuda y seguridad" }); $("[data-al]", d).onclick = e => hacer(e.currentTarget, async () => { await api("POST", `/api/viajes/${v.id}/alerta`, {}); toast("Alerta enviada a la central"); }); },
  cancelar() {
    const v = s.viaje, d = ventana(`<p>${v.preferido ? "Le avisaremos al pasajero." : "Buscaremos otro taxi para el pasajero."}</p><div class="pila">${v.estado === "llego" ? `<button class="btn ancho" data-m="no_aparecio">El pasajero no apareció</button>` : ""}<button class="btn rojo ancho" data-m="no_puedo">No puedo ir, busquen otro taxi</button>${v.estado === "en_viaje" ? "" : `<button class="btn ancho" data-falso>Es un pedido falso</button>`}<button class="btn ancho" data-cierra>Seguir con el viaje</button></div>`, { titulo: "¿Dejar este viaje?" });
    d.addEventListener("click", e => { if (e.target.closest("[data-falso]")) { d.close(); return reportar(v.id, true); } const b = e.target.closest("[data-m]"); if (b) hacer(b, async () => { await api("POST", `/api/viajes/${v.id}/cancelar`, { motivo: b.dataset.m }); d.close(); toast("Viaje cancelado"); }); });
  },
  foto: (_, b) => hacer(b, async () => { const f = await elegirFoto(); if (!f) return; s.yo.foto = (await api("PUT", "/api/foto", f)).foto; VISTAS.perfil(); toast("Foto guardada"); }),
  qr() {
    const u = `${location.origin}/#taxi/${s.yo.id}`, q = qrcode(0, "M"); q.addData(u); q.make();
    const d = ventana(`<p class="no-imprime">Imprímelo y pégalo en tu taxi: quien lo escanee abre tu perfil y te puede volver a pedir.</p><div style="text-align:center" class="pila"><div class="qr">${q.createSvgTag({ cellSize: 6, margin: 0, scalable: true })}</div><h2>${esc(s.yo.nombre)}${s.yo.unidad ? `, unidad ${esc(s.yo.unidad)}` : ""}</h2><p>Cooperativa en Taxi Los Jardines</p></div><div class="par no-imprime" style="grid-template-columns:1fr 1fr"><button class="btn" data-c>Copiar enlace</button><button class="btn pri" data-i>Imprimir</button></div>`, { titulo: "Pide mi taxi" });
    $("[data-c]", d).onclick = () => copiar(u); $("[data-i]", d).onclick = () => print();
  },
  tema: cambiarTema,
  async salir() { if (s.viaje) return toast("Termina el viaje en curso antes de salir."); if (await confirmar("¿Cerrar sesión?", "Quedarás como No disponible.", "Cerrar sesión")) { await api("PUT", "/api/conductor/estado", { estado: "no" }).catch(() => {}); await quitarAvisos(api); guardado.set("sesionTaxista", null); location.href = "/conductor"; } }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) A[b.dataset.a]?.(b.dataset, b); });
function ruta() { const v = location.hash.slice(1); s.vista = VISTAS_OK.includes(v) ? v : "manejar"; pintar(true); if (s.vista !== "manejar") { $("#pantalla").scrollTop = 0; VISTAS[s.vista](); } if (s.vista === "ganancias") traerGanancias(); }

async function iniciar() {
  const d = await api("GET", "/api/conductor/yo"); s.yo = d.yo;
  raiz.innerHTML = `<div class="mapa" id="mapa" role="region" aria-label="Mapa"></div><header class="tope"><a class="marca" href="#perfil"><img src="img/sello.png" alt="" width="38" height="38">${s.yo.unidad ? `Unidad ${esc(s.yo.unidad)}` : esc(primerNombre(s.yo.nombre))}</a><button class="redondo" data-a="centrar" aria-label="Ver mi posición">${ico("aqui")}</button></header><main class="hoja" id="hoja"></main><section class="pantalla" id="pantalla" hidden></section><nav class="pestanas" id="pestanas" aria-label="Secciones"></nav>`;
  A.centrar = () => pintarMapa(true); hoja = crearHoja($("#hoja"), { alCambiar: () => pintarMapa(true) });
  m = crearMapa($("#mapa"), s.cfg, { tapado: () => hoja.visible(), alTocar: () => hoja.ir("min") });
  chat = crearChat({ rol: "conductor", api, rapidas: ["Ya voy en camino", "Estoy afuera", "Dame una referencia", "Hay tráfico, llego en unos minutos"], alCambiar: () => pintar() });
  addEventListener("hashchange", ruta); if (d.viaje) { s.viaje = d.viaje; chat.poner(d.viaje); } ruta(); traerGanancias(); vigilar();
  renovarAvisos(api, s.cfg.push);
  cortar?.(); cortar = conectar({ api, al: alAviso, alConectar: sincronizar });
}
(async () => {
  try { s.cfg = await api("GET", "/api/config"); cartelDemo(s.cfg); escucharActivar(api, () => s.cfg.push); } catch (e) { raiz.innerHTML = `<div class="vacio"><b>No hay conexión</b>${esc(e.message)}<br><a class="btn pri" href="">Reintentar</a></div>`; return; }
  if (!token()) return entrada();
  try { await iniciar(); } catch (e) { if (!e.codigo) { console.error(e); raiz.innerHTML = `<div class="vacio"><b>No hay conexión</b>${esc(e.message)}<br><a class="btn pri" href="">Reintentar</a></div>`; } else entrada(); }
})();
