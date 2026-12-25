// Pantalla del pasajero: pedir, seguir el taxi en el mapa, chatear, calificar, historial, taxistas y cuenta.
import { $, $$, esc, norm, digitos, primerNombre, guardado, dinero, distTxt, minTxt, llegaTxt, horaTxt, fechaTxt, SERVICIOS, ETIQUETAS, ESTADO, ico, crearApi, conectar, toast, ventana, confirmar, hacer, copiar, avatar, estrella, puerta, elegirFoto, sonar, distancia, segundosA, restante, pagoTxt, demora, cambiarTema, cartelDemo, portada, placa } from "./comun.js";
import { renovarAvisos, quitarAvisos, tarjetaAvisos, escucharActivar, tarjetaInstalar } from "./celular.js";
import { crearMapa } from "./mapa.js";
import { crearHoja } from "./hoja.js";
import { crearChat } from "./chat.js";

const s = {
  cfg: null, yo: null, viaje: null, pos: null, fase: "inicio", vista: "pedir", origen: null, destino: null, cot: null, campo: "destino", q: "", hallados: [], buscando: false,
  pago: guardado.get("pago") || "efectivo", referencia: "", nota: "", luego: false, para: "", reservas: [], preferido: null, cerca: { taxis: [], min: null, llegan: [] }, cercaLista: false, autos: new Map(), nAuto: 0, taxistas: [], filtro: "todos", qt: "", lugares: [], gps: null, estrellas: 0, tags: new Set()
};
const token = () => guardado.get("sesionPasajero")?.token;
const api = crearApi(token, () => { if (token()) { cerrarSesion(); toast("Tu sesión terminó. Vuelve a entrar."); } });
const hoja = crearHoja($("#hoja"), { alCambiar: () => { if (s.fase !== "mapa") pintarMapa(); } }), pantalla = $("#pantalla"), pinCentro = $("#pinCentro");
const ACTIVOS = ["buscando", "en_camino", "llego", "en_viaje"];
const activo = () => s.viaje && ACTIVOS.includes(s.viaje.estado);
let m, chat, cortar;

// ---------- Ubicación ----------
function ubicacion() {
  return new Promise(r => {
    if (!navigator.geolocation) return r(null);
    navigator.geolocation.getCurrentPosition(p => r({ lat: p.coords.latitude, lng: p.coords.longitude }), () => r(null), { enableHighAccuracy: true, timeout: 9000, maximumAge: 20000 });
  });
}
const enZona = p => p && distancia(p, s.cfg.centro) < 45000;
const pTxt = p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
async function nombrar(p) { const l = await api("GET", "/api/lugar?p=" + pTxt(p)).catch(() => null); return l?.nombre || "Punto en el mapa"; }
// Pone el punto de recogida donde está la persona. Devuelve false si no se pudo.
async function ubicarme(avisa = true) {
  const p = await ubicacion();
  if (!enZona(p)) { if (avisa) toast(p ? "Estás lejos de Quinindé. Marca en el mapa dónde te recogemos." : "No pudimos ver tu ubicación. Marca en el mapa dónde te recogemos."); return false; }
  s.gps = p; s.origen = { ...p, nombre: "Mi ubicación", gps: true };
  nombrar(p).then(n => { if (s.origen?.gps && n !== "Punto en el mapa") { s.origen.nombre = n; if (s.fase === "confirmar") pintar(); } });
  buscarCerca(); return true;
}
async function buscarCerca() {
  if (document.hidden || !["inicio", "confirmar"].includes(s.fase) || activo()) return;
  const p = s.origen || s.cfg.centro;
  s.cerca = await api("GET", "/api/cerca?p=" + pTxt(p)).catch(() => s.cerca); s.cercaLista = true;
  // Cada taxi del mapa se empareja con el más próximo de antes, para que avance en vez de saltar.
  const libres = [...s.cerca.taxis], sig = new Map();
  for (const [k, a] of s.autos) { let i = -1, d = 500; libres.forEach((t, j) => { const x = distancia(a, t); if (x < d) { d = x; i = j; } }); if (i >= 0) sig.set(k, libres.splice(i, 1)[0]); }
  libres.forEach(t => sig.set("c" + ++s.nAuto, t)); s.autos = sig;
  pintarMapa(false); refrescarVivo();
}

// ---------- Mapa ----------
function pintarMapa(encuadra = true) {
  const v = s.viaje, f = s.fase, ids = new Set();
  pinCentro.hidden = f !== "mapa" || s.vista !== "pedir";
  if (activo() && v.conductor) {
    const p = s.pos || v.pos;
    if (p) { m.auto("mio", p, { titulo: v.conductor.unidad }); ids.add("mio"); }
    const va = v.estado === "en_viaje";
    const q = faltan(), et = q && v.estado !== "llego" ? minTxt(q.seg) : "";
    m.ruta(va ? v.ruta : v.recogida?.linea); m.pin("origen", va ? null : v.origen, { etiqueta: et }); m.pin("destino", va ? v.destino : null, { etiqueta: et });
    if (encuadra) m.encuadrar([p, va ? v.destino : v.origen]);
  } else {
    s.autos.forEach((c, k) => { m.auto(k, c); ids.add(k); });
    const o = activo() ? v.origen : s.origen, d = activo() ? v.destino : f === "confirmar" ? s.destino : null;
    m.pin("origen", f === "mapa" ? null : o, { late: v?.estado === "buscando" }); m.pin("destino", f === "mapa" ? null : d);
    m.ruta(d && f !== "mapa" ? (activo() ? v.ruta : s.cot?.linea) : null);
    if (encuadra && f !== "mapa") m.encuadrar(d ? [o, d, ...(s.cot?.linea || [])] : [o || s.cfg.centro], d ? 16 : 15);
  }
  m.soloAutos(ids);
}

// ---------- Hoja: pedir ----------
const enMin = n => (n === 1 ? "1 min" : `unos ${n} min`);
const textoCerca = () => {
  const { min, taxis } = s.cerca, n = taxis.length, desde = s.cfg.tarifas.minimo == null ? "" : ` Desde ${dinero(s.cfg.tarifas.minimo)}.`;
  if (!s.cercaLista) return "Buscando taxis cerca…";
  if (!n) return "Ahora no hay taxis libres en el mapa. Pide igual y avisamos al primero que se libere.";
  return (s.origen ? `<b>Tu taxi llegaría en ${enMin(min)}</b>, a las ${llegaTxt(min * 60)}.` : `<b>${n} ${n === 1 ? "taxi libre" : "taxis libres"}</b>, a ${enMin(min)} del centro.`) + desde;
};
// Minutos que tardaría el taxi que se va a pedir: el elegido o el más cercano.
const minutos = () => (s.preferido ? s.cerca.llegan.find(l => l.id === s.preferido.id)?.min : s.cerca.min) ?? null;
const tituloPedido = () => {
  const n = minutos(), quien = s.preferido ? esc(primerNombre(s.preferido.nombre)) : "";
  if (s.luego && !quien) return `<h2>Reserva tu taxi</h2><p class="gris">Elige el día y la hora.</p>`;
  if (n == null) return `<h2>${quien ? `Pedir a ${quien}` : "Confirma tu pedido"}</h2><p class="gris">${s.cercaLista && !quien && !s.cerca.taxis.length ? "No hay taxis libres ahora. Avisamos al primero que se libere." : "Verás en cuánto llega cuando acepte."}</p>`;
  return `<h2>${quien ? `${quien} llega` : "Llega"} en ${enMin(n)}</h2><p class="gris">Aproximadamente a las ${llegaTxt(n * 60)}</p>`;
};
const VIVO = { cerca: textoCerca, titulo: tituloPedido };
const refrescarVivo = () => $$("[data-vivo]").forEach(e => { const t = VIVO[e.dataset.vivo](); if (e.innerHTML !== t) e.innerHTML = t; });
const IC_LUGAR = { salud: "salud", estudio: "estudio", compras: "compras", viaje: "auto", casa: "casa", trabajo: "trabajo", reciente: "reloj" };
const filaLugar = (l, i, extra = "") => `<button class="item" data-a="elegir" data-i="${i}"><span class="ic t-${IC_LUGAR[l.tipo] || "mapa"}">${ico(IC_LUGAR[l.tipo] || "mapa")}</span><span class="crece"><b class="corta">${esc(l.nombre)}</b>${l.detalle ? `<span class="corta">${esc(l.detalle)}</span>` : ""}</span>${extra}</button>`;
function sugeridos() {
  const y = s.yo?.lugares || {}, rec = guardado.get("recientes") || [];
  const pop = ["Parque Central", "Mercado Municipal", "Terminal Trans Esmeraldas", "Hospital Padre Alberto Buffoni"].map(n => s.lugares.find(l => l.nombre === n)).filter(Boolean);
  const l = [y.casa && { ...y.casa, detalle: y.casa.nombre, nombre: "Casa", tipo: "casa", guardado: true }, y.trabajo && { ...y.trabajo, detalle: y.trabajo.nombre, nombre: "Trabajo", tipo: "trabajo", guardado: true }, ...rec.map(r => ({ ...r, tipo: "reciente" })), ...pop].filter(Boolean);
  return l.filter((x, i) => l.findIndex(z => z.nombre === x.nombre) === i).slice(0, 8);
}
const menu = (id, icono, rotulo, ops, v) => `<label class="menu">${ico(icono, 18)}<span>${ops.find(o => o[0] === v)[1]}</span><select data-menu="${id}" aria-label="${rotulo}">${ops.map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${t}</option>`).join("")}</select>${ico("sigue", 14)}</label>`;
const filaTaxista = t => { const l = s.cerca.llegan.find(x => x.id === t.id); return `<button class="item" data-a="perfil" data-id="${esc(t.id)}">${avatar(t)}<span class="crece"><b class="corta">${esc(t.nombre)}</b><span class="corta">${t.estrellas ? estrella(t.estrellas, t.opiniones) : "Nuevo"}</span></span><span class="lado"><span class="unidad">${esc(t.unidad || "s/n")}</span><span class="estado-t ${t.estado}">${l && t.estado === "disponible" ? `A ${l.min} min` : ESTADO[t.estado]}</span></span>${ico("sigue", 17)}</button>`; };
const filaMini = () => { const min = t => s.cerca.llegan.find(x => x.id === t.id)?.min ?? 999, l = s.taxistas.filter(t => t.estado === "disponible").sort((a, b) => min(a) - min(b) || (b.estrellas || 0) - (a.estrellas || 0)).slice(0, 6); return l.length ? `<p class="rotulo-l">Taxistas disponibles. Toca uno para ver su perfil</p><div class="lista">${l.map(filaTaxista).join("")}</div>` : ""; };

// Fecha y hora local en el formato que pide el campo del navegador.
const local = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const cuando = () => (s.luego && !s.preferido ? `<div class="campo"><label for="para">Día y hora en que te recogemos</label><input id="para" data-guarda="para" type="datetime-local" min="${local(Date.now() + 31 * 60000)}" max="${local(Date.now() + 30 * 86400000)}" value="${esc(s.para)}" style="background:var(--papel)"><small>Unos 15 minutos antes buscamos el taxi más cercano. Ten el celular a mano.</small></div>` : "");

// data-corte marca hasta dónde se ve la hoja minimizada ("min") y a media altura ("med").
const FASES = {
  inicio: () => { s.lista = sugeridos().slice(0, 6); return `<div class="pila">
    <div class="pila" data-corte="min" style="gap:9px"><button class="buscador grande" data-a="buscar" data-campo="destino">${ico("buscar")}¿A dónde vas?</button><p class="chico" data-vivo="cerca" style="padding-inline:4px">${textoCerca()}</p></div>
    <div class="fichas">${s.lista.map((l, i) => `<button class="ficha" data-a="elegir" data-i="${i}"><span class="t-${IC_LUGAR[l.tipo] || "mapa"}">${ico(IC_LUGAR[l.tipo] || "mapa", 17)}</span>${esc(l.nombre)}</button>`).join("")}</div>
    <button class="btn pri alto ancho" data-a="cercano" data-corte="med">Pedir taxi ahora</button>
    <section id="miniT" style="padding-top:8px">${filaMini()}</section></div>`; },

  buscar: () => `<div class="pila"><div class="fila"><button class="redondo plano" data-a="volver" aria-label="Volver">${ico("atras")}</button>
      <label class="buscador crece">${ico("buscar")}<span class="solo-lector">${s.campo === "destino" ? "Destino" : "Punto de recogida"}</span><input id="q" type="search" value="${esc(s.q)}" placeholder="${{ destino: "¿A dónde vas?", origen: "¿Dónde te recogemos?", casa: "Dirección de tu casa", trabajo: "Dirección de tu trabajo" }[s.campo]}" autocomplete="off" enterkeyhint="search"></label></div>
      <div class="lista" id="resultados">${resultados()}</div></div>`,

  mapa: () => `<div class="pila"><div><h2>${s.campo === "destino" ? "Marca tu destino" : s.campo === "origen" ? "Marca dónde te recogemos" : `Marca tu ${s.campo}`}</h2><p class="gris" id="puntoTxt">Mueve el mapa hasta que el pin quede en el lugar.</p></div>
      <div class="fila"><button class="btn" data-a="volver">Volver</button><button class="btn pri crece" data-a="fijar">Usar este punto</button></div></div>`,

  confirmar: () => {
    const c = s.cot, t = s.cfg.tarifas, viaje = c ? `Viaje de ${distTxt(c.metros)}, unos ${minTxt(c.segundos)}. ` : "";
    return `<div class="pila">
      <div class="fila" data-corte="min"><button class="redondo plano" data-a="volver" aria-label="Volver">${ico("atras", 19)}</button><div class="crece" data-vivo="titulo">${tituloPedido()}</div>${s.preferido ? `<button data-a="perfil" data-id="${esc(s.preferido.id)}" aria-label="Ver el perfil de ${esc(s.preferido.nombre)}">${avatar(s.preferido)}</button>` : ""}</div>
      <div class="tramo"><button data-a="buscar" data-campo="origen"><i></i><span class="crece"><small>Te recogemos en</small><b class="corta">${esc(s.origen?.nombre || "Elige el punto de recogida")}</b></span>${ico("sigue", 16)}</button>
        <button data-a="buscar" data-campo="destino"><i class="fin"></i><span class="crece"><small>Destino</small><b class="corta">${esc(s.destino?.nombre || "Se lo digo al conductor")}</b></span>${ico("sigue", 16)}</button>
        <label><i class="nota-i">${ico("editar", 16)}</i><input id="ref" data-guarda="referencia" maxlength="140" value="${esc(s.referencia)}" placeholder="Referencia: casa verde, junto a la tienda" aria-label="Referencia para encontrarte" autocomplete="off"></label></div>
      <div class="menus">${menu("pago", "dinero", "Forma de pago", [["efectivo", "Efectivo"], ["transferencia", "Transferencia"]], s.pago)}${s.preferido ? "" : menu("cuando", "reloj", "Cuándo", [["", "Ahora"], ["1", "Reservar"]], s.luego ? "1" : "")}</div>
      ${cuando()}
      ${!t.mostrar ? `<p class="gris chico" style="padding-inline:4px">${viaje}El valor lo acuerdas con el conductor antes de salir.</p>` : `<div style="padding-inline:4px"><div class="precio">${s.destino ? (c?.precio ? `<b>${dinero(c.precio.valor)}</b><span class="gris">aproximado, ${distTxt(c.metros)} en ${minTxt(c.segundos)}</span>` : `<span class="gris">Calculando el precio…</span>`) : `<b>${dinero(t.minimo)}</b><span class="gris">carrera mínima, según la distancia</span>`}</div>
      <p class="gris chico">${t.noche ? "Rige la tarifa nocturna. " : ""}El valor final lo confirma el conductor.${t.calculoEjemplo ? " Tarifa de ejemplo: la cooperativa aún no la ha confirmado." : ""}</p></div>`}
      <button class="btn pri alto ancho" data-a="pedir" ${t.mostrar && s.destino && !c ? "disabled" : ""}>${s.luego && !s.preferido ? "Reservar taxi" : s.preferido ? `Pedir a ${esc(primerNombre(s.preferido.nombre))}` : "Pedir taxi"}</button></div>`;
  },

  buscando: () => { const v = s.viaje, o = v.oferta; return `<div class="pila">
      <div class="pila" data-corte="min" style="gap:10px" aria-live="polite"><h2>${v.preferido ? "Esperando su respuesta" : o ? `Avisamos a ${esc(o.nombre)}` : "Buscando el taxi más cercano"}</h2><div class="avance busca" aria-hidden="true"><i></i></div>
      <p class="gris chico">${o ? `Si acepta, llega en ${enMin(Math.ceil(o.segundos / 60))}, a las ${llegaTxt(o.segundos)}.` : v.reintento ? "El conductor no pudo ir. Ya buscamos otro para ti." : "Avisaremos al primero que se libere."}</p></div>
      <div class="pila" data-corte="med">${o ? puerta(o, { nota: `A ${distTxt(o.metros * 1.35)} de ti` }) : ""}<button class="btn ancho" data-a="cancelar">Cancelar pedido</button></div>
      ${tramoFijo(v)}${tarjetaAvisos("Te decimos cuando un taxi acepte y cuando llegue, aunque salgas de la aplicación.")}</div>`; },

  viaje: () => { const v = s.viaje, c = v.conductor, n = chat.sinLeer(v); return `<div class="pila">
      <div class="pila" data-corte="min" id="llegada" style="gap:10px">${llegada()}</div>
      <div class="pila" data-corte="med">${puerta(c)}
      <div class="acciones">
        <button class="accion" data-a="chat">${ico("chat")}Chat${n ? `<span class="globo" aria-label="${n} sin leer">${n}</span>` : ""}</button>
        <a class="accion" href="tel:+${digitos(c.telefono)}">${ico("tel")}Llamar</a>
        <button class="accion" data-a="compartir">${ico("compartir")}Compartir</button>
        <button class="accion rojo" data-a="ayuda">${ico("ayuda")}Ayuda</button></div></div>
      ${tramoFijo(v)}
      <div class="fila" style="justify-content:space-between;padding-inline:4px"><span>${v.precio ? `<b>${dinero(v.precio.valor)}</b> <span class="gris">aprox., ${v.pago}</span>` : `<b>Valor a convenir</b><span class="gris">, ${v.pago}</span>`}</span>${v.estado !== "en_viaje" ? `<button class="enlace rojo" data-a="cancelar">Cancelar viaje</button>` : ""}</div></div>`; },

  calificar: () => { const v = s.viaje; return `<div class="pila-l">
      <div class="pila" style="gap:4px;text-align:center">${v.precioFinal == null ? `<h1>Llegaste</h1><p class="gris">Gracias por viajar con Los Jardines.</p>` : `<p class="gris">Llegaste. Pagaste ${pagoTxt(v.pago)}</p><p style="font-size:2.6rem;font-weight:700;line-height:1.1" class="num">${dinero(v.precioFinal)}</p>`}</div>
      <div class="pila" style="text-align:center;justify-items:center">${avatar(v.conductor, "g")}<h2>¿Cómo te fue con ${esc(primerNombre(v.conductor.nombre))}?</h2>${estrellasHtml(s.estrellas)}
      ${s.estrellas ? `<div class="fichas dobla" style="justify-content:center">${Object.entries(ETIQUETAS).map(([k, t]) => `<button class="ficha" aria-pressed="${s.tags.has(k)}" data-a="tag" data-v="${k}">${t}</button>`).join("")}</div>
      <div class="campo" style="text-align:left;width:100%"><label for="com">Comentario (opcional)</label><textarea id="com" maxlength="300" placeholder="Lo verán otros pasajeros con tu primer nombre"></textarea></div>` : ""}</div>
      <div class="pila">${s.estrellas ? `<button class="btn pri alto ancho" data-a="calificar">Enviar calificación</button>` : ""}
      ${s.yo && !s.yo.favoritos.includes(v.conductor.id) ? `<button class="btn ancho" data-a="favorito" data-id="${esc(v.conductor.id)}">${ico("corazon", 18)}Guardar en mis taxistas</button>` : ""}
      <button class="btn ancho" data-a="terminar">${s.estrellas ? "Omitir" : "Ahora no"}</button></div></div>`; },

  sinTaxi: () => { const v = s.viaje, pr = v.fin?.motivo === "preferido", c = s.cfg.central; return `<div class="pila-l"><div class="pila" style="gap:4px"><h1>${pr ? "Ese taxista no puede ir ahora" : "No hay taxis libres cerca"}</h1><p class="gris">${pr ? "Podemos avisarle al taxi libre más cercano." : "Nadie respondió en los últimos minutos. Intenta otra vez o llama a la central."}</p></div>
      <div class="pila"><button class="btn pri alto ancho" data-a="reintentar">${pr ? "Pedir el más cercano" : "Buscar otra vez"}</button>
      ${c.telefono ? `<a class="btn ancho" href="tel:+${digitos(c.telefono)}">${ico("tel", 18)}Llamar a la central</a>` : ""}<button class="btn ancho" data-a="terminar">Volver al inicio</button></div></div>`; }
};
const estrellasHtml = n => `<div class="estrellas" role="group" aria-label="Calificación">${[1, 2, 3, 4, 5].map(i => `<button class="${i <= n ? "on" : ""}" data-a="estrella" data-n="${i}" aria-label="${i} ${i === 1 ? "estrella" : "estrellas"}" aria-pressed="${i === n}">${ico("estrella")}</button>`).join("")}</div>`;
const tramoFijo = v => `<div class="tramo"><p><i></i><span class="crece">${esc(v.origen?.nombre || "")}${v.origen?.referencia ? `<small>${esc(v.origen.referencia)}</small>` : ""}</span></p>${v.destino ? `<p><i class="fin"></i><span class="crece">${esc(v.destino.nombre)}</span></p>` : ""}</div>`;

// Lo que le falta al taxi por las calles. Si todavía no hay ruta, se calcula en línea recta con un margen.
function faltan() {
  const v = s.viaje, va = v.estado === "en_viaje", p = s.pos || v.pos, a = va ? v.destino : v.origen; if (!p || !a) return null;
  const l = va ? v.ruta : v.recogida?.linea, seg = va ? v.segundos : v.recogida?.segundos, m = l && restante(l, p), total = l?.length ? restante(l, { lat: l[0][0], lng: l[0][1] }) : 0;
  if (m == null) { const d = distancia(p, a); return { m: d * 1.35, seg: segundosA(d), hecho: 0 }; }
  return { m, seg: seg && total > 50 ? m * seg / total : m / (22 / 3.6), hecho: total ? Math.max(0, 1 - m / total) : 0 };
}
function llegada() {
  const v = s.viaje, va = v.estado === "en_viaje", f = v.estado === "llego" ? null : faltan(), cerca = f && f.m < 80, u = v.conductor.unidad ? `Unidad ${esc(v.conductor.unidad)}` : "Tu taxi";
  const t = v.estado === "llego" ? "Tu taxi está afuera" : !f ? (va ? "Buen viaje" : "Tu taxi va en camino") : cerca ? (va ? "Estás llegando" : "Tu taxi está llegando") : `Llega${va ? "s" : ""} en ${minTxt(f.seg)}`;
  const x = v.estado === "llego" ? `Comprueba la unidad${v.conductor.unidad ? ` ${esc(v.conductor.unidad)}` : ""}${v.conductor.placa ? ` y la placa <span style="white-space:nowrap">${esc(v.conductor.placa)}</span>` : ""} antes de subir.` : va ? (v.destino ? `Vas hacia ${esc(v.destino.nombre)}` : "Dile al conductor a dónde vas.") : f ? `${u}, a ${distTxt(f.m)} de ti` : "Te avisamos cuando llegue.";
  return `<div class="llegada"><div class="crece"><h1 aria-live="polite">${t}</h1><p class="gris">${x}</p></div>${f && !cerca ? `<p class="hora">A las<b>${llegaTxt(f.seg)}</b></p>` : ""}</div>${f ? `<div class="avance" aria-hidden="true"><i style="width:${Math.round(4 + f.hecho * 96)}%"></i></div>` : ""}`;
}

function resultados() {
  const q = norm(s.q.trim()), lista = [];
  if (!q) lista.push(...sugeridos());
  else {
    lista.push(...sugeridos().filter(l => l.guardado && norm(l.nombre).includes(q)), ...s.lugares.filter(l => q.split(/\s+/).every(p => norm(l.nombre).includes(p))).sort((a, b) => norm(b.nombre).startsWith(q) - norm(a.nombre).startsWith(q)).slice(0, 7));
    for (const h of s.hallados) if (!lista.some(l => distancia(l, h) < 60 || norm(l.nombre) === norm(h.nombre))) lista.push(h);
  }
  s.lista = lista;
  return `${s.campo === "origen" ? `<button class="item" data-a="miUbicacion"><span class="ic">${ico("aqui")}</span><span class="crece"><b>Usar mi ubicación</b></span></button>` : ""}
    <button class="item" data-a="enMapa"><span class="ic">${ico("mapa")}</span><span class="crece"><b>Elegir en el mapa</b></span></button>
    ${s.campo === "destino" && s.destino ? `<button class="item" data-a="sinDestino"><span class="ic">${ico("cerrar")}</span><span class="crece"><b>Quitar destino</b><span>Se lo digo al conductor</span></span></button>` : ""}
    ${lista.map((l, i) => filaLugar(l, i)).join("")}
    ${q && !lista.length ? `<p class="gris" style="padding:14px 8px">${s.buscando ? "Buscando…" : "No encontramos ese lugar. Márcalo en el mapa."}</p>` : ""}`;
}
const buscarLejos = demora(async () => {
  const q = s.q.trim(); if (q.length < 3) { s.hallados = []; return; }
  const r = await api("GET", "/api/buscar?q=" + encodeURIComponent(q)).catch(() => []);
  if (q !== s.q.trim()) return; s.hallados = r.map(l => ({ ...l, tipo: "" })); s.buscando = false; const c = $("#resultados"); if (c) c.innerHTML = resultados();
}, 450);

// ---------- Dibujar ----------
function pintar({ encuadra = true } = {}) {
  if (activo()) s.fase = s.viaje.estado === "buscando" ? "buscando" : "viaje";
  const enPedir = s.vista === "pedir", com = $("#com")?.value;
  hoja.el.hidden = !enPedir; pantalla.hidden = enPedir;
  document.body.classList.toggle("sin-barra", enPedir && s.fase !== "inicio"); hoja.el.classList.toggle("alta", s.fase === "buscar");
  hoja.pintar(FASES[s.fase](), s.fase === "viaje" ? s.viaje.estado : s.fase); if (com && $("#com")) $("#com").value = com;
  if (m) pintarMapa(encuadra);
  $("#pestanas").innerHTML = [["pedir", "Pedir", "auto"], ["taxistas", "Taxistas", "personas"], ["viajes", "Viajes", "reloj"], ["cuenta", "Cuenta", "usuario"]].map(([k, t, i]) => `<a href="#${k}" ${k === s.vista || (k === "cuenta" && s.vista === "cooperativa") ? 'aria-current="page"' : ""}>${ico(i, 23)}${t}</a>`).join("");
}
function ir(fase) { s.fase = fase; if (s.vista !== "pedir") location.hash = "#pedir"; else pintar(); if (fase === "buscar") { const q = $("#q"); q?.focus(); } }

// ---------- Viaje en vivo ----------
function ponerViaje(v, { silencio } = {}) {
  const antes = s.viaje, era = antes?.id === v?.id ? antes.estado : null;
  if (!v) { if (activo()) { s.viaje = null; s.fase = "inicio"; chat.cerrar(); pintar(); } return; }
  if (!ACTIVOS.includes(v.estado) && antes && antes.id !== v.id) return;          // aviso atrasado de un viaje anterior
  s.viaje = v; if (v.pos) s.pos = v.pos; if (v.conductorId !== antes?.conductorId && !v.conductor) s.pos = null;
  chat.poner(v);
  if (v.estado !== era && !silencio) {
    if (v.estado === "en_camino") { sonar([660, 880, 1100]); toast(`${primerNombre(v.conductor.nombre)} va por ti`); }
    if (v.estado === "llego") sonar([880, 1175, 880, 1175], [200, 100, 200]);
    if (v.estado === "buscando" && era) { s.pos = null; toast("El conductor no pudo ir. Buscamos otro."); }
  }
  if (v.estado === "finalizado") { chat.cerrar(); s.pos = null; s.estrellas = 0; s.tags.clear(); s.fase = "calificar"; if (era && era !== "finalizado") { sonar([1175, 880]); setTimeout(sincronizar, 1500); } }
  else if (v.estado === "sin_taxi") { chat.cerrar(); s.pos = null; s.fase = "sinTaxi"; }
  else if (v.estado === "cancelado") { chat.cerrar(); s.pos = null; s.viaje = null; s.fase = "inicio"; if (v.fin?.por !== "pasajero") toast(v.fin?.motivo === "no_aparecio" ? "El conductor esperó y no te encontró. El viaje se canceló." : "Tu viaje fue cancelado."); }
  if (["viaje", "buscando", "calificar", "sinTaxi", "inicio"].includes(s.fase) || activo()) pintar({ encuadra: v.estado !== era });
}
function alAviso(e) {
  if (e.tipo === "viaje") ponerViaje(e.viaje);
  else if (e.tipo === "posicion" && activo()) { s.pos = e.pos; pintarMapa(false); const l = $("#llegada"); if (l) l.innerHTML = llegada(); }
  else if (["mensaje", "leido", "escribiendo"].includes(e.tipo)) { if (chat.al(e, s.viaje) && !chat.abierto()) toast(`${primerNombre(s.viaje.conductor.nombre)}: ${e.m.texto}`); if (s.fase === "viaje" && e.tipo === "mensaje" && s.vista === "pedir") pintar({ encuadra: false }); }
  else if (e.tipo === "reservas") sincronizar();
  else if (e.tipo === "directorio") traerTaxistas(); else if (e.tipo === "config") api("GET", "/api/config").then(c => { s.cfg = c; });
}
async function sincronizar() {
  if (!token()) return;
  const d = await api("GET", "/api/pasajeros/yo").catch(() => null); if (!d) return;
  const primera = !s.yo; s.yo = d.yo; s.reservas = d.reservas || []; if (primera) renovarAvisos(api, s.cfg.push); const r = $("#reservas"); if (r) r.innerHTML = listaReservas();
  if (primera && !d.viaje && s.vista === "pedir" && s.fase === "inicio") pintar({ encuadra: false });
  if (d.viaje) ponerViaje(d.viaje, { silencio: !s.viaje });
  else if (activo()) ponerViaje(await api("GET", "/api/viajes/" + s.viaje.id).catch(() => null));     // terminó mientras no había conexión
}
const traerTaxistas = demora(async () => { s.taxistas = await api("GET", "/api/taxistas").catch(() => s.taxistas); if (s.vista === "taxistas") pintarTaxistas(); else { const c = $("#miniT"); if (c) c.innerHTML = filaMini(); } }, 250);
function abrirAvisos() { cortar?.(); cortar = conectar({ api, al: alAviso, alConectar: () => { sincronizar(); traerTaxistas(); } }); }

// ---------- Cuenta: entrar ----------
function entrar(motivo = "Para pedir necesitamos tu nombre y tu celular, así el taxista puede encontrarte.") {
  return new Promise(r => {
    let modo = guardado.get("tuvoCuenta") ? "entrar" : "crear", listo = false;
    const d = ventana(`<form class="pila" novalidate></form>`, { titulo: " ", alCerrar: () => r(listo) }), f = $("form", d);
    const dibujar = () => {
      $("h2", d).textContent = modo === "crear" ? "Crea tu cuenta" : "Entra a tu cuenta";
      const v = Object.fromEntries(new FormData(f));
      f.innerHTML = `<p class="gris">${modo === "crear" ? esc(motivo) : "Usa el celular y la contraseña con los que te registraste."}</p>
        ${modo === "crear" ? `<div class="campo"><label for="rn">Nombre y apellido</label><input id="rn" name="nombre" autocomplete="name" maxlength="60" required value="${esc(v.nombre || "")}"></div>` : ""}
        <div class="campo"><label for="rt">Celular</label><input id="rt" name="telefono" type="tel" autocomplete="tel" placeholder="099 123 4567" maxlength="20" required value="${esc(v.telefono || "")}"></div>
        <div class="campo"><label for="rc">Contraseña</label><input id="rc" name="clave" type="password" autocomplete="${modo === "crear" ? "new-password" : "current-password"}" maxlength="60" required>${modo === "crear" ? "<small>Al menos 6 caracteres.</small>" : ""}</div>
        <p class="error" role="alert" hidden></p>
        <button class="btn pri alto ancho">${modo === "crear" ? "Crear cuenta" : "Entrar"}</button>
        ${modo === "entrar" ? `<button type="button" class="enlace" data-olvido style="justify-self:center">Olvidé mi contraseña</button>` : ""}
        <button type="button" class="enlace" data-modo style="justify-self:center">${modo === "crear" ? "Ya tengo cuenta" : "Crear una cuenta nueva"}</button>`;
      $("[data-modo]", f).onclick = () => { modo = modo === "crear" ? "entrar" : "crear"; dibujar(); }; const o = $("[data-olvido]", f); if (o) o.onclick = olvido; f.elements[0].focus();
    };
    f.onsubmit = e => { e.preventDefault(); const datos = Object.fromEntries(new FormData(f)); $(".error", f).hidden = true;
      hacer($(".btn.pri", f), async () => {
        const x = await api("POST", modo === "crear" ? "/api/pasajeros" : "/api/pasajeros/login", datos);
        guardado.set("sesionPasajero", { token: x.token }); guardado.set("tuvoCuenta", true); listo = true; await sincronizar(); abrirAvisos(); d.close(); if (s.vista !== "pedir") mostrarVista(); else pintar({ encuadra: false });
      }); };
    dibujar();
  });
}
function olvido() {
  const c = s.cfg.central, wa = digitos(c.whatsapp);
  ventana(`<p>Pide una contraseña nueva a la central desde el mismo celular con el que te registraste. Así confirman que eres tú.</p><div class="pila">${c.telefono ? `<a class="btn pri ancho" href="tel:+${digitos(c.telefono)}">${ico("tel", 19)}Llamar a la central</a>` : ""}${wa ? `<a class="btn ancho" href="https://wa.me/${wa}?text=${encodeURIComponent("Hola, olvidé mi contraseña de la aplicación de Taxis Los Jardines.")}" target="_blank" rel="noopener">${ico("wa", 19)}Escribir por WhatsApp</a>` : ""}</div>`, { titulo: "Recupera tu cuenta" });
}
function cerrarSesion() { guardado.set("sesionPasajero", null); s.yo = null; s.viaje = null; s.pos = null; s.reservas = []; s.fase = "inicio"; chat.cerrar(); abrirAvisos(); mostrarVista(); }
async function guardarYo(cambios) { const r = await api("PATCH", "/api/pasajeros/yo", cambios); s.yo = r.yo; }

// ---------- Reservas ----------
const listaReservas = () => (s.reservas.length ? `<section class="bloque pila"><h2>Reservas</h2>${s.reservas.map(r => `<div class="reserva"><span class="ic t-viaje">${ico("calendario")}</span><div class="crece"><b>${fechaTxt(r.para)}, ${horaTxt(r.para)}</b><p class="gris">${esc(r.origen.nombre)}${r.destino ? ` a ${esc(r.destino.nombre)}` : ""}</p></div><button class="enlace rojo" data-a="quitarReserva" data-id="${esc(r.id)}">Cancelar</button></div>`).join("")}</section>` : "");

// ---------- Otras vistas ----------
const deTaxistas = () => {
  const q = norm(s.qt.trim()), fav = s.yo?.favoritos || [], o = { disponible: 0, carrera: 1, no: 2 };
  return s.taxistas.filter(t => (s.filtro === "todos" || (s.filtro === "favoritos" ? fav.includes(t.id) : t.estado === s.filtro)) && (!q || norm(t.nombre).includes(q) || norm(t.unidad).includes(q)))
    .sort((a, b) => o[a.estado] - o[b.estado] || (b.estrellas || 0) - (a.estrellas || 0) || a.nombre.localeCompare(b.nombre, "es"));
};
function pintarTaxistas() {
  const c = $("#listaT"); if (!c) return; const l = deTaxistas();
  c.innerHTML = l.map(filaTaxista).join("")
    || `<div class="vacio">${s.taxistas.length ? `<b>${s.filtro === "favoritos" ? "Aún no guardas taxistas" : "Nadie coincide"}</b>${s.filtro === "favoritos" ? "Toca el corazón en el perfil de un taxista para tenerlo aquí." : "Prueba con otro nombre o quita el filtro."}` : "<b>Todavía no hay taxistas</b>Aparecerán cuando la cooperativa los agregue."}</div>`;
}
const VISTAS = {
  taxistas() {
    pantalla.innerHTML = `<div class="pila">${portada("Taxistas", "Mira su perfil, sus reseñas y pide al que prefieras.")}${guardado.get("adminToken") ? `<a class="btn ancho" href="/panel">${ico("ayuda", 19)}Administrar taxistas</a>` : ""}<label class="buscador">${ico("buscar")}<span class="solo-lector">Buscar</span><input id="qt" type="search" placeholder="Nombre o número de unidad" value="${esc(s.qt)}" autocomplete="off"></label>
      <div class="fichas" role="radiogroup" aria-label="Filtro">${[["todos", "Todos"], ["disponible", "Disponibles"], ["favoritos", "Mis taxistas"]].map(([k, t]) => `<button class="ficha" role="radio" aria-checked="${s.filtro === k}" data-a="filtro" data-v="${k}">${t}</button>`).join("")}</div>
      <div class="lista" id="listaT"></div></div>`; pintarTaxistas(); traerTaxistas();
  },
  async viajes() {
    if (!s.yo) { pantalla.innerHTML = `${portada("Tus viajes")}<div class="vacio"><b>Aquí verás tus viajes</b>Entra a tu cuenta para ver el historial, los precios y a tus conductores.<br><button class="btn pri" data-a="entrar">Entrar o crear cuenta</button></div>`; return; }
    pantalla.innerHTML = `<div class="pila">${portada("Tus viajes", "Vuelve a encontrar a tus conductores.")}<div id="reservas">${listaReservas()}</div><div class="lista" id="listaV"><p class="gris" style="padding:8px">Cargando…</p></div></div>`;
    const l = await api("GET", "/api/pasajeros/viajes").catch(e => { toast(e.message); return []; }); s.historial = l; const c = $("#listaV"); if (!c) return;
    c.innerHTML = l.map((v, i) => `<button class="item" data-a="detalle" data-i="${i}"><span class="ic t-${v.estado === "finalizado" ? "auto" : "salud"}">${ico(v.estado === "finalizado" ? "auto" : "cerrar")}</span><span class="crece"><b class="corta">${esc(v.destino?.nombre || v.origen?.nombre || "Viaje")}</b><span>${fechaTxt(v.creado)}, ${horaTxt(v.creado)}</span></span><span class="lado"><b class="num">${v.precioFinal != null ? dinero(v.precioFinal) : ""}</b><span class="chico">${v.estado === "finalizado" ? (v.calificado ? estrella(v.calificado) : "Sin calificar") : "Cancelado"}</span></span></button>`).join("")
      || `<div class="vacio"><b>Todavía no tienes viajes</b>Cuando pidas un taxi, quedará guardado aquí.<br><a class="btn pri" href="#pedir">Pedir un taxi</a></div>`;
  },
  cuenta() {
    const y = s.yo, fila = (a, i, t, sub, extra = "") => `<button class="item" data-a="${a}" ${extra}><span class="ic t-${i}">${ico(i)}</span><span class="crece"><b>${t}</b>${sub ? `<span class="corta">${sub}</span>` : ""}</span>${ico("sigue", 18)}</button>`;
    pantalla.innerHTML = `<div class="pila-l">${y ? `
      ${portada(esc(y.nombre), esc(y.telefono), { clase: "con-foto", antes: `<button data-a="foto" aria-label="Cambiar foto" style="position:relative">${avatar(y, "g")}<span class="redondo camara">${ico("camara", 17)}</span></button>` })}
      <div class="cifras bloque"><div><b>${y.viajes}</b><span>${y.viajes === 1 ? "viaje" : "viajes"}</span></div><div><b>${y.estrellas ? String(y.estrellas).replace(".", ",") : "Nuevo"}</b><span>tu calificación</span></div><div><b>${y.favoritos.length}</b><span>taxistas guardados</span></div></div>
      <div class="lista">${fila("lugar", "casa", "Casa", esc(y.lugares.casa?.nombre || "Agregar dirección"), 'data-campo="casa"')}${fila("lugar", "trabajo", "Trabajo", esc(y.lugares.trabajo?.nombre || "Agregar dirección"), 'data-campo="trabajo"')}${fila("emergencia", "ayuda", "Contacto de confianza", y.emergencia ? `${esc(y.emergencia.nombre)}, ${esc(y.emergencia.telefono)}` : "Para avisarle de tus viajes con un toque")}</div>`
      : `<div class="pila">${portada("Tu cuenta", "Guarda tu casa, tus viajes y tus taxistas de confianza.")}<button class="btn pri alto ancho" data-a="entrar">Entrar o crear cuenta</button></div>`}
      ${tarjetaInstalar("Queda con su ícono en tu celular y pides tu taxi más rápido.")}
      <div class="lista">${y ? fila("nombre", "editar", "Cambiar mi nombre") + fila("clave", "llave", "Cambiar mi contraseña") : ""}<a class="item" href="#cooperativa"><span class="ic t-edificio">${ico("edificio")}</span><span class="crece"><b>Conoce la cooperativa</b><span>Fotos, central y tarifas</span></span>${ico("sigue", 18)}</a>${fila("invitar", "compartir", "Invita a alguien", "Envía la aplicación por WhatsApp")}${fila("tema", "luna", "Tema claro u oscuro")}</div>
      ${y ? tarjetaAvisos("Te decimos cuando tu taxi llegue o te escriban, aunque el celular esté bloqueado.") : ""}
      <section><p class="rotulo-l">Para la cooperativa</p><div class="lista"><a class="item" href="/conductor"><span class="ic t-auto">${ico("auto")}</span><span class="crece"><b>Soy taxista</b><span>Recibe pedidos y cambia tu estado</span></span>${ico("sigue", 18)}</a><a class="item" href="/panel"><span class="ic t-ayuda">${ico("ayuda")}</span><span class="crece"><b>Modo administrador</b><span>Agrega taxistas, mira los viajes y las tarifas</span></span>${ico("sigue", 18)}</a></div></section>
      ${y ? `<div class="fila" style="justify-content:space-between"><button class="enlace" data-a="salir">Cerrar sesión</button><button class="enlace rojo" data-a="borrar">Borrar mi cuenta</button></div>` : ""}</div>`;
  },
  cooperativa() {
    const t = s.cfg.tarifas, c = s.cfg.central, wa = digitos(c.whatsapp);
    pantalla.innerHTML = `<div class="pila-l"><div class="fila"><a class="redondo plano" href="#cuenta" aria-label="Volver">${ico("atras")}</a><h1>Cooperativa</h1></div>
      <figure class="foto"><img src="img/flota.jpg" alt="Caravana de taxis amarillos de la cooperativa por la avenida principal de Quinindé" width="720" height="960" style="aspect-ratio:4/3;object-fit:cover;object-position:50% 72%"></figure>
      <p>Somos la Cooperativa en Taxi Los Jardines, de Quinindé, en la provincia de Esmeraldas. Nuestros socios recorren la ciudad en taxis amarillos y trabajan bajo un mismo lema: Unidos Venceremos.</p>
      ${!t.mostrar ? `<section class="bloque pila"><h2>Tarifas</h2><p>El valor de cada carrera se acuerda con el conductor antes de salir, según la distancia y la hora.</p></section>` : `<section class="bloque pila"><h2>Tarifas aproximadas</h2>${t.ejemplo ? `<p class="nota azul">Valores de ejemplo: la cooperativa aún no los ha confirmado.</p>` : ""}
        ${t.items.length ? `<table><thead><tr><th>Destino</th><th class="d">Día</th><th class="d">Noche</th></tr></thead><tbody>${t.items.map(i => `<tr><td>${esc(i.destino)}</td><td class="d ${t.noche ? "" : "rige"}">${esc(i.dia || "–")}</td><td class="d ${t.noche ? "rige" : ""}">${esc(i.noche || "–")}</td></tr>`).join("")}</tbody></table>` : `<p class="gris">La cooperativa publicará pronto sus tarifas.</p>`}
        <p class="gris chico">Ahora rige la tarifa ${t.noche ? "nocturna" : "de día"}. La nocturna va de ${esc(t.nocheDesde)} a ${esc(t.nocheHasta)}. El valor final se acuerda con el conductor.</p></section>`}
      <section class="bloque pila"><h2>Central</h2>${c.telefono ? `<p><b class="num">${esc(c.telefono)}</b>${c.confirmado ? "" : `<br><span class="gris chico">Número tomado de un directorio, por confirmar con la cooperativa.</span>`}</p>` : ""}
        <div class="acciones">${c.telefono ? `<a class="accion" href="tel:+${digitos(c.telefono)}">${ico("tel")}Llamar</a>` : ""}${wa ? `<a class="accion" href="https://wa.me/${wa}" target="_blank" rel="noopener">${ico("wa")}WhatsApp</a>` : ""}${c.facebook ? `<a class="accion" href="${esc(c.facebook)}" target="_blank" rel="noopener">${ico("usuario")}Facebook</a>` : ""}</div></section>
      <figure class="foto"><img src="img/socios.jpg" alt="Socios de la cooperativa reunidos frente a la sede" loading="lazy" width="720" height="540"><figcaption>Los socios frente a la sede.</figcaption></figure>
      <figure class="foto"><img src="img/sede.jpg" alt="Edificio de la cooperativa con salón de eventos" loading="lazy" width="720" height="960" style="aspect-ratio:4/3;object-fit:cover;object-position:50% 45%"><figcaption>La sede tiene salón de eventos en el piso superior.</figcaption></figure></div>`;
  }
};
function mostrarVista() { pintar(); if (s.vista !== "pedir") { pantalla.scrollTop = 0; VISTAS[s.vista](); } }

// Mensaje de WhatsApp ya escrito, con los datos que el taxista necesita. La persona lo revisa antes de enviarlo.
const mensajeA = t => { const o = s.origen; return [`Hola ${primerNombre(t.nombre)}, necesito un taxi. Te escribo desde la aplicación de Taxis Los Jardines.`, s.yo && `Nombre: ${s.yo.nombre}`, o ? `Estoy en: ${o.nombre}` : "Estoy en: ", o && `Mapa: https://maps.google.com/?q=${pTxt(o)}`, s.referencia && `Referencia: ${s.referencia}`, s.destino && `Voy a: ${s.destino.nombre}`].filter(Boolean).join("\n"); };
async function verPerfil(id) {
  const t = await api("GET", "/api/taxistas/" + id).catch(e => { toast(e.message); return null; }); if (!t) return;
  const fav = () => s.yo?.favoritos.includes(id), anios = t.desde ? new Date().getFullYear() - t.desde : 0, tags = Object.entries(t.etiquetas).filter(([k, n]) => ETIQUETAS[k] && n > 0).sort((a, b) => b[1] - a[1]);
  const puede = t.estado === "disponible" && t.enApp && !activo();
  const total = t.reparto.reduce((a, b) => a + b, 0), llega = s.cerca.llegan.find(l => l.id === id)?.min, mio = activo() && s.viaje.conductor?.id === id, dato = (b, x) => `<div><b>${b}</b><span>${x}</span></div>`;
  const cinco = n => `<span class="cinco" role="img" aria-label="${n} de 5 estrellas">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? "on" : ""}">${ico("estrella", 13)}</span>`).join("")}</span>`;
  const d = ventana(`<div class="perfil">${avatar(t, "gg")}<h2>${esc(t.nombre)}</h2><p class="gris">${esc([t.modelo, t.color].filter(Boolean).join(", ")) || "Taxi amarillo"}</p><div class="fila">${t.unidad ? `<span class="unidad">${esc(t.unidad)}</span>` : ""}${placa(t.placa)}<span class="estado-t ${t.estado}">${ESTADO[t.estado]}</span></div>${t.confirmado ? `<p class="chico" style="color:var(--laurel);margin-top:6px">Rostro confirmado hoy</p>` : ""}</div>
    <div class="cifras">${dato(t.estrellas ? String(t.estrellas).replace(".", ",") : "Nuevo", t.opiniones ? `${t.opiniones} ${t.opiniones === 1 ? "opinión" : "opiniones"}` : "sin opiniones")}${dato(t.viajes, t.viajes === 1 ? "viaje" : "viajes")}${puede && llega ? dato(`${llega} min`, "para llegar") : t.desde ? dato(anios < 1 ? "Nuevo" : anios, anios < 1 ? "socio" : anios === 1 ? "año de socio" : "años de socio") : ""}</div>
    <div class="acciones"><a class="accion" href="tel:+${digitos(t.telefono)}">${ico("tel")}Llamar</a><a class="accion" href="https://wa.me/${digitos(t.telefono)}?text=${encodeURIComponent(mensajeA(t))}" target="_blank" rel="noopener">${ico("wa")}WhatsApp</a><button class="accion ${fav() ? "on" : ""}" data-fav aria-pressed="${!!fav()}">${ico("corazon")}Guardar</button></div>
    ${puede || mio ? "" : `<p class="gris">${t.estado === "carrera" ? "Está en una carrera. Escríbele para el siguiente viaje." : t.estado === "disponible" ? "Está disponible, pero sin la aplicación abierta. Llámalo o escríbele." : "Ahora no está trabajando. Puede que no responda."}</p>`}
    ${t.bio ? `<p>${esc(t.bio)}</p>` : ""}${t.horario ? `<p class="fila">${ico("reloj", 19)}${esc(t.horario)}</p>` : ""}
    ${t.servicios.length ? `<ul class="fichas dobla">${t.servicios.map(x => `<li class="ficha">${SERVICIOS[x]}</li>`).join("")}</ul>` : ""}
    <section class="pila"><h2>Reseñas</h2>${t.estrellas ? `<div class="notas"><div><b class="gran">${String(t.estrellas).replace(".", ",")}</b><span class="gris chico">de 5</span></div>${total ? `<div class="barras" aria-label="Reparto de las últimas calificaciones">${t.reparto.map((n, i) => `<div>${5 - i}<span><i style="width:${Math.round(n / total * 100)}%"></i></span></div>`).join("")}</div>` : ""}</div>` : ""}
      ${tags.length ? `<p class="gris chico">${tags.slice(0, 4).map(([k, n]) => `${ETIQUETAS[k]} (${n})`).join(", ")}</p>` : ""}
      ${t.resenas.map(x => `<article class="resena"><div class="fila" style="justify-content:space-between"><b>${esc(x.nombre)}</b><span class="gris chico">${fechaTxt(x.t)}</span></div>${cinco(x.estrellas)}<p>${esc(x.comentario)}</p></article>`).join("") || `<p class="gris">${t.opiniones ? "Todavía nadie ha dejado un comentario escrito." : "Todavía no tiene reseñas. Aparecerán cuando los pasajeros califiquen sus viajes."}</p>`}</section>
    ${puede ? `<div class="pie-fijo"><button class="btn pri alto ancho" data-pedirle>Pedir a ${esc(primerNombre(t.nombre))}</button></div>` : ""}`, { titulo: "Perfil del taxista" });
  $("[data-fav]", d).onclick = async e => { const b = e.currentTarget; await favorito(id, b); b.classList.toggle("on", !!fav()); b.setAttribute("aria-pressed", !!fav()); };
  const p = $("[data-pedirle]", d); if (p) p.onclick = () => { d.close(); $$("dialog[open]").forEach(x => x.close()); s.preferido = { id, nombre: t.nombre, unidad: t.unidad, foto: t.foto }; empezar(); };
}
async function favorito(id, b) {
  if (!s.yo && !(await entrar("Crea tu cuenta para guardar a tus taxistas de confianza."))) return;
  const tiene = s.yo.favoritos.includes(id);
  await hacer(b, async () => { await guardarYo({ favoritos: tiene ? s.yo.favoritos.filter(x => x !== id) : [...s.yo.favoritos, id] }); toast(tiene ? "Quitado de tus taxistas" : "Guardado en tus taxistas"); });
}

// ---------- Pedir ----------
async function cotizar() {
  s.cot = null; if (!s.origen || !s.destino) return;
  const de = s.origen, a = s.destino;
  const c = await api("GET", `/api/cotizar?de=${pTxt(de)}&a=${pTxt(a)}`).catch(e => { toast(e.message); return null; });
  if (de === s.origen && a === s.destino) { s.cot = c; if (s.fase === "confirmar") pintar(); }
}
// Lleva a confirmar; si no se sabe dónde está la persona, primero le pide marcarlo.
async function empezar() {
  if (activo()) { location.hash = "#pedir"; return; }
  if (!s.origen && !(await ubicarme())) { s.campo = "origen"; A.enMapa(); return; }
  ir("confirmar"); cotizar();
}
function elegirLugar(l) {
  const p = { lat: l.lat, lng: l.lng, nombre: l.guardado ? `${l.nombre}${l.detalle ? ` (${l.detalle})` : ""}` : l.nombre };
  if (s.campo === "casa" || s.campo === "trabajo") {
    const k = s.campo; guardarYo({ lugares: { ...s.yo.lugares, [k]: p } }).then(() => toast(k === "casa" ? "Casa guardada" : "Trabajo guardado")).catch(e => toast(e.message)).finally(() => { s.fase = "inicio"; location.hash = "#cuenta"; }); return;
  }
  if (!l.guardado && l.nombre !== "Punto en el mapa") guardado.set("recientes", [{ nombre: l.nombre, detalle: l.detalle || "", lat: l.lat, lng: l.lng }, ...(guardado.get("recientes") || []).filter(r => r.nombre !== l.nombre)].slice(0, 4));
  s[s.campo] = p; if (s.campo === "origen" && l.guardado && s.yo?.lugares[l.tipo]?.referencia) s.referencia = s.yo.lugares[l.tipo].referencia;
  if (s.campo === "origen") buscarCerca();
  empezar();
}
const nombrarCentro = demora(async () => { if (s.fase !== "mapa") return; const p = m.centro(); s.centro = p; const n = await nombrar(p); if (s.centro === p) { s.centroNombre = n; const e = $("#puntoTxt"); if (e) e.textContent = n === "Punto en el mapa" ? "Mueve el mapa hasta que el pin quede en el lugar." : `Cerca de ${n}`; } }, 350);

function compartirViaje(v, telefono = "") {
  const enlace = `${location.origin}/#seguir/${v.compartir}`, c = v.conductor;
  const txt = `Voy en un taxi de la Cooperativa Los Jardines.\nConductor: ${c.nombre}\nUnidad: ${c.unidad || "sin número"}${c.placa ? `\nPlaca: ${c.placa}` : ""}\nMira mi viaje en vivo: ${enlace}`;
  return { enlace, txt, wa: `https://wa.me/${telefono}?text=${encodeURIComponent(txt)}` };
}

const A = {
  async ubicame(_, b) { b.disabled = true; const bien = await ubicarme(); b.disabled = false; if (bien && s.fase === "mapa") { m.ir(s.gps, 17); } else if (bien && !activo()) { if (s.fase === "inicio") pintar(); m.encuadrar([s.gps]); } else if (activo()) pintarMapa(); },
  buscar(d) { s.volverA = s.fase; s.campo = d.campo; s.q = ""; s.hallados = []; ir("buscar"); },
  async cercano() { s.preferido = null; s.destino = null; s.cot = null; await empezar(); },
  elegir(d) { const l = s.lista[+d.i]; if (s.fase === "inicio") { s.campo = "destino"; s.preferido = null; } elegirLugar(l); },
  volver() { if (s.fase === "buscar" && ["casa", "trabajo"].includes(s.campo)) { s.fase = "inicio"; location.hash = "#cuenta"; return; } if (s.fase === "confirmar") { s.preferido = null; s.destino = null; s.cot = null; } ir(s.fase === "confirmar" || !s.origen ? "inicio" : s.volverA === "confirmar" ? "confirmar" : "inicio"); },
  async miUbicacion(_, b) { b.disabled = true; if (await ubicarme()) empezar(); else b.disabled = false; },
  enMapa() { const p = s[s.campo] || s.origen || s.cfg.centro; s.centroNombre = null; ir("mapa"); m.ir(p, 17); nombrarCentro(); },
  sinDestino() { s.destino = null; s.cot = null; empezar(); },
  async fijar(_, b) { b.disabled = true; const p = m.centro(); if (!enZona(p)) { b.disabled = false; return toast("Ese punto está fuera de la zona de servicio."); } const n = s.centro && distancia(s.centro, p) < 5 && s.centroNombre ? s.centroNombre : await nombrar(p); elegirLugar({ ...p, nombre: n }); },
  async pedir(_, b) {
    if (!s.yo && !(await entrar())) return; if (activo()) return;
    b = $('[data-a="pedir"]') || b;
    await hacer(b, async () => { 
      if (s.luego && !s.preferido) {
        const para = new Date($("#para")?.value || s.para).getTime(); if (!para) throw Object.assign(new Error("Elige el día y la hora de tu reserva."), { codigo: 400 });
        const r = await api("POST", "/api/reservas", { origen: s.origen, destino: s.destino, referencia: s.referencia, pago: s.pago, para }); s.reservas = [...s.reservas, r].sort((a, b) => a.para - b.para);
        s.luego = false; s.para = ""; s.destino = null; s.cot = null; s.referencia = ""; s.fase = "inicio"; location.hash = "#viajes"; return toast(`Reservado para ${fechaTxt(r.para).toLowerCase()}, ${horaTxt(r.para)}`);
      }
      const v = await api("POST", "/api/viajes", { origen: s.origen, destino: s.destino, referencia: s.referencia, pago: s.pago, preferido: s.preferido?.id }); s.pos = null; if (s.viaje?.id !== v.id) ponerViaje(v); });
  },
  cuando(d) { s.luego = !!d.v; if (s.luego && !s.para) s.para = local(Math.ceil((Date.now() + 3600000) / 900000) * 900000); pintar({ encuadra: false }); if (s.luego) $("#para")?.scrollIntoView({ block: "center" }); },
  async quitarReserva(d, b) { if (await confirmar("¿Cancelar la reserva?", "Ya no buscaremos un taxi a esa hora.", "Sí, cancelar")) hacer(b, async () => { await api("DELETE", "/api/reservas/" + d.id); s.reservas = s.reservas.filter(r => r.id !== d.id); $("#reservas").innerHTML = listaReservas(); toast("Reserva cancelada"); }); },
  clave() {
    const d = ventana(`<form class="pila" novalidate><input type="text" autocomplete="username" value="${esc(s.yo.telefono)}" hidden><div class="campo"><label for="ca">Contraseña actual</label><input id="ca" type="password" autocomplete="current-password" maxlength="60"></div><div class="campo"><label for="cn">Contraseña nueva</label><input id="cn" type="password" autocomplete="new-password" maxlength="60"><small>Al menos 6 caracteres.</small></div><p class="error" role="alert" hidden></p><button class="btn pri alto ancho">Guardar</button></form>`, { titulo: "Cambia tu contraseña" });
    $("form", d).onsubmit = e => { e.preventDefault(); hacer($(".btn.pri", d), async () => { const r = await api("POST", "/api/pasajeros/clave", { actual: $("#ca", d).value, nueva: $("#cn", d).value }); guardado.set("sesionPasajero", { token: r.token }); abrirAvisos(); d.close(); toast("Contraseña cambiada"); }); };
  },
  async cancelar(_, b) {
    const v = s.viaje; if (v.estado !== "buscando" && !(await confirmar("¿Cancelar el viaje?", `${primerNombre(v.conductor.nombre)} ya va por ti.`, "Sí, cancelar", { no: "Seguir esperando" }))) return;
    await hacer(b, async () => { await api("POST", `/api/viajes/${v.id}/cancelar`, { motivo: "" }); toast("Pedido cancelado"); });
  },
  async reintentar(_, b) { const v = s.viaje; s.origen = v.origen; s.destino = v.destino; s.referencia = v.origen.referencia || ""; s.preferido = null; s.viaje = null; await A.pedir(_, b); if (!s.viaje) ir("inicio"); },
  terminar() { s.viaje = null; s.destino = null; s.cot = null; s.preferido = null; s.referencia = ""; sincronizar(); ir("inicio"); buscarCerca(); },
  chat() { chat.abrir(s.viaje); },
  compartir() {
    const v = s.viaje, k = compartirViaje(v), e = s.yo?.emergencia;
    ventana(`<p>Quien reciba el enlace verá el taxi en el mapa hasta que llegues. No verá tu teléfono ni el chat.</p><div class="pila">${e ? `<a class="btn pri ancho" href="${esc(compartirViaje(v, digitos(e.telefono)).wa)}" target="_blank" rel="noopener">${ico("wa", 19)}Enviar a ${esc(e.nombre)}</a>` : ""}<a class="btn ${e ? "" : "pri"} ancho" href="${esc(k.wa)}" target="_blank" rel="noopener">${ico("wa", 19)}Elegir contacto en WhatsApp</a><button class="btn ancho" data-copia>Copiar enlace</button></div>`, { titulo: "Compartir mi viaje" }).querySelector("[data-copia]").onclick = () => copiar(k.enlace);
  },
  ayuda() {
    const v = s.viaje, e = s.yo?.emergencia, c = s.cfg.central;
    const d = ventana(`<p>Si estás en peligro, llama primero al 911.</p><div class="pila"><a class="btn rojo alto ancho" href="tel:911">${ico("tel")}Llamar al 911</a>
      <a class="btn ancho" href="${esc(compartirViaje(v, digitos(e?.telefono)).wa)}" target="_blank" rel="noopener">${ico("wa", 19)}${e ? `Avisar a ${esc(e.nombre)}` : "Avisar a un contacto"}</a>
      ${c.telefono ? `<a class="btn ancho" href="tel:+${digitos(c.telefono)}">${ico("tel", 19)}Llamar a la central</a>` : ""}<button class="btn ancho" data-alerta>${ico("ayuda", 19)}Enviar alerta a la central</button><p class="gris chico">La alerta aparece en el Panel de la cooperativa con los datos de tu viaje. Solo la verán si alguien lo tiene abierto.</p></div>`, { titulo: "Ayuda y seguridad" });
    $("[data-alerta]", d).onclick = ev => hacer(ev.currentTarget, async () => { await api("POST", `/api/viajes/${v.id}/alerta`, {}); toast("Alerta enviada a la central"); });
  },
  estrella(d) { s.estrellas = +d.n; pintar({ encuadra: false }); }, tag(d, b) { s.tags.has(d.v) ? s.tags.delete(d.v) : s.tags.add(d.v); b.setAttribute("aria-pressed", s.tags.has(d.v)); },
  calificar(_, b) { return hacer(b, async () => { await api("POST", `/api/viajes/${s.viaje.id}/calificar`, { estrellas: s.estrellas, etiquetas: [...s.tags], comentario: $("#com").value }); toast("Gracias por calificar"); A.terminar(); }); },
  async favorito(d, b) { await favorito(d.id, b); if (s.fase === "calificar") pintar({ encuadra: false }); },
  perfil(d) { verPerfil(d.id); }, filtro(d) { s.filtro = d.v; $$('[data-a="filtro"]').forEach(b => b.setAttribute("aria-checked", b.dataset.v === d.v)); pintarTaxistas(); },
  entrar: () => entrar("Con tu cuenta guardas tus viajes, tus lugares y tus taxistas de confianza."),
  detalle(d) {
    const v = s.historial[+d.i], fin = v.estado === "finalizado";
    const w = ventana(`<p class="gris">${fechaTxt(v.creado)}, ${horaTxt(v.creado)}. ${!fin ? "Viaje cancelado." : v.precioFinal == null ? `Pagaste ${pagoTxt(v.pago)}.` : `Pagaste ${dinero(v.precioFinal)} ${pagoTxt(v.pago)}.`}</p>${tramoFijo(v)}${v.conductor ? puerta(v.conductor) : ""}
      ${v.conductor ? `<div class="acciones"><a class="accion" href="tel:+${digitos(v.conductor.telefono)}">${ico("tel")}Llamar</a></div><p class="gris chico">¿Olvidaste algo en el taxi? Llama al conductor.</p>` : ""}
      ${fin && !v.calificado ? `<button class="btn ancho" data-c>${ico("estrella", 18)}Calificar este viaje</button>` : ""}<button class="btn pri ancho" data-o>Pedir de nuevo</button>`, { titulo: "Detalle del viaje" });
    const al = (q, f) => { const b = $(q, w); if (b) b.onclick = () => { w.close(); f(); }; };
    al("[data-c]", () => { if (activo()) return toast("Termina tu viaje actual primero."); s.viaje = v; s.estrellas = 0; s.tags.clear(); ir("calificar"); });
    al("[data-o]", () => { if (activo()) return toast("Ya tienes un viaje en curso."); s.origen = v.origen; s.destino = v.destino; s.referencia = v.origen?.referencia || ""; s.preferido = null; empezar(); });
  },
  foto(_, b) { return hacer(b, async () => { const f = await elegirFoto(); if (!f) return; s.yo.foto = (await api("PUT", "/api/foto", f)).foto; VISTAS.cuenta(); toast("Foto guardada"); }); },
  nombre() { const d = ventana(`<form class="pila"><div class="campo"><label for="nn">Nombre y apellido</label><input id="nn" maxlength="60" value="${esc(s.yo.nombre)}" autocomplete="name"></div><p class="error" role="alert" hidden></p><button class="btn pri ancho">Guardar</button></form>`, { titulo: "Cambiar nombre" }); $("form", d).onsubmit = e => { e.preventDefault(); hacer($(".btn.pri", d), async () => { await guardarYo({ nombre: $("#nn", d).value }); d.close(); VISTAS.cuenta(); }); }; },
  lugar(d) { if (activo()) return toast("Podrás cambiarlo cuando termine tu viaje."); s.campo = d.campo; s.q = ""; s.hallados = []; s.volverA = "inicio"; ir("buscar"); setTimeout(() => $("#q")?.focus(), 60); },
  emergencia() {
    const e = s.yo.emergencia, d = ventana(`<form class="pila"><p class="gris">Podrás enviarle tu viaje en vivo con un toque.</p><div class="campo"><label for="en">Nombre</label><input id="en" maxlength="40" value="${esc(e?.nombre || "")}"></div><div class="campo"><label for="et">Celular</label><input id="et" type="tel" maxlength="20" placeholder="099 123 4567" value="${esc(e?.telefono || "")}"></div><p class="error" role="alert" hidden></p><button class="btn pri ancho">Guardar</button>${e ? `<button type="button" class="enlace rojo" data-q style="justify-self:center">Quitar contacto</button>` : ""}</form>`, { titulo: "Contacto de confianza" });
    const g = (b, x) => hacer(b, async () => { await guardarYo({ emergencia: x }); d.close(); VISTAS.cuenta(); }); $("form", d).onsubmit = ev => { ev.preventDefault(); g($(".btn.pri", d), { nombre: $("#en", d).value, telefono: $("#et", d).value }); }; const q = $("[data-q]", d); if (q) q.onclick = () => g(q, null);
  },
  invitar() { open(`https://wa.me/?text=${encodeURIComponent(`Pide tu taxi en Quinindé con la Cooperativa Los Jardines: ${location.origin}`)}`, "_blank", "noopener"); },
  tema: cambiarTema,
  async salir() { if (activo()) return toast("Termina o cancela tu viaje antes de salir."); await quitarAvisos(api); cerrarSesion(); toast("Cerraste tu sesión"); },
  async borrar(_, b) { if (await confirmar("¿Borrar tu cuenta?", "Se borran tu nombre, celular, foto y lugares guardados. No se puede deshacer.", "Sí, borrar mi cuenta")) await hacer(b, async () => { await api("DELETE", "/api/pasajeros/yo"); guardado.set("tuvoCuenta", null); guardado.set("recientes", null); cerrarSesion(); toast("Tu cuenta fue borrada"); }); }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) A[b.dataset.a]?.(b.dataset, b); });
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "q") { s.q = t.value; s.buscando = s.q.trim().length >= 3; $("#resultados").innerHTML = resultados(); buscarLejos(); }
  else if (t.id === "qt") { s.qt = t.value; pintarTaxistas(); } else if (t.dataset.guarda) s[t.dataset.guarda] = t.value;
});
document.addEventListener("change", e => { const t = e.target, k = t.dataset.menu; if (k === "pago") { s.pago = t.value; guardado.set("pago", t.value); pintar({ encuadra: false }); } else if (k === "cuando") A.cuando({ v: t.value }); });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "q" && s.lista.length && s.q) elegirLugar(s.lista[0]); });

function ruta() {
  const [v, id] = (location.hash || "#pedir").slice(1).split("/");
  if (v === "seguir" && id) return location.reload();
  if (v === "panel") return location.replace("/panel");
  if (v === "taxi" && id) { history.replaceState(null, "", "#taxistas"); s.vista = "taxistas"; mostrarVista(); return verPerfil(id); }
  s.vista = v === "taxis" ? "taxistas" : VISTAS[v] ? v : "pedir"; mostrarVista();
}

// ---------- Seguir el viaje de otra persona ----------
async function seguir(t) {
  document.body.classList.add("sin-barra"); $("#ubicame").hidden = true;
  const nada = () => { hoja.pintar(`<div class="vacio"><b>Este enlace ya no está disponible</b>Pide a la persona que lo comparta de nuevo.<br><a class="btn pri" href="/">Ir a Taxis Los Jardines</a></div>`, "nada"); };
  let v, pos;
  const texto = () => ({ buscando: "Está buscando un taxi", en_camino: "El taxi va a recogerle", llego: "El taxi ya llegó a recogerle", en_viaje: v.destino && pos ? `Llega en ${minTxt(segundosA(distancia(pos, v.destino)))}` : "Va en camino", finalizado: "Llegó a su destino", cancelado: "El viaje se canceló", sin_taxi: "No encontró taxi" }[v.estado]);
  const dibujar = enc => {
    const va = v.estado === "en_viaje";
    hoja.pintar(`<div class="pila"><div data-corte="min"><p class="gris">Viaje de ${esc(v.pasajero)}</p><h1>${texto()}</h1>${v.destino ? `<p class="gris">Destino: ${esc(v.destino.nombre)}</p>` : ""}</div>${v.conductor ? puerta(v.conductor, { toca: false }) : ""}</div>`, v.estado);
    m.soloAutos(new Set(pos && v.conductor ? ["t"] : [])); if (pos && v.conductor) m.auto("t", pos, { titulo: v.conductor.unidad });
    m.ruta(va ? v.ruta : v.recogida?.linea); m.pin("origen", va ? null : v.origen); m.pin("destino", v.destino); if (enc) m.encuadrar([pos, v.destino, va ? null : v.origen]);
  };
  const traer = async () => { const r = await api("GET", "/api/seguir/" + t).catch(e => (e.codigo === 404 ? nada() : toast(e.message))); if (r) { v = r; pos = r.pos; dibujar(true); } return r; };
  if (!(await traer())) return;
  conectar({ api, url: "/api/eventos?seguir=" + t, al(e) { if (e.tipo === "posicion") { pos = e.pos; dibujar(false); } if (e.tipo === "seguimiento") { const n = v.estado !== e.viaje.estado; v = e.viaje; pos = v.pos || (["finalizado", "cancelado"].includes(v.estado) ? null : pos); dibujar(n); } }, alConectar: traer });
}

(async () => {
  $("#ubicame").innerHTML = ico("aqui");
  try { s.cfg = await api("GET", "/api/config"); } catch { hoja.pintar(`<div class="vacio"><b>No hay conexión</b>Revisa tu internet y vuelve a intentar.<br><button class="btn pri" id="otra">Reintentar</button></div>`, "nada"); $("#otra").onclick = () => location.reload(); return; }
  cartelDemo(s.cfg); escucharActivar(api, () => s.cfg.push);
  m = crearMapa($("#mapa"), s.cfg, { tapado: () => hoja.visible(), alTocar: () => { if (!["buscar", "mapa"].includes(s.fase)) hoja.ir("min"); } });
  chat = crearChat({ rol: "pasajero", api, rapidas: ["Ya estoy afuera", "¿Por dónde vienes?", "Llevo maletas", "Voy en un minuto"], alCambiar: () => { if (s.fase === "viaje" && s.vista === "pedir") pintar({ encuadra: false }); } });
  m.alMover(nombrarCentro);
  const sg = location.hash.match(/^#seguir\/([a-f0-9]{24})$/); if (sg) return seguir(sg[1]);
  fetch("datos/lugares.json").then(r => r.json()).then(l => { s.lugares = l; if (s.fase === "inicio" && s.vista === "pedir") pintar({ encuadra: false }); }).catch(() => {});
  addEventListener("hashchange", ruta); ruta(); abrirAvisos(); buscarCerca(); setInterval(buscarCerca, 6000);
  // Si ya dio permiso antes, se usa la ubicación sin preguntar de nuevo.
  const p = await navigator.permissions?.query({ name: "geolocation" }).catch(() => null);
  if (p?.state === "granted" && !activo() && await ubicarme(false) && s.fase === "inicio") pintar();
})();
