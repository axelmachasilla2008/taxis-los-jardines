// Reconocimiento facial de los taxistas. El celular convierte el rostro en 128 números; aquí se guardan y se comparan.
// Es un dato personal delicado: solo se guarda si el taxista acepta, nunca sale en el directorio público y la central puede borrarlo.
const crypto = require("crypto");
const { Fallo } = require("./despacho");

const LARGO = 128, UMBRAL = 0.5;               // la biblioteca sugiere 0.6; 0.5 es más estricto
const lejos = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
const vector = v => Array.isArray(v) && v.length === LARGO && v.every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1) && lejos(v, v.map(() => 0)) > 0.5;
const sesion = req => crypto.createHash("sha256").update(req.get("authorization") || "").digest("hex").slice(0, 24);

class Rostros {
  constructor({ store, despacho, avisos, push, op = {} }) {
    Object.assign(this, { store, d: despacho, avisos, push, pedir: false, fichas: new Map() });
    this.vigenciaMs = op.vigenciaMs || 12 * 3600000;
  }
  async iniciar() {
    this.pedir = !!(await this.store.get("config", "rostro"))?.pedir;
    for (const { id, data: { foto, ...f } } of await this.store.list("rostros")) this.fichas.set(id, f);
  }
  async anotar(id, x) {
    const { foto, ...f } = x; this.fichas.set(id, { ...this.fichas.get(id), ...f });
    if (!(await this.store.update("rostros", id, x))) await this.store.set("rostros", id, x);
    this.avisos.admin("directorio");
  }
  // Con "s" también se exige que lo haya confirmado este mismo celular.
  vigente(id, s) {
    const f = this.fichas.get(id), h = Date.now(); if (!f) return false;
    return (f.permiso || 0) > h || !!(f.visto && h - f.visto.t < this.vigenciaMs && (s === undefined || f.visto.s === s));
  }
  exigir(id, s) { if (this.pedir && !this.vigente(id, s)) throw new Fallo(409, s === undefined ? "Primero debe confirmar su rostro. También puedes autorizarlo por hoy." : "Confirma tu rostro para empezar a trabajar."); }
  paraTaxista(id, s) { return { pedir: this.pedir, tiene: !!this.fichas.get(id)?.datos, ok: this.vigente(id, s) }; }
  confirmadoHoy(id) { const f = this.fichas.get(id); return !!(f?.datos && f.visto && Date.now() - f.visto.t < this.vigenciaMs); }
  paraCentral(id) {
    const f = this.fichas.get(id) || {}, h = Date.now();
    return { tiene: !!f.datos, creado: f.creado || 0, visto: f.visto?.t || 0, ok: this.vigente(id), permiso: (f.permiso || 0) > h ? f.permiso : 0, fallos: f.fallos || 0, fallo: f.fallo || 0 };
  }

  async registrar(id, s, { datos, foto, acepto } = {}) {
    if (acepto !== true) throw new Fallo(400, "Para registrar tu rostro necesitas aceptar que se guarde.");
    if (this.fichas.get(id)?.datos) throw new Fallo(409, "Ya tienes un rostro registrado. Para cambiarlo, pide a la central que lo borre.");
    if (!Array.isArray(datos) || datos.length !== 3 || !datos.every(vector) || datos.some(v => lejos(v, datos[0]) > UMBRAL)) throw new Fallo(400, "No se pudo leer bien tu rostro. Inténtalo otra vez con más luz.");
    const f = Buffer.from(typeof foto === "string" ? foto : "", "base64");
    if (f.length < 100 || f[0] !== 0xff || f[1] !== 0xd8 || f[2] !== 0xff) throw new Fallo(400, "La foto no se pudo leer. Inténtalo otra vez.");
    const t = Date.now(); await this.anotar(id, { datos, foto: f.toString("base64"), creado: t, acepto: t, visto: { t, s }, fallos: 0, fallo: 0 });
  }
  async confirmar(id, s, { datos } = {}) {
    const f = this.fichas.get(id); if (!f?.datos) throw new Fallo(409, "Primero registra tu rostro.");
    if (!Array.isArray(datos) || datos.length !== 2 || !datos.every(vector)) throw new Fallo(400, "No se pudo leer bien tu rostro. Inténtalo otra vez con más luz.");
    if (datos.some(v => Math.min(...f.datos.map(g => lejos(v, g))) > UMBRAL)) {
      await this.anotar(id, { fallos: (f.fallos || 0) + 1, fallo: Date.now() });
      throw new Fallo(422, "No coincide con el rostro registrado. Busca buena luz, quítate gorra y gafas, e inténtalo otra vez.");
    }
    await this.anotar(id, { visto: { t: Date.now(), s }, fallos: 0 });
  }
  async permitir(id) { await this.anotar(id, { permiso: Date.now() + this.vigenciaMs }); this.avisar(id); }
  async borrar(id) { this.fichas.delete(id); await this.store.delete("rostros", id); this.avisos.admin("directorio"); this.avisar(id); }
  async foto(id) { return (await this.store.get("rostros", id))?.foto || null; }
  async activar(pedir) { this.pedir = pedir; await this.store.set("config", "rostro", { pedir }); this.avisos.enviar(c => c.rol === "conductor", "rostro", {}); this.avisos.admin("directorio"); }
  avisar(id) { this.avisos.a("conductor", id, "rostro", {}); }

  // A quien se le venció la confirmación se le pide otra vez, pero nunca en medio de un viaje o un pedido.
  revisar() {
    if (!this.pedir) return;
    for (const { id } of this.d.taxistas.values()) if (this.d.libre(id) && !this.vigente(id)) {
      this.d.ponerEstado(id, "no").catch(() => {}); this.avisar(id);
      this.push.enviar(id, { titulo: "Confirma tu rostro", texto: "Ábrelo para seguir recibiendo pedidos.", url: "/conductor", tag: "rostro" }, 3600);
    }
  }
}
module.exports = { Rostros, sesion };
