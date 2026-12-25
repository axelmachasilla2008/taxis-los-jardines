// Chat del viaje: mensajes al instante, "visto", "escribiendo" y respuestas rápidas.
import { $, esc, ico, avatar, ventana, horaTxt, sonar, demora, digitos, toast } from "./comun.js";

export function crearChat({ rol, api, rapidas, alCambiar }) {
  let v = null, d = null, borrador = "", ultimoAviso = 0, enviando = [];
  const abierto = () => !!d;
  const sinLeer = viaje => (viaje?.chat || []).filter(m => m.de !== rol && !m.leido).length;
  const otro = () => (rol === "pasajero" ? v.conductor : v.pasajero);

  function pintar(alFinal = true) {
    if (!d) return;
    const c = $(".chat-msgs", d), abajo = alFinal || c.scrollHeight - c.scrollTop - c.clientHeight < 80, ult = v.chat.findLast(m => m.de === rol);
    c.innerHTML = (v.chat.length + enviando.length ? "" : `<p class="gris" style="margin:auto;text-align:center">Escribe para coordinar la recogida.<br>El chat se cierra al terminar el viaje.</p>`)
      + v.chat.map(m => `<div class="msg ${m.de === rol ? "mio" : ""}">${esc(m.texto)}<small>${horaTxt(m.t)}${m === ult && m.leido ? ", visto" : ""}</small></div>`).join("")
      + enviando.map((m, i) => `<button class="msg mio ${m.falla ? "falla" : ""}" ${m.falla ? `data-otra="${i}"` : "disabled"}>${esc(m.texto)}<small>${m.falla ? "No se envió. Toca para reintentar" : "Enviando…"}</small></button>`).join("")
      + `<div class="msg gris" data-esc hidden>escribiendo…</div>`;
    if (abajo) c.scrollTop = c.scrollHeight;
  }
  const leer = () => { if (d && !document.hidden && sinLeer(v)) { v.chat.forEach(m => { if (m.de !== rol) m.leido = true; }); api("POST", `/api/viajes/${v.id}/leido`, {}).catch(() => {}); alCambiar?.(); } };
  async function mandar(m) {
    m.falla = false; if (!enviando.includes(m)) enviando.push(m); pintar();
    try { const r = await api("POST", `/api/viajes/${v.id}/mensajes`, { texto: m.texto }); enviando = enviando.filter(x => x !== m); if (!v.chat.some(x => x.id === r.id)) v.chat.push(r); }
    catch (e) { m.falla = true; if (e.codigo) toast(e.message); }
    pintar();
  }
  const callar = demora(() => { const e = d && $("[data-esc]", d); if (e) e.hidden = true; }, 3500);

  document.addEventListener("visibilitychange", leer);

  return {
    abierto, sinLeer,
    abrir(viaje) {
      if (d) return; v = viaje; const o = otro(); if (!o) return;
      d = ventana(`<header><button class="redondo plano" data-cierra aria-label="Cerrar chat">${ico("atras")}</button>${avatar(o)}<div class="crece"><b class="corta">${esc(o.nombre)}</b><span class="gris chico">${rol === "pasajero" ? `Unidad ${esc(o.unidad || "s/n")}` : "Tu pasajero"}</span></div>
        <a class="redondo plano" href="tel:+${digitos(o.telefono)}" aria-label="Llamar">${ico("tel")}</a></header>
        <div class="chat-msgs" role="log" aria-live="polite"></div>
        <div class="fichas">${rapidas.map(r => `<button class="ficha" data-r>${esc(r)}</button>`).join("")}</div>
        <form><input aria-label="Mensaje" placeholder="Escribe un mensaje" maxlength="500" enterkeyhint="send" autocomplete="off"><button class="redondo" aria-label="Enviar">${ico("enviar")}</button></form>`,
        { clase: "chat", alCerrar() { d = null; alCambiar?.(); } });
      const inp = $("form input", d); inp.value = borrador;
      inp.oninput = () => { borrador = inp.value; if (borrador && Date.now() - ultimoAviso > 2500) { ultimoAviso = Date.now(); api("POST", `/api/viajes/${v.id}/escribiendo`, {}).catch(() => {}); } };
      $("form", d).onsubmit = e => { e.preventDefault(); const t = inp.value.trim(); if (!t) return; inp.value = borrador = ""; mandar({ texto: t }); };
      d.addEventListener("click", e => { const r = e.target.closest("[data-r]"), o2 = e.target.closest("[data-otra]"); if (r) mandar({ texto: r.textContent }); if (o2) mandar(enviando[+o2.dataset.otra]); });
      pintar(); leer();
    },
    cerrar() { d?.close(); enviando = []; borrador = ""; },
    // El viaje llegó actualizado del servidor.
    poner(viaje) { if (v && viaje && v.id !== viaje.id) this.cerrar(); v = viaje; if (d) { pintar(false); leer(); } },
    // Avisos en vivo. Devuelve true si es un mensaje nuevo del otro.
    al(ev, viaje) {
      if (!viaje || ev.viaje !== viaje.id) return false; v = viaje;
      if (ev.tipo === "mensaje") {
        if (viaje.chat.some(m => m.id === ev.m.id)) return false;
        viaje.chat.push(ev.m); if (ev.m.de === rol) { const i = enviando.findIndex(m => !m.falla && m.texto === ev.m.texto); if (i >= 0) enviando.splice(i, 1); }
        pintar(false); if (ev.m.de !== rol) { sonar([660, 880], 80); leer(); return true; }
      } else if (ev.tipo === "leido") { if (ev.por !== rol) { viaje.chat.forEach(m => { if (m.de === rol) m.leido = true; }); pintar(false); } }
      else if (ev.tipo === "escribiendo" && d) { const e = $("[data-esc]", d); if (e) { e.hidden = false; const c = $(".chat-msgs", d); c.scrollTop = c.scrollHeight; callar(); } }
      return false;
    }
  };
}
