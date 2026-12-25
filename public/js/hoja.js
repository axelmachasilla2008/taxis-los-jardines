// Hoja de abajo: se arrastra con el dedo, se minimiza para ver el mapa y se abre para ver todo.
// El contenido marca dónde puede detenerse: data-corte="min" (minimizada) y data-corte="med" (a la mitad).
const NIVELES = ["min", "med", "max"], quieto = matchMedia("(prefers-reduced-motion: reduce)").matches, ancha = matchMedia("(min-width: 900px)");

export function crearHoja(el, { alCambiar } = {}) {
  el.innerHTML = `<button class="asa" aria-label="Minimizar o ampliar el panel"></button><div class="hoja-c"></div>`;
  const asa = el.firstChild, c = el.lastChild;
  let nivel = "med", y = 0, vel = 0, cuadro = 0, topes = { max: 0 }, fase = null, mano = null, aviso = 0;

  const poner = v => { y = v; el.style.transform = ancha.matches ? "" : `translate3d(0,${v.toFixed(1)}px,0)`; };
  // Cuánto se baja la hoja en cada nivel. "max" es 0: toda su altura.
  function medir() {
    const alto = el.offsetHeight, barra = parseFloat(getComputedStyle(el).paddingBottom) || 0, r = el.getBoundingClientRect().top, t = { max: 0 };
    for (const n of ["med", "min"]) { const m = c.querySelector(`[data-corte="${n}"]`); if (m) { const d = alto - (m.getBoundingClientRect().bottom - r + c.scrollTop + 14 + barra); if (d > 24) t[n] = d; } }
    topes = t;
  }
  const real = n => (topes[n] != null ? n : n === "min" ? (topes.med != null ? "med" : "max") : "max");
  const visible = (n = nivel) => (ancha.matches ? 0 : el.offsetHeight - (topes[real(n)] || 0));
  function listo() {
    const n = real(nivel); el.dataset.nivel = n; c.style.overflowY = ancha.matches || n === "max" ? "auto" : "hidden"; if (n !== "max") c.scrollTop = 0;
    asa.setAttribute("aria-expanded", n !== "min"); asa.hidden = Object.keys(topes).length < 2;
    document.documentElement.style.setProperty("--mapa-abajo", (el.hidden ? 0 : visible()) + "px");
  }
  // Resorte: arranca desde donde está y con la velocidad del dedo, y se puede agarrar en pleno movimiento.
  function mover(meta, v0 = 0) {
    cancelAnimationFrame(cuadro); if (quieto || ancha.matches || document.hidden) return poner(meta);
    vel = v0; const k = (2 * Math.PI / 0.34) ** 2, a = 4 * Math.PI * (Math.abs(v0) > 500 ? 0.84 : 1) / 0.34; let t = performance.now();
    const paso = n => {
      let dt = Math.min(0.25, (n - t) / 1000); t = n;
      while (dt > 0) { const h = Math.min(dt, 0.004); vel += (-k * (y - meta) - a * vel) * h; y += vel * h; dt -= h; }
      if (Math.abs(y - meta) < 0.4 && Math.abs(vel) < 12) { cuadro = 0; vel = 0; return poner(meta); } poner(y); cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
  }
  function ir(n, v0 = 0, deUsuario = false) { const antes = real(nivel); nivel = n; listo(); mover(topes[real(n)] || 0, v0); if (deUsuario && antes !== real(n)) { clearTimeout(aviso); aviso = setTimeout(() => alCambiar?.(real(n)), 120); } }

  function empieza(x, yy) { mano = { x, y: yy, base: 0, modo: null, h: [[performance.now(), yy]] }; }
  // Devuelve true si el gesto mueve la hoja (y no el contenido).
  function sigue(x, yy) {
    if (!mano || mano.modo === "no") return false;
    if (!mano.modo) {
      const dx = x - mano.x, dy = yy - mano.y; if (Math.hypot(dx, dy) < 7) return false;
      const alTope = real(nivel) === "max" && y < 1;
      if (Math.abs(dx) > Math.abs(dy) || Object.keys(topes).length < 2 || (alTope && (dy < 0 || c.scrollTop > 0))) { mano.modo = "no"; return false; }
      cancelAnimationFrame(cuadro); mano.modo = "si"; mano.base = y - yy; el.classList.add("en-mano");
    }
    const fin = Math.max(...Object.values(topes)); let v = mano.base + yy; const goma = d => d * 90 * 0.55 / (90 + 0.55 * d);
    if (v < 0) v = -goma(-v); else if (v > fin) v = fin + goma(v - fin);
    poner(v); mano.h.push([performance.now(), yy]); if (mano.h.length > 6) mano.h.shift(); return true;
  }
  function suelta() {
    const g = mano; mano = null; el.classList.remove("en-mano"); if (g?.modo !== "si") return false;
    const t = performance.now(), h = g.h.filter(p => t - p[0] < 110), a = h[0], b = h.at(-1), v = h.length > 1 && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0;
    const destino = y + v / 1000 * 0.99 / 0.01 * 1.4;                                                   // a dónde iría con el impulso
    const n = Object.entries(topes).sort((p, q) => Math.abs(p[1] - destino) - Math.abs(q[1] - destino))[0][0]; ir(n, v, true); return true;
  }
  el.addEventListener("touchstart", e => { if (!ancha.matches && e.touches.length === 1 && !e.target.closest("textarea")) empieza(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  el.addEventListener("touchmove", e => { if (sigue(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener("touchend", suelta); el.addEventListener("touchcancel", suelta);
  let arrastro = false;
  asa.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") { arrastro = false; asa.setPointerCapture(e.pointerId); empieza(e.clientX, e.clientY); } });
  asa.addEventListener("pointermove", e => { if (e.pointerType === "mouse" && sigue(e.clientX, e.clientY)) arrastro = true; });
  asa.addEventListener("pointerup", e => { if (e.pointerType === "mouse") suelta(); });
  asa.addEventListener("click", () => { if (arrastro) { arrastro = false; return; } const n = real(nivel); ir(n === "min" ? (topes.med != null ? "med" : "max") : "min", 0, true); });
  el.addEventListener("focusin", e => { if (e.target.matches("input,textarea,select") && real(nivel) !== "max") ir("max"); });
  const reajustar = () => { if (mano?.modo === "si") return; altoVisto = el.offsetHeight; medir(); listo(); cancelAnimationFrame(cuadro); poner(topes[real(nivel)] || 0); };
  // Si el contenido crece o se achica solo (llegan los taxistas, el teclado…), la parte visible no salta.
  let altoVisto = 0; const ojo = new ResizeObserver(() => {
    if (el.hidden || mano?.modo === "si" || el.offsetHeight === altoVisto) return; const antes = altoVisto - y, andaba = cuadro; altoVisto = el.offsetHeight; medir(); listo();
    if (ancha.matches) return poner(0); poner(Math.max(-40, altoVisto - antes)); mover(topes[real(nivel)] || 0, andaba ? vel : 0);
  }); ojo.observe(el);
  addEventListener("resize", reajustar); document.fonts?.ready.then(reajustar);

  return {
    el, c, visible, nivel: () => real(nivel), ir: n => ir(n, 0, false),
    // Cambia el contenido. Al pasar a otra pantalla usa el nivel que se pide; si es la misma, respeta el que eligió la persona.
    pintar(html, f, n = "med") {
      const otra = f !== fase, alto = el.offsetHeight, sc = c.scrollTop, foco = !otra && document.activeElement?.id && el.contains(document.activeElement) ? document.activeElement.id : null; fase = f;
      c.innerHTML = html; if (otra) nivel = n; if (el.hidden) { document.documentElement.style.setProperty("--mapa-abajo", "0px"); return; }
      const antes = alto - y; altoVisto = el.offsetHeight; medir(); listo(); c.scrollTop = otra ? 0 : sc; if (foco) document.getElementById(foco)?.focus({ preventScroll: true }); if (mano?.modo === "si") return;
      // Arranca desde la altura que ya tenía a la vista, para que no salte.
      if (alto && !ancha.matches) poner(Math.max(-40, el.offsetHeight - antes)); mover(topes[real(nivel)] || 0);
    }
  };
}
