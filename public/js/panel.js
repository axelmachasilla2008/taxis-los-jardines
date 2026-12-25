// Panel de la cooperativa: mapa en vivo, taxistas, tarifas, central e historial de viajes.
import { $, $$, esc, norm, digitos, primerNombre, guardado, dinero, horaTxt, fechaTxt, ESTADO, ico, crearApi, conectar, toast, ventana, confirmar, hacer, copiar, avatar, estrella, elegirFoto, sonar, demora, cambiarTema, cartelDemo, portada } from "./comun.js";
import { crearMapa } from "./mapa.js";

const s = { cfg: null, d: null, tab: "hoy", q: "", pos: new Map(), sucio: false };
const raiz = $("#raiz"), token = () => guardado.get("adminToken");
const api = crearApi(token, () => { if (token()) { guardado.set("adminToken", null); location.reload(); } });
const EV = { buscando: "Buscando taxi", en_camino: "Va a recoger", llego: "Esperando al pasajero", en_viaje: "En viaje", finalizado: "Terminado", cancelado: "Cancelado", sin_taxi: "Sin taxi" };
let m;

function entrada() {
  raiz.innerHTML = `<main class="entrada">${portada("Modo administrador", "Taxistas, viajes y tarifas", { antes: `<img src="img/sello.png" alt="Cooperativa en Taxi Los Jardines" width="64" height="64">` })}
    <form class="pila"><input type="text" autocomplete="username" value="administracion" hidden><div class="campo"><label for="c">Clave de administración</label><input id="c" type="password" autocomplete="current-password" maxlength="100"></div><p class="error" role="alert" hidden></p><button class="btn pri alto ancho">Entrar</button>${s.cfg.demo ? `<button type="button" class="btn ancho" data-demo>Usar la clave de prueba</button>` : ""}</form><div class="acciones"><a class="accion" href="/">${ico("usuario")}Soy pasajero</a><a class="accion" href="/conductor">${ico("auto")}Soy taxista</a></div></main>`;
  const f = $("form"); f.onsubmit = e => { e.preventDefault(); $(".error", f).hidden = true; hacer($(".btn.pri", f), async () => { guardado.set("adminToken", (await api("POST", "/api/admin/login", { clave: $("#c").value })).token); await iniciar(); }); };
  const d = $("[data-demo]"); if (d) d.onclick = () => { $("#c").value = s.cfg.demo.admin.clave; f.requestSubmit(); };
}

const filaViaje = v => `<button class="item" data-a="viaje" data-id="${esc(v.id)}"><span class="crece"><b>${esc(v.origen?.nombre || "Sin origen")}${v.destino ? ` a ${esc(v.destino.nombre)}` : ""}</b><span>${fechaTxt(v.creado)}, ${horaTxt(v.creado)}. ${esc(primerNombre(v.pasajero.nombre))}${v.conductor ? ` con unidad ${esc(v.conductor.unidad || "s/n")}` : ""}</span></span><span class="lado"><b class="num">${v.precioFinal != null ? dinero(v.precioFinal) : ""}</b><span class="chico" ${v.alerta ? 'style="color:var(--rojo);font-weight:700"' : ""}>${v.alerta ? "Pidió ayuda" : EV[v.estado]}</span></span></button>`;
const vacio = (t, x) => `<div class="vacio"><b>${t}</b>${x}</div>`;

const TABS = {
  hoy: ["Ahora", () => {
    const d = s.d, h = d.dias.at(-1), n = k => d.taxistas.filter(t => t.estado === k).length;
    return `<div class="columnas"><div class="pila"><div class="mapa-p" id="mapaP"></div>
      <section class="bloque"><h2>Viajes en curso</h2>${d.activos.length ? `<div class="lista">${d.activos.map(filaViaje).join("")}</div>` : `<p class="gris" style="padding-top:6px">Ahora no hay viajes en curso.</p>`}</section></div>
      <div class="pila"><section class="cifras fichero"><div class="t-auto"><b>${n("disponible")}</b><span>disponibles</span></div><div class="t-viaje"><b>${n("carrera")}</b><span>en carrera</span></div><div class="t-compras"><b>${d.taxistas.length}</b><span>taxistas</span></div></section>
      <section class="bloque"><h2>Últimos 7 días</h2><table><thead><tr><th>Día</th><th class="d">Viajes</th><th class="d">Sin taxi</th><th class="d">Cobrado</th></tr></thead><tbody>${[...d.dias].reverse().map(x => `<tr ${x === h ? 'class="rige"' : ""}><td>${fechaTxt(x.t + 12 * 3600000)}</td><td class="d">${x.viajes}</td><td class="d">${x.sinTaxi}</td><td class="d">${dinero(x.total)}</td></tr>`).join("")}</tbody></table><p class="gris chico" style="padding-top:8px">«Sin taxi» son pedidos que nadie aceptó: si sube, faltan taxistas disponibles a esa hora.</p></section></div></div>`;
  }],
  taxistas: ["Taxistas", () => {
    const q = norm(s.q), l = s.d.taxistas.filter(t => !q || norm(t.nombre).includes(q) || norm(t.unidad).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return `<section class="bloque pila"><div class="fila"><label class="buscador crece">${ico("buscar")}<span class="solo-lector">Buscar</span><input id="qp" type="search" placeholder="Nombre o unidad" value="${esc(s.q)}" autocomplete="off"></label><button class="btn pri" data-a="nuevo">Agregar taxista</button></div>
      <div class="lista">${l.map(t => `<button class="item" data-a="taxista" data-id="${esc(t.id)}">${avatar(t)}<span class="crece"><b>${esc(t.nombre)}</b><span>${t.unidad ? `Unidad ${esc(t.unidad)}` : "Sin unidad"}${t.placa ? `, placa ${esc(t.placa)}` : ""}${t.usuario ? "" : `. <span style="color:var(--rojo)">Sin usuario</span>`}</span></span><span class="lado"><span class="estado-t ${t.estado}">${ESTADO[t.estado]}</span><span class="chico">${t.estrellas ? estrella(t.estrellas) : ""}</span></span></button>`).join("") || (s.d.taxistas.length ? vacio("Nadie coincide", "Prueba con otro nombre.") : vacio("Todavía no hay taxistas", "Agrega al primero para que empiece a recibir pedidos."))}</div></section>`;
  }],
  viajes: ["Viajes", () => `<section class="bloque"><h2>Últimos viajes</h2><div class="lista">${s.d.recientes.map(filaViaje).join("") || vacio("Aún no hay viajes", "Aquí verás cada pedido de la última semana.")}</div></section>`],
  reservas: ["Reservas", () => `<section class="bloque"><h2>Próximas reservas</h2><p class="gris" style="padding:4px 0 8px">Unos 15 minutos antes, la aplicación busca sola el taxi más cercano. Si es un viaje largo, avisa a un taxista con tiempo.</p>${s.d.reservas.map(r => `<div class="reserva"><span class="ic t-viaje">${ico("calendario")}</span><div class="crece"><b>${fechaTxt(r.para)}, ${horaTxt(r.para)}</b><p>${esc(r.pasajero.nombre)}, <a href="tel:+${digitos(r.pasajero.telefono)}">${esc(r.pasajero.telefono)}</a></p><p class="gris">${esc(r.origen.nombre)}${r.destino ? ` a ${esc(r.destino.nombre)}` : ""}${r.referencia ? `. ${esc(r.referencia)}` : ""}</p></div><button class="enlace rojo" data-a="quitarReserva" data-id="${esc(r.id)}">Cancelar</button></div>`).join("") || vacio("No hay reservas pendientes", "Cuando un pasajero reserve, la verás aquí.")}</section>`],
  pasajeros: ["Pasajeros", () => `<form class="bloque pila" id="fPas"><h2>Un pasajero olvidó su contraseña</h2><p class="gris">Busca su cuenta por el celular y créale una nueva. Antes, llámalo a ese número para confirmar que es la persona.</p><div class="campo"><label for="pt">Celular del pasajero</label><input id="pt" type="tel" maxlength="20" placeholder="099 123 4567"></div><p class="error" role="alert" hidden></p><button class="btn pri ancho">Buscar cuenta</button><div id="pasR"></div></form>`],
  tarifas: ["Tarifas", () => {
    const t = s.d.tarifas, c = t.calculo;
    return `<form class="pila-l" id="fTar" novalidate><section class="bloque pila"><label class="interruptor"><span class="crece"><b>Mostrar tarifas a los pasajeros</b><span class="gris">Apagado: la aplicación no enseña precios y el valor se acuerda con el conductor.</span></span><input type="checkbox" id="mt" role="switch" ${t.mostrar ? "checked" : ""}></label></section><div class="pila-l" id="detTar" ${t.mostrar ? "" : "hidden"}><section class="bloque pila"><h2>Precio aproximado por distancia</h2><p class="gris">La aplicación lo usa para calcular el valor de cada viaje antes de pedir.</p>${t.calculoEjemplo ? `<p class="nota azul">Son valores de ejemplo. Revísalos y guarda para confirmarlos.</p>` : ""}
      <div class="dos">${[["base", "Arranque ($)"], ["porKm", "Por kilómetro ($)"], ["minima", "Carrera mínima ($)"], ["recargoNoche", "Recargo nocturno (%)"]].map(([k, x]) => `<div class="campo"><label for="t-${k}">${x}</label><input id="t-${k}" inputmode="decimal" value="${String(c[k]).replace(".", ",")}"></div>`).join("")}
      <div class="campo"><label for="nd">Noche desde</label><input id="nd" type="time" value="${esc(t.nocheDesde)}"></div><div class="campo"><label for="nh">Noche hasta</label><input id="nh" type="time" value="${esc(t.nocheHasta)}"></div></div><p id="ejemplo" class="gris"></p></section>
      <section class="bloque pila"><h2>Tabla de destinos</h2><p class="gris">Se muestra a los pasajeros como referencia.</p><div class="pila" id="dest">${t.items.map(filaDest).join("")}</div><button type="button" class="btn ancho" data-a="masDest">Agregar destino</button></section></div>
      <p class="error" role="alert" hidden></p><button class="btn pri alto ancho">Guardar tarifas</button></form>`;
  }],
  central: ["Central", () => { const c = s.d.central; return `<form class="bloque pila" id="fCen"><h2>Contacto de la central</h2><p class="gris">Aparece cuando no hay taxis y en la ayuda durante el viaje.</p>${c.confirmado ? "" : `<p class="nota azul">El teléfono y el Facebook actuales se tomaron de un directorio. Confírmalos y guarda.</p>`}
      <div class="campo"><label for="ct">Teléfono</label><input id="ct" type="tel" maxlength="25" value="${esc(c.telefono)}"></div><div class="campo"><label for="cw">WhatsApp</label><input id="cw" type="tel" maxlength="25" placeholder="+593 9X XXX XXXX" value="${esc(c.whatsapp)}"></div><div class="campo"><label for="cf">Página de Facebook</label><input id="cf" type="url" maxlength="200" value="${esc(c.facebook)}"></div><p class="error" role="alert" hidden></p><button class="btn pri ancho">Guardar contacto</button></form>`; }]
};
const filaDest = i => `<div class="nota pila" data-dest><div class="campo"><label>Destino<input name="destino" maxlength="60" value="${esc(i.destino)}"></label></div><div class="dos"><div class="campo"><label>Día<input name="dia" maxlength="30" placeholder="$1,50" value="${esc(i.dia)}"></label></div><div class="campo"><label>Noche<input name="noche" maxlength="30" placeholder="$2,00" value="${esc(i.noche)}"></label></div></div><button type="button" class="enlace rojo" data-a="menosDest" style="justify-self:start">Quitar destino</button></div>`;

function pintar() {
  $("#tabs").innerHTML = Object.entries(TABS).map(([k, [t]]) => `<button class="ficha" aria-pressed="${k === s.tab}" data-a="tab" data-v="${k}">${t}</button>`).join("");
  const y = scrollY; s.sucio = false; m = null; $("#cuerpo").innerHTML = TABS[s.tab][1](); scrollTo(0, y);
  if (s.tab === "hoy") { m = crearMapa($("#mapaP"), s.cfg); pintarMapa(); const p = s.d.taxistas.filter(t => t.pos).map(t => t.pos); if (p.length) m.map.fitBounds(p.map(x => [x.lat, x.lng]), { padding: [50, 50], maxZoom: 15 }); }
  if (s.tab === "tarifas") ejemplo();
}
function pintarMapa() { if (!m) return; const ids = new Set(); for (const t of s.d.taxistas) if (t.pos) { ids.add(t.id); m.auto(t.id, t.pos, { titulo: t.unidad || primerNombre(t.nombre), ocupado: t.estado !== "disponible", alTocar: () => A.taxista({ id: t.id }) }); } m.soloAutos(ids); }
// Se actualiza solo, pero nunca mientras alguien está escribiendo en un formulario.
const refrescar = demora(async () => {
  const d = await api("GET", "/api/admin/resumen").catch(() => null); if (!d) return; const antes = s.d; s.d = d;
  if (s.sucio || ["tarifas", "central", "pasajeros"].includes(s.tab) || document.activeElement?.id === "qp") return;
  if (s.tab === "hoy" && antes && m && JSON.stringify([antes.activos, antes.dias, antes.taxistas.map(t => t.estado)]) === JSON.stringify([d.activos, d.dias, d.taxistas.map(t => t.estado)])) return pintarMapa();
  const v = m && [m.map.getCenter(), m.map.getZoom()]; pintar(); if (v && m) m.map.setView(...v, { animate: false });
}, 400);

const nval = id => Number($(id).value.trim().replace(",", "."));
function ejemplo() { const [b, k, mi, r] = ["#t-base", "#t-porKm", "#t-minima", "#t-recargoNoche"].map(nval), e = $("#ejemplo"); if ([b, k, mi, r].some(Number.isNaN)) { e.textContent = "Escribe solo números."; return; } const p = km => Math.max(mi, b + km * k); e.textContent = `Ejemplo: 2 km cuestan ${dinero(p(2))} de día y ${dinero(p(2) * (1 + r / 100))} de noche; 10 km, ${dinero(p(10))} de día. La aplicación redondea a 25 centavos.`; }

const limpio = x => norm(x).replace(/[^a-z0-9]/g, "").slice(0, 24);
const clave = () => { const L = "abcdefghjkmnpqrstuvwxyz23456789", a = crypto.getRandomValues(new Uint32Array(8)), t = [...a].map(x => L[x % L.length]).join(""); return t.slice(0, 4) + "-" + t.slice(4); };
function sugerido(n, u) { const b = (limpio(primerNombre(n)) || "taxista") + digitos(u); let x = b, k = 2; while (s.d.taxistas.some(t => t.usuario === x)) x = b + k++; return x.length < 3 ? x + "taxi" : x; }
async function darAcceso(t) {
  const usuario = t.usuario || sugerido(t.nombre, t.unidad), c = clave(); await api("PUT", `/api/admin/taxistas/${t.id}/acceso`, { usuario, clave: c });
  const txt = `Hola ${primerNombre(t.nombre)}, estos son tus datos para recibir pedidos de Taxis Los Jardines:\nUsuario: ${usuario}\nContraseña: ${c}\nEntra aquí: ${location.origin}/conductor`;
  const d = ventana(`<p>Entrégaselos a ${esc(primerNombre(t.nombre))} ahora: la contraseña no se vuelve a mostrar.</p><div class="nota"><p>Usuario: <b style="user-select:all">${esc(usuario)}</b></p><p>Contraseña: <b style="user-select:all">${esc(c)}</b></p></div><a class="btn pri ancho" target="_blank" rel="noopener" href="https://wa.me/${digitos(t.telefono)}?text=${encodeURIComponent(txt)}">${ico("wa", 19)}Enviar por WhatsApp</a><button class="btn ancho" data-c>Copiar</button><button class="btn ancho" data-cierra>Listo</button>`, { titulo: "Datos de acceso", fija: true }); $("[data-c]", d).onclick = () => copiar(txt); refrescar();
}
function formulario(t) {
  const x = t || { nombre: "", telefono: "", unidad: "", placa: "", modelo: "", color: "Amarillo", desde: "" };
  const d = ventana(`<form class="pila" novalidate><div class="campo"><label for="fn">Nombre completo</label><input id="fn" maxlength="60" value="${esc(x.nombre)}"></div><div class="campo"><label for="ft">Teléfono con código de país</label><input id="ft" type="tel" maxlength="25" placeholder="+593 9X XXX XXXX" value="${esc(x.telefono)}"></div>
    <div class="dos"><div class="campo"><label for="fu">Unidad</label><input id="fu" maxlength="6" placeholder="017" value="${esc(x.unidad)}"></div><div class="campo"><label for="fp">Placa</label><input id="fp" maxlength="10" placeholder="ABC-1234" autocapitalize="characters" value="${esc(x.placa)}"></div><div class="campo"><label for="fm">Vehículo</label><input id="fm" maxlength="40" placeholder="Chevrolet Sail" value="${esc(x.modelo)}"></div><div class="campo"><label for="fc">Color</label><input id="fc" maxlength="20" value="${esc(x.color)}"></div></div>
    <div class="campo"><label for="fd">Socio desde el año</label><input id="fd" inputmode="numeric" maxlength="4" placeholder="2015" value="${esc(x.desde || "")}"></div><p class="error" role="alert" hidden></p><button class="btn pri alto ancho">${t ? "Guardar cambios" : "Agregar y crear su usuario"}</button></form>`, { titulo: t ? "Editar taxista" : "Agregar taxista" });
  $("form", d).onsubmit = e => { e.preventDefault(); $(".error", d).hidden = true; const v = i => $("#" + i, d).value.trim(), datos = { nombre: v("fn"), telefono: v("ft"), unidad: v("fu"), placa: v("fp"), modelo: v("fm"), color: v("fc"), desde: v("fd") };
    hacer($(".btn.pri", d), async () => { if (t) { await api("PATCH", "/api/admin/taxistas/" + t.id, datos); d.close(); toast("Cambios guardados"); refrescar(); } else { const { id } = await api("POST", "/api/admin/taxistas", datos); d.close(); await darAcceso({ id, ...datos }); } }); };
}
const A = {
  tab(d) { s.tab = d.v; pintar(); scrollTo(0, 0); refrescar(); }, nuevo: () => formulario(), tema: cambiarTema, salir() { guardado.set("adminToken", null); location.reload(); },
  masDest() { $("#dest").insertAdjacentHTML("beforeend", filaDest({ destino: "", dia: "", noche: "" })); s.sucio = true; $$('[name="destino"]').at(-1).focus(); }, menosDest(_, b) { b.closest("[data-dest]").remove(); s.sucio = true; },
  async quitarReserva(x, b) { if (await confirmar("¿Cancelar la reserva?", "Avisa también al pasajero por teléfono.", "Sí, cancelar")) hacer(b, async () => { await api("DELETE", "/api/reservas/" + x.id); toast("Reserva cancelada"); refrescar(); }); },
  async clavePas(x, b) {
    if (!(await confirmar("¿Crear una contraseña nueva?", "La anterior dejará de servir y se cerrará su sesión.", "Sí, crear nueva", { rojo: false }))) return;
    hacer(b, async () => {
      const c = clave(); await api("PUT", `/api/admin/pasajeros/${x.id}/clave`, { clave: c }); const txt = `Hola ${primerNombre(x.nombre)}, tu contraseña nueva de Taxis Los Jardines es: ${c}\nEntra aquí: ${location.origin}\nPuedes cambiarla en Cuenta.`;
      const d = ventana(`<p>Entrégasela ahora: no se vuelve a mostrar.</p><div class="nota"><p>Contraseña: <b style="user-select:all">${esc(c)}</b></p></div><a class="btn pri ancho" target="_blank" rel="noopener" href="https://wa.me/${digitos(x.tel)}?text=${encodeURIComponent(txt)}">${ico("wa", 19)}Enviar por WhatsApp</a><button class="btn ancho" data-c>Copiar</button><button class="btn ancho" data-cierra>Listo</button>`, { titulo: "Contraseña nueva", fija: true }); $("[data-c]", d).onclick = () => copiar(txt);
    });
  },
  taxista(x) {
    const t = s.d.taxistas.find(y => y.id === x.id); if (!t) return;
    const d = ventana(`<div class="fila">${avatar(t, "g")}<div class="crece"><h2>${esc(t.nombre)}</h2><p class="gris">${esc(t.telefono)}</p><p class="gris">${t.unidad ? `Unidad ${esc(t.unidad)}` : "Sin unidad"}${t.usuario ? `, usuario ${esc(t.usuario)}` : ""}</p></div></div><div class="cifras"><div><b>${t.estrellas ? String(t.estrellas).replace(".", ",") : "Nuevo"}</b><span>calificación</span></div><div><b>${t.viajes}</b><span>viajes</span></div></div>
      <div class="seg estado" role="radiogroup" aria-label="Estado">${["disponible", "carrera", "no"].map(k => `<button role="radio" data-v="${k}" aria-checked="${k === t.estado}">${ESTADO[k]}</button>`).join("")}</div>
      <div class="acciones"><a class="accion" href="tel:+${digitos(t.telefono)}">${ico("tel")}Llamar</a><button class="accion" data-e>${ico("editar")}Editar</button><button class="accion" data-f>${ico("camara")}Foto</button></div><button class="btn ancho" data-k>${t.usuario ? "Crear una contraseña nueva" : "Crear su usuario"}</button><button class="enlace rojo" data-b style="justify-self:center">Quitar de la cooperativa</button>`, { titulo: "Taxista" });
    $(".seg", d).onclick = e => { const b = e.target.closest("[data-v]"); if (b) hacer(b, async () => { await api("PUT", `/api/admin/taxistas/${t.id}/estado`, { estado: b.dataset.v }); $$("[data-v]", d).forEach(z => z.setAttribute("aria-checked", z === b)); refrescar(); }); };
    $("[data-e]", d).onclick = () => { d.close(); formulario(t); }; $("[data-f]", d).onclick = e => hacer(e.currentTarget, async () => { const f = await elegirFoto(); if (!f) return; await api("PUT", "/api/foto/" + t.id, f); d.close(); toast("Foto guardada"); refrescar(); });
    $("[data-k]", d).onclick = async e => { const b = e.currentTarget; if (t.usuario && !(await confirmar("¿Crear una contraseña nueva?", `La actual de ${primerNombre(t.nombre)} dejará de servir y se cerrará su sesión.`, "Sí, crear nueva", { rojo: false }))) return; hacer(b, async () => { await darAcceso(t); d.close(); }); };
    $("[data-b]", d).onclick = async e => { const b = e.currentTarget; if (await confirmar(`¿Quitar a ${primerNombre(t.nombre)}?`, "Se borran su perfil, su foto y su usuario. No se puede deshacer.", "Sí, quitar")) hacer(b, async () => { await api("DELETE", "/api/admin/taxistas/" + t.id); d.close(); toast("Taxista quitado"); refrescar(); }); };
  },
  viaje(x) {
    const v = [...s.d.activos, ...s.d.recientes].find(y => y.id === x.id), act = s.d.activos.some(y => y.id === x.id); if (!v) return;
    const d = ventana(`${v.alerta ? `<p class="nota roja"><b>Pidió ayuda ${v.alerta.por === "pasajero" ? "el pasajero" : "el conductor"}</b> a las ${horaTxt(v.alerta.t)}. Llama a los dos y, si hace falta, al 911.</p>` : ""}<table><tbody>${[["Estado", EV[v.estado]], ["Pasajero", `${esc(v.pasajero.nombre)}<br><a href="tel:+${digitos(v.pasajero.telefono)}">${esc(v.pasajero.telefono)}</a>`], ["Conductor", v.conductor ? `${esc(v.conductor.nombre)}, unidad ${esc(v.conductor.unidad || "s/n")}<br><a href="tel:+${digitos(v.conductor.telefono)}">${esc(v.conductor.telefono)}</a>` : "Sin asignar"], ["Desde", `${esc(v.origen?.nombre || "")}${v.origen?.referencia ? `<br><span class="gris">${esc(v.origen.referencia)}</span>` : ""}`], ["Hasta", esc(v.destino?.nombre || "Sin indicar")], ["Valor", v.precioFinal != null ? `${dinero(v.precioFinal)}, ${v.pago}` : v.precio ? `${dinero(v.precio.valor)} aprox., ${v.pago}` : `${v.estado === "finalizado" ? "Sin anotar" : "A convenir"}, ${v.pago}`], v.estrellas && ["Calificación", `${estrella(v.estrellas)}${v.comentario ? `<br>${esc(v.comentario)}` : ""}`]].filter(Boolean).map(([a, b]) => `<tr><td class="gris">${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>${act ? `<button class="btn rojo ancho" data-x>Cancelar este viaje</button>` : ""}`, { titulo: "Viaje" });
    const b = $("[data-x]", d); if (b) b.onclick = async () => { if (await confirmar("¿Cancelar el viaje?", "Se avisará al pasajero y al conductor.", "Sí, cancelar")) hacer(b, async () => { await api("POST", `/api/viajes/${v.id}/cancelar`, { motivo: "central" }); d.close(); toast("Viaje cancelado"); refrescar(); }); };
  }
};
document.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) A[b.dataset.a]?.(b.dataset, b); });
document.addEventListener("input", e => { if (e.target.closest("#fTar,#fCen")) { s.sucio = true; if (e.target.id.startsWith("t-")) ejemplo(); if (e.target.id === "mt") $("#detTar").hidden = !e.target.checked; } if (e.target.id === "qp") { s.q = e.target.value; const p = e.target.selectionStart; pintar(); const q = $("#qp"); q.focus(); q.setSelectionRange(p, p); } });
document.addEventListener("submit", e => {
  if (e.target.id === "fTar") { e.preventDefault(); $(".error", e.target).hidden = true; hacer($(".btn.pri", e.target), async () => {
    if (!$("#mt").checked) { await api("PUT", "/api/admin/tarifas", { mostrar: false }); s.sucio = false; s.d = await api("GET", "/api/admin/resumen"); pintar(); return toast("Los pasajeros ya no ven precios"); }
    const calculo = { base: nval("#t-base"), porKm: nval("#t-porKm"), minima: nval("#t-minima"), recargoNoche: nval("#t-recargoNoche") }; if (Object.values(calculo).some(n => Number.isNaN(n) || n < 0)) throw Object.assign(new Error("Revisa los precios: escribe solo números, por ejemplo 1,50."), { codigo: 400 });
    const items = $$("[data-dest]").map(r => Object.fromEntries($$("input", r).map(i => [i.name, i.value]))); await api("PUT", "/api/admin/tarifas", { mostrar: true, items, calculo, nocheDesde: $("#nd").value, nocheHasta: $("#nh").value }); s.sucio = false; s.d = await api("GET", "/api/admin/resumen"); pintar(); toast("Tarifas guardadas"); }); }
  if (e.target.id === "fPas") { e.preventDefault(); $(".error", e.target).hidden = true; $("#pasR").innerHTML = ""; hacer($(".btn.pri", e.target), async () => { const p = await api("GET", "/api/admin/pasajeros?tel=" + encodeURIComponent($("#pt").value)); $("#pasR").innerHTML = `<div class="nota pila"><div><b>${esc(p.nombre)}</b><p>${esc(p.telefono)}</p><p class="gris">${p.viajes} ${p.viajes === 1 ? "viaje" : "viajes"}, cuenta creada: ${fechaTxt(p.creado).toLowerCase()}</p></div><div class="acciones"><a class="accion" href="tel:+${digitos(p.telefono)}">${ico("tel")}Llamar</a><button type="button" class="accion" data-a="clavePas" data-id="${esc(p.id)}" data-tel="${esc(p.telefono)}" data-nombre="${esc(p.nombre)}">${ico("llave")}Contraseña nueva</button></div></div>`; }); }
  if (e.target.id === "fCen") { e.preventDefault(); hacer($(".btn.pri", e.target), async () => { await api("PUT", "/api/admin/central", { telefono: $("#ct").value, whatsapp: $("#cw").value, facebook: $("#cf").value }); s.sucio = false; s.d = await api("GET", "/api/admin/resumen"); pintar(); toast("Contacto guardado"); }); }
});
async function iniciar() {
  s.d = await api("GET", "/api/admin/resumen");
  raiz.innerHTML = `<main class="panel">${portada("Modo administrador", "Cooperativa en Taxi Los Jardines", { clase: "del-panel", antes: `<img src="img/sello.png" alt="" width="56" height="56">` })}<div class="fila"><div class="panel-tabs crece" id="tabs"></div><a class="redondo plano" href="/" aria-label="Ver la aplicación de pasajeros">${ico("casa")}</a><button class="redondo plano" data-a="tema" aria-label="Cambiar tema">${ico("luna")}</button><button class="redondo plano" data-a="salir" aria-label="Salir del modo administrador">${ico("salir")}</button></div><div id="cuerpo"></div></main>`; pintar();
  conectar({ api, alConectar: refrescar, al(e) {
    if (e.tipo === "posicion") { const t = s.d.taxistas.find(x => x.id === e.id); if (t) { t.pos = e.pos; if (m) pintarMapa(); } }
    else if (e.tipo === "alerta") { sonar([1319, 988, 1319, 988], [400, 150, 400]); refrescar(); const v = e.viaje; if (!s.d.activos.some(x => x.id === v.id)) s.d.activos.push(v); else s.d.activos = s.d.activos.map(x => (x.id === v.id ? v : x)); A.viaje({ id: v.id }); }
    else if (["viajes", "directorio"].includes(e.tipo)) refrescar();
  } });
}
(async () => {
  try { s.cfg = await api("GET", "/api/config"); cartelDemo(s.cfg); if (!token()) return entrada(); await iniciar(); }
  catch (e) { console.error(e); raiz.innerHTML = `<div class="vacio"><b>No se pudo abrir el Panel</b>${esc(e.message)}<br><a class="btn pri" href="">Reintentar</a></div>`; }
})();
