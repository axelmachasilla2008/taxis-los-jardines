// Pedidos falsos: el taxista los reporta y la central decide si bloquea el número.
// Se bloquea el número y no la cuenta: borrar la cuenta y crear otra con el mismo celular no sirve.
const { Fallo } = require("./despacho");
const { str } = require("./tarifas");
const clave = t => String(t || "").replace(/\D/g, "");
const MOTIVOS = { nadie: "No había nadie", no_contesta: "No contesta", broma: "Fue una broma" };
const AVISO = "Tu número está bloqueado y no puede pedir taxis. Si es un error, llama a la central.";

class Bloqueos {
  constructor({ store, despacho, reservas, avisos }) { Object.assign(this, { store, d: despacho, reservas, avisos, lista: new Map(), reportes: new Map() }); despacho.vetado = t => this.tiene(t); }
  async iniciar() {
    for (const { id, data } of await this.store.list("bloqueados")) this.lista.set(id, data);
    for (const { id, data } of await this.store.buscar("reportes", { estado: "nuevo" }, { orden: "t", limite: 500 })) this.reportes.set(id, data);
  }
  tiene(t) { return this.lista.has(clave(t)); }
  exigir(t) { if (this.tiene(t)) throw new Fallo(403, AVISO); }
  todos() { return [...this.lista.values()].sort((a, b) => b.t - a.t); }
  pendientes() { return [...this.reportes].map(([id, r]) => ({ id, ...r })).sort((a, b) => b.t - a.t); }

  async reportar(v, motivo) {
    if (!MOTIVOS[motivo]) throw new Fallo(400, "Elige qué pasó.");
    if (!["en_camino", "llego", "cancelado"].includes(v.estado)) throw new Fallo(409, "Ese viaje ya no se puede reportar.");
    if (Date.now() - (v.tiempos.fin || Date.now()) > 86400000) throw new Fallo(409, "Solo puedes reportar un pedido durante el día siguiente.");
    if (await this.store.get("reportes", v.id)) throw new Fallo(409, "Ya reportaste este pedido.");
    const r = { estado: "nuevo", t: Date.now(), motivo: MOTIVOS[motivo], pasajero: { nombre: v.pasajero.nombre, telefono: v.pasajero.telefono, viajes: v.pasajero.viajes || 0 }, conductor: { nombre: v.conductor?.nombre || "", unidad: v.conductor?.unidad || "" }, origen: v.origen?.nombre || "" };
    this.reportes.set(v.id, r); await this.store.set("reportes", v.id, r);
    if (this.d.viajes.has(v.id)) await this.d.cerrar(v, "cancelado", { por: "conductor", motivo: "no_aparecio" });
    this.avisos.admin("reporte", { unidad: r.conductor.unidad });
  }
  async cerrarReporte(id, estado) { if (!this.reportes.delete(id)) throw new Fallo(404, "Ese reporte ya se revisó."); await this.store.update("reportes", id, { estado }); }

  async bloquear(telefono, motivo) {
    const k = clave(telefono); if (k.length < 10) throw new Fallo(400, "Escribe el celular completo, por ejemplo 099 123 4567.");
    const c = await this.store.findOne("pasajeros", "telefono", telefono), suyos = this.pendientes().filter(r => clave(r.pasajero.telefono) === k);
    const b = { telefono, nombre: c?.data.nombre || suyos[0]?.pasajero.nombre || "", motivo: str(motivo, 80) || suyos[0]?.motivo || "", t: Date.now() };
    this.lista.set(k, b); await this.store.set("bloqueados", k, b);
    for (const r of suyos) await this.cerrarReporte(r.id, "bloqueado");
    // Lo que tenía pendiente se cancela. Un viaje con el pasajero ya a bordo sigue hasta terminar.
    for (const v of [...this.d.viajes.values()]) if (clave(v.pasajero.telefono) === k && v.estado !== "en_viaje") await this.d.cerrar(v, "cancelado", { por: "central", motivo: "bloqueado" });
    for (const r of this.reservas.todas()) if (clave(r.pasajero.telefono) === k) await this.reservas.cancelar({ rol: "admin" }, r.id);
  }
  async desbloquear(t) { const k = clave(t); if (!this.lista.delete(k)) throw new Fallo(404, "Ese número no está bloqueado."); await this.store.delete("bloqueados", k); }
}
module.exports = { Bloqueos, AVISO };
