// Reporte de la central: cuántos viajes hizo cada taxista. Los días se cuentan con la hora de Ecuador.
const { enEcuador } = require("./tarifas");
const DIA = 86400000;
const inicioDe = t => { const e = enEcuador(t); return Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate()) + 5 * 3600000; };
const PERIODOS = { hoy: h => [h, h + DIA], ayer: h => [h - DIA, h], semana: h => [h - 6 * DIA, h + DIA], mes: h => [h - 29 * DIA, h + DIA] };

async function reporte(store, taxistas, periodo, ahora = Date.now()) {
  const p = PERIODOS[periodo] ? periodo : "semana", [desde, hasta] = PERIODOS[p](inicioDe(ahora)), n = Math.round((hasta - desde) / DIA);
  const vs = await store.buscar("viajes", { estado: { $in: ["finalizado", "sin_taxi", "cancelado"] }, creado: { $gte: desde, $lt: hasta } },
    { orden: "creado", limite: 60000, campos: ["estado", "creado", "conductorId", "conductor.nombre", "conductor.unidad", "precioFinal", "calif.alConductor.estrellas"] });
  const filas = new Map(), horas = Array(24).fill(0), fila = (id, t) => filas.get(id) || filas.set(id, { id, nombre: t?.nombre || "Taxista", unidad: t?.unidad || "", viajes: 0, cobrado: 0, anotados: 0, suma: 0, notas: 0, dias: Array(n).fill(0) }).get(id);
  for (const t of taxistas) fila(t.id, t);                 // también salen los que no hicieron ninguno
  let viajes = 0, cobrado = 0, sinTaxi = 0;
  for (const { data: v } of vs) {
    horas[enEcuador(v.creado).getUTCHours()]++;
    if (v.estado === "sin_taxi") sinTaxi++;
    if (v.estado !== "finalizado" || !v.conductorId) continue;
    const f = fila(v.conductorId, v.conductor); f.viajes++; viajes++; f.dias[Math.floor((v.creado - desde) / DIA)]++;
    if (v.precioFinal != null) { f.cobrado += v.precioFinal; f.anotados++; cobrado += v.precioFinal; }
    const e = v.calif?.alConductor?.estrellas; if (e) { f.suma += e; f.notas++; }
  }
  const mayor = Math.max(...horas);
  return {
    periodo: p, desde, dias: n, viajes, cobrado: +cobrado.toFixed(2), sinTaxi, pedidos: vs.length, hora: mayor ? { desde: horas.indexOf(mayor), pedidos: mayor } : null,
    taxistas: [...filas.values()].map(({ suma, notas, ...f }) => ({ ...f, cobrado: +f.cobrado.toFixed(2), estrellas: notas ? +(suma / notas).toFixed(1) : 0 })).sort((a, b) => b.viajes - a.viajes || a.nombre.localeCompare(b.nombre, "es"))
  };
}
module.exports = { reporte };
