// Piezas que comparten las tres pantallas: pasajero, conductor y panel.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const digitos = s => String(s ?? "").replace(/\D/g, "");
export const primerNombre = n => String(n || "").trim().split(/\s+/)[0] || "";
export const guardado = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

// ---------- Textos ----------
export const dinero = n => "$" + Number(n || 0).toLocaleString("es-EC", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).replace(".", ",");
export const pagoTxt = p => (p === "transferencia" ? "por transferencia" : "en efectivo");
export const distTxt = m => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0).replace(".", ",")} km`);
export const minTxt = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };
export const unosMin = s => (s < 90 ? "1 min" : `unos ${minTxt(s)}`);
// Hora de llegada: "a las 18:42".
export const llegaTxt = seg => horaTxt(Date.now() + Math.max(60, seg) * 1000);
export const horaTxt = t => new Date(t).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hour12: false });
export const fechaTxt = t => {
  const d = new Date(t), h = new Date(), dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), n = Math.round((dia(h) - dia(d)) / 86400000);
  return n === 0 ? "Hoy" : n === 1 ? "Ayer" : d.toLocaleDateString("es-EC", { weekday: "short", day: "numeric", month: "short" });
};
export const SERVICIOS = { aire: "Aire acondicionado", maletero: "Maletero grande", mascotas: "Acepta mascotas", ninos: "Silla para niños", silla_ruedas: "Lleva silla de ruedas", fuera_ciudad: "Viajes a otras ciudades", encomiendas: "Encomiendas", transferencia: "Recibe transferencia" };
export const ETIQUETAS = { puntual: "Puntual", amable: "Amable", conduce_bien: "Conduce con cuidado", auto_limpio: "Carro limpio", conoce_rutas: "Conoce las rutas", precio_justo: "Precio justo" };
export const ESTADO = { disponible: "Disponible", carrera: "En carrera", no: "No disponible" };

// ---------- Iconos ----------
const I = {
  bajar: '<path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 19.500h14"/>',
  campana: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4"/>', calendario: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 3v4M16 3v4"/>', llave: '<circle cx="8" cy="15" r="4.500"/><path d="M11.200 11.800 20 3M16 7l3 3"/>',
  buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>', casa: '<path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>', trabajo: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M3 13h18"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l1.8-3.2A8 8 0 1 1 21 12z"/>', tel: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  compartir: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>', ayuda: '<path d="M12 3 4 6v6c0 4.6 3.2 8 8 9.5 4.8-1.5 8-4.9 8-9.5V6z"/><path d="M12 8.5v4.5M12 16.2v.1"/>',
  estrella: '<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/>', corazon: '<path d="M12 20.5S3.5 15.6 3.5 9.3A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.7c0 6.3-8.5 11.2-8.5 11.2z"/>', atras: '<path d="m15 5-7 7 7 7"/>', cerrar: '<path d="M6 6l12 12M18 6 6 18"/>', sigue: '<path d="m9 6 6 6-6 6"/>',
  aqui: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>', reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.6-4.4 3.8-6.5 8-6.5s7.400 2.100 8 6.500"/>',
  personas: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c.5-3.800 3-5.500 6.500-5.500s6 1.700 6.500 5.500M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.900c2 .7 3.200 2.400 3.500 5.100"/>',
  auto: '<path d="M4 16v-3.500l2-5.500a1.500 1.500 0 0 1 1.400-1h9.200a1.500 1.500 0 0 1 1.400 1l2 5.500V16a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4.500 12h15M9.500 6V3.500h5V6"/><circle cx="7.500" cy="17.500" r="1.800"/><circle cx="16.500" cy="17.500" r="1.800"/>', mapa: '<path d="M12 21.500S5 15 5 9.500a7 7 0 0 1 14 0C19 15 12 21.500 12 21.500z"/><circle cx="12" cy="9.500" r="2.500"/>', camara: '<path d="M4 8h3.500L9 5.500h6L16.500 8H20a1 1 0 0 1 1 1v9.500a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.500" r="3.500"/>',
  ir: '<path d="m3 11 18-8-8 18-2.500-7.500z"/>', ok: '<path d="M20 6 9 17l-5-5"/>', enviar: '<path d="M12 19V5M6 11l6-6 6 6"/>', salir: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', luna: '<path d="M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800z"/>', dinero: '<rect x="2.500" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.800"/>', edificio: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 10h4a1 1 0 0 1 1 1v10M2.500 21h19M8 8.500h3M8 12.500h3M8 16.500h3"/>', qr: '<rect x="3.500" y="3.500" width="6.500" height="6.500" rx="1"/><rect x="14" y="3.500" width="6.500" height="6.500" rx="1"/><rect x="3.500" y="14" width="6.500" height="6.500" rx="1"/><path d="M14 14h3v3M20.500 14v6.500H14"/>',
  salud: '<path d="M12 5v14M5 12h14"/>', estudio: '<path d="m2 9 10-5 10 5-10 5zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500"/>', compras: '<path d="M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2"/>', borrar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', editar: '<path d="m4 20 1-4.500L16 4.500l3.500 3.500L8.500 19z"/>', wa: '<path d="M3.500 20.500 5 16a8.500 8.500 0 1 1 3.200 3.100z"/><path d="M9 9.500c.5 2.500 2.500 4.500 5 5"/>'
};
export const ico = (n, t = 21) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || I.mapa}</svg>`;

// ---------- Servidor ----------
export function crearApi(token, alVencer) {
  return async (metodo, url, body) => {
    const t = token(), foto = body instanceof Blob;
    let r;
    try {
      r = await fetch(url, { method: metodo, headers: { ...(body && { "Content-Type": foto ? "image/jpeg" : "application/json" }), ...(t && { Authorization: "Bearer " + t }) }, body: foto ? body : body && JSON.stringify(body) });
    } catch { throw Object.assign(new Error("No hay conexión. Revisa tu internet e intenta de nuevo."), { red: true }); }
    const d = r.status === 204 ? null : await r.json().catch(() => null);
    if (r.ok) return d;
    if (r.status === 401 && t && alVencer) alVencer();
    throw Object.assign(new Error(d?.error || "El servidor no respondió. Intenta de nuevo."), { codigo: r.status });
  };
}

// Avisos en vivo, con reconexión automática. Cada vez que conecta se pide el estado completo, por si algo se perdió.
export function conectar({ api, url, al, alConectar }) {
  let es, intentos = 0, espera, fin = false;
  const cartel = v => { let c = $(".sin-red"); if (v && !c) { c = document.createElement("div"); c.className = "sin-red"; c.setAttribute("role", "status"); c.textContent = "Sin conexión, reintentando…"; document.body.append(c); } else if (!v) c?.remove(); };
  async function abrir() {
    clearTimeout(espera); es?.close(); es = null; if (fin) return;
    try {
      const u = url || "/api/eventos?t=" + (await api("POST", "/api/eventos/boleto")).t;
      if (fin) return;
      const yo = es = new EventSource(u);
      yo.onopen = () => { intentos = 0; cartel(false); alConectar?.(); };
      yo.onmessage = e => { try { al(JSON.parse(e.data)); } catch (x) { console.error(x); } };
      yo.onerror = () => { if (es === yo) { yo.close(); es = null; otra(); } };
    } catch { otra(); }
  }
  function otra() { if (fin) return; intentos++; if (intentos > 1) cartel(true); clearTimeout(espera); espera = setTimeout(abrir, Math.min(15000, 800 * 2 ** intentos)); }
  addEventListener("online", abrir);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !fin) es ? alConectar?.() : abrir(); });
  abrir();
  return () => { fin = true; es?.close(); clearTimeout(espera); cartel(false); };
}

// ---------- Ventanas y avisos ----------
let toastT;
export function toast(msg) {
  let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); if ("popover" in t) t.popover = "manual"; document.body.append(t); }
  t.textContent = msg;
  if (t.showPopover) { try { t.hidePopover(); } catch {} t.showPopover(); } else t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidePopover ? t.hidePopover() : (t.hidden = true); }, 3600);
}
export function ventana(html, { clase = "", titulo = "", alCerrar, fija = false } = {}) {
  const d = document.createElement("dialog"); d.className = clase;
  d.innerHTML = titulo ? `<div class="dlg"><div class="dlg-tope"><h2>${esc(titulo)}</h2>${fija ? "" : `<button class="redondo plano" data-cierra aria-label="Cerrar">${ico("cerrar", 16)}</button>`}</div>${html}</div>` : html;
  document.body.append(d);
  d.addEventListener("click", e => { if (e.target.closest("[data-cierra]") || (e.target === d && !fija)) d.close(); });
  if (fija) d.addEventListener("cancel", e => e.preventDefault()); else bajarParaCerrar(d);
  // El contenido se queda un momento mientras la ventana baja.
  d.addEventListener("close", () => { d.inert = true; setTimeout(() => d.remove(), 320); alCerrar?.(); });
  d.showModal(); if (!d.querySelector("[autofocus]") && matchMedia("(pointer: coarse)").matches) document.activeElement?.blur();
  return d;
}
// En el celular, una ventana se cierra arrastrándola hacia abajo.
function bajarParaCerrar(d) {
  let i = null; const pone = v => { d.style.transition = "none"; d.style.transform = `translateY(${v}px)`; };
  d.addEventListener("touchstart", e => { const c = e.target.closest(".chat-msgs,.fichas,textarea,input"); i = c || e.touches.length > 1 || innerWidth >= 600 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), v: 0, u: e.touches[0].clientY, si: false }; }, { passive: true });
  d.addEventListener("touchmove", e => {
    if (!i) return; const q = e.touches[0], dy = q.clientY - i.y, dx = q.clientX - i.x, t = performance.now();
    if (!i.si) { if (Math.hypot(dx, dy) < 8) return; if (dy <= 0 || Math.abs(dx) > dy || d.scrollTop > 0) { i = null; return; } i.si = true; i.y = q.clientY; i.u = q.clientY; i.t = t; }
    if (e.cancelable) e.preventDefault(); if (t > i.t) i.v = 0.6 * (q.clientY - i.u) / (t - i.t) + 0.4 * i.v; i.u = q.clientY; i.t = t; pone(Math.max(0, q.clientY - i.y));
  }, { passive: false });
  const fin = () => { if (!i?.si) { i = null; return; } const y = i.u - i.y, sale = y > 130 || (i.v > 0.5 && y > 20); i = null; d.style.transition = ""; if (sale) d.close(); d.style.transform = ""; };
  d.addEventListener("touchend", fin); d.addEventListener("touchcancel", fin);
}
export function confirmar(titulo, texto, si, { rojo = true, no = "No, volver" } = {}) {
  return new Promise(r => {
    let v = false;
    const d = ventana(`<p>${esc(texto)}</p><div class="pila"><button class="btn ${rojo ? "rojo" : "pri"} ancho" data-si>${esc(si)}</button><button class="btn ancho" data-cierra>${esc(no)}</button></div>`, { titulo, alCerrar: () => r(v) });
    $("[data-si]", d).onclick = () => { v = true; d.close(); };
  });
}
// Ejecuta algo desde un botón: lo bloquea mientras tanto y muestra el error si falla.
export async function hacer(b, f) {
  if (b) b.disabled = true;
  try { return await f(); } catch (e) { const er = b?.closest("form")?.querySelector(".error"); if (er) { er.textContent = e.message; er.hidden = false; } else toast(e.message); if (!e.codigo && !e.red) console.error(e); return undefined; }
  finally { if (b) b.disabled = false; }
}
export async function copiar(texto) { try { await navigator.clipboard.writeText(texto); toast("Copiado"); } catch { ventana(`<p style="overflow-wrap:anywhere;user-select:all">${esc(texto)}</p>`, { titulo: "Copia este texto" }); } }

// ---------- Dibujos de datos ----------
export const avatar = (p, clase = "") => `<span class="avatar ${clase}" aria-hidden="true">${p.foto && p.id ? `<img src="/api/foto/${esc(p.id)}?v=${+p.foto}" alt="">` : esc(String(p.nombre || "?").trim().split(/\s+/).slice(0, 2).map(x => x[0]).join("").toUpperCase())}</span>`;
export const estrella = (n, opiniones) => n ? `<span class="estrella">${ico("estrella", 13)}${String(n).replace(".", ",")}${opiniones != null ? `<span class="gris" style="font-weight:400">(${opiniones})</span>` : ""}</span>` : `<span class="gris">Sin calificar</span>`;
export const placa = p => (p ? `<span class="placa">${esc(p)}</span>` : "");
// Tarjeta del taxista. Con "toca" abre su perfil y sus reseñas.
export const puerta = (c, { toca = true, nota = "" } = {}) => {
  const t = toca && c.id, dentro = `${avatar(c)}<span class="crece"><b class="nom">${esc(c.nombre)}</b>${c.estrellas === undefined ? "" : `<span class="corta">${c.estrellas ? estrella(c.estrellas, c.opiniones) : "Nuevo en la aplicación"}</span>`}<span class="corta gris">${nota || esc([c.modelo, c.color].filter(Boolean).join(", ")) || "Taxi amarillo"}</span></span><span class="lado"><span class="unidad">${esc(c.unidad || "s/n")}</span>${placa(c.placa)}</span>${t ? `<span class="ver">Ver perfil y reseñas${ico("sigue", 16)}</span>` : ""}`;
  return t ? `<button class="taxista" data-a="perfil" data-id="${esc(c.id)}" aria-label="Ver el perfil y las reseñas de ${esc(c.nombre)}, unidad ${esc(c.unidad || "sin número")}">${dentro}</button>` : `<div class="taxista">${dentro}</div>`;
};
// Título grande, como en las aplicaciones de iPhone.
export const portada = (titulo, texto = "", { clase = "", antes = "", extra = "" } = {}) => `<header class="portada ${clase}">${antes}<div class="crece"><h1>${titulo}</h1>${texto ? `<p>${texto}</p>` : ""}</div>${extra}</header>`;

// Recorta la foto en cuadrado y la achica antes de enviarla.
export async function elegirFoto() {
  const f = await new Promise(r => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => r(i.files[0]); i.oncancel = () => r(null); i.click(); });
  if (!f) return null;
  let b; try { b = await createImageBitmap(f); } catch { throw new Error("Esa foto no se pudo abrir. Prueba con otra."); }
  const L = Math.min(b.width, b.height), c = document.createElement("canvas"); c.width = c.height = 360;
  c.getContext("2d").drawImage(b, (b.width - L) / 2, (b.height - L) / 2, L, L, 0, 0, 360, 360);
  return new Promise(r => c.toBlob(r, "image/jpeg", 0.84));
}

// ---------- Sonido y vibración ----------
let audio;
addEventListener("pointerdown", () => { try { audio ||= new AudioContext(); audio.resume(); } catch {} });
export function sonar(notas = [880, 1175], vibra = 120) {
  try { navigator.vibrate?.(vibra); } catch {}
  if (audio?.state !== "running") return;
  notas.forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.17; o.frequency.value = f; o.type = "triangle"; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.18); });
}

export const distancia = (a, b) => { const r = g => g * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
export const segundosA = m => m * 1.35 / (22 / 3.6);
// Metros que faltan siguiendo la ruta por las calles, desde el punto de la ruta más cercano al taxi.
export function restante(linea, p) {
  if (!linea || linea.length < 2) return null; const kx = Math.cos(p.lat * Math.PI / 180) * 111320, ky = 111320, xy = q => [(q[1] - p.lng) * kx, (q[0] - p.lat) * ky];
  let mejor = Infinity, en = 0, total = 0; const l = linea.map(xy);
  for (let i = 1; i < l.length; i++) { const [ax, ay] = l[i - 1], dx = l[i][0] - ax, dy = l[i][1] - ay, L = Math.hypot(dx, dy), k = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (L * L))) : 0, d = Math.hypot(ax + dx * k, ay + dy * k); if (d < mejor) { mejor = d; en = total + L * k; } total += L; }
  return mejor > 250 ? null : total - en + mejor;
}
export const demora = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };

export function cambiarTema() { const n = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; guardado.set("tema", n); window.ponerTema(n); }
export function cartelDemo(cfg) { if (cfg.demo && !$(".demo")) { const c = document.createElement("div"); c.className = "demo"; c.textContent = "Demostración: taxistas y viajes simulados"; document.body.append(c); } }
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
