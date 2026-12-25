// Viajes reservados: se guardan y, unos minutos antes de la hora, se convierten en un pedido normal al taxi más cercano.
const { Fallo, newId } = require("./despacho");
const { str } = require("./tarifas");
const MIN = 60000;

class Reservas {
  constructor({ store, despacho, avisos, push, op = {} }) {
    Object.assign(this, { store, d: despacho, avisos, push });
    this.op = { minimoMs: 30 * MIN, maximoMs: 30 * 1440 * MIN, antesMs: 15 * MIN, toleranciaMs: 10 * MIN, ...op };
    this.lista = new Map(); this.ocupado = false;
  }
  async iniciar() { for (const r of await this.store.buscar("reservas", { estado: "pendiente" }, { limite: 2000 })) this.lista.set(r.id, { id: r.id, ...r.data }); }
  de(pasajeroId) { return [...this.lista.values()].filter(r => r.pasajeroId === pasajeroId).sort((a, b) => a.para - b.para).map(r => this.vista(r)); }
  todas() { return [...this.lista.values()].sort((a, b) => a.para - b.para).map(r => ({ ...this.vista(r), pasajero: r.pasajero })); }
  vista(r) { return { id: r.id, para: r.para, origen: r.origen, destino: r.destino, referencia: r.referencia, pago: r.pago }; }
  async crear(p, { origen, destino, referencia, pago, para }) {
    if (!origen) throw new Fallo(400, "Falta el punto de recogida.");
    const t = Math.round(Number(para)), falta = t - Date.now();
    if (!Number.isFinite(t) || falta < this.op.minimoMs) throw new Fallo(400, "Reserva con al menos 30 minutos de anticipación. Si es para ya, pide el taxi ahora.");
    if (falta > this.op.maximoMs) throw new Fallo(400, "Puedes reservar hasta con 30 días de anticipación.");
    if (this.de(p.id).length >= 5) throw new Fallo(409, "Ya tienes 5 reservas. Cancela una para hacer otra.");
    const r = { id: newId(), estado: "pendiente", creado: Date.now(), para: t, pasajeroId: p.id, pasajero: { nombre: p.nombre, telefono: p.telefono }, origen, destino: destino || null, referencia: str(referencia, 140), pago: pago === "transferencia" ? pago : "efectivo" };
    this.lista.set(r.id, r); const { id, ...data } = r;
    try { await this.store.set("reservas", id, data); } catch (e) { this.lista.delete(id); throw e; }
    this.avisos.admin("viajes"); return this.vista(r);
  }
  async cerrar(r, estado) { this.lista.delete(r.id); await this.store.update("reservas", r.id, { estado }); this.avisos.a("pasajero", r.pasajeroId, "reservas"); this.avisos.admin("viajes"); }
  async cancelar(quien, id) {
    const r = this.lista.get(id); if (!r || (quien.rol !== "admin" && r.pasajeroId !== quien.id)) throw new Fallo(404, "Esa reserva ya no está pendiente.");
    await this.cerrar(r, "cancelada");
    if (quien.rol === "admin") this.push.enviar(r.pasajeroId, { titulo: "Tu reserva fue cancelada", texto: "La cooperativa canceló tu reserva. Llama a la central si necesitas otra.", url: "/#viajes", tag: "reserva" }, 3600);
  }
  async borrarDe(pasajeroId) { for (const r of [...this.lista.values()]) if (r.pasajeroId === pasajeroId) this.lista.delete(r.id); for (const r of await this.store.buscar("reservas", { pasajeroId }, { limite: 5000 })) await this.store.delete("reservas", r.id); }
  async revisar() {
    if (this.ocupado) return; this.ocupado = true;
    try {
      const ahora = Date.now();
      for (const r of [...this.lista.values()]) {
        if (ahora < r.para - this.op.antesMs) continue;
        const limite = r.para + this.op.toleranciaMs;
        if (ahora > limite) { await this.cerrar(r, "vencida"); this.push.enviar(r.pasajeroId, { titulo: "No pudimos enviar tu taxi reservado", texto: "Pide uno ahora o llama a la central.", url: "/", tag: "reserva" }, 3600); continue; }
        if (this.d.viajeDePasajero(r.pasajeroId)) continue;          // sigue en otro viaje: se intenta de nuevo
        const p = await this.store.get("pasajeros", r.pasajeroId); if (!p) { await this.cerrar(r, "cancelada"); continue; }
        if (!this.lista.has(r.id)) continue;                         // la canceló mientras se leía la cuenta
        try { await this.d.pedir({ id: r.pasajeroId, ...p }, { origen: r.origen, destino: r.destino, referencia: r.referencia, pago: r.pago, reserva: r.para, buscaHasta: limite }); }
        catch (e) { if (e instanceof Fallo) continue; throw e; }
        await this.cerrar(r, "lanzada");
        this.push.enviar(r.pasajeroId, { titulo: "Ya buscamos tu taxi reservado", texto: "Te avisamos cuando un conductor acepte.", url: "/", tag: "viaje" }, 900);
      }
    } finally { this.ocupado = false; }
  }
}
module.exports = { Reservas };
