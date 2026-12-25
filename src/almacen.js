// Guardado de datos. MongoDB en producción; memoria para probar en la computadora.

const cumple = (doc, filtro) => Object.entries(filtro).every(([k, v]) => {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    if ("$in" in v) return v.$in.includes(doc[k]);
    if ("$gte" in v) return doc[k] >= v.$gte && (!("$lt" in v) || doc[k] < v.$lt);
  }
  return doc[k] === v;
});
const copia = d => (d == null ? null : structuredClone(d));

class Memoria {
  constructor() { this.cols = {}; }
  c(col) { return (this.cols[col] ||= new Map()); }
  async list(col) { return [...this.c(col)].map(([id, data]) => ({ id, data: copia(data) })); }
  async get(col, id) { return copia(this.c(col).get(id)); }
  async set(col, id, data) { this.c(col).set(id, copia(data)); }
  async update(col, id, data) { const d = this.c(col).get(id); if (!d) return false; this.c(col).set(id, { ...d, ...copia(data) }); return true; }
  async delete(col, id) { this.c(col).delete(id); }
  async findOne(col, campo, valor) { for (const [id, d] of this.c(col)) if (d[campo] === valor) return { id, data: copia(d) }; return null; }
  async buscar(col, filtro, { orden, limite = 100 } = {}) {
    let r = [...this.c(col)].filter(([, d]) => cumple(d, filtro)).map(([id, data]) => ({ id, data: copia(data) }));
    if (orden) r.sort((a, b) => (b.data[orden] || 0) - (a.data[orden] || 0));
    return r.slice(0, limite);
  }
  // Suma cantidades a campos numéricos ("calif.suma": 5), creando lo que falte.
  async sumar(col, id, cantidades) {
    const d = this.c(col).get(id); if (!d) return;
    for (const [ruta, n] of Object.entries(cantidades)) {
      const partes = ruta.split("."), fin = partes.pop();
      let o = d; for (const p of partes) o = (o[p] ||= {});
      o[fin] = (o[fin] || 0) + n;
    }
  }
  async indices() {}
}

class Mongo {
  constructor(db) { this.db = db; }
  c(col) { return this.db.collection(col); }
  limpio(doc) { const { _id, ...data } = doc; return { id: _id, data }; }
  async list(col) { return (await this.c(col).find({}).toArray()).map(d => this.limpio(d)); }
  async get(col, id) { const d = await this.c(col).findOne({ _id: id }); return d ? this.limpio(d).data : null; }
  async set(col, id, data) { await this.c(col).replaceOne({ _id: id }, data, { upsert: true }); }
  async update(col, id, data) { const r = await this.c(col).updateOne({ _id: id }, { $set: data }); return r.matchedCount > 0; }
  async delete(col, id) { await this.c(col).deleteOne({ _id: id }); }
  async findOne(col, campo, valor) { const d = await this.c(col).findOne({ [campo]: valor }); return d ? this.limpio(d) : null; }
  // "campos" trae solo lo necesario: los viajes guardan rutas largas.
  async buscar(col, filtro, { orden, limite = 100, campos } = {}) {
    let q = this.c(col).find(filtro); if (campos) q = q.project(Object.fromEntries(campos.map(c => [c, 1]))); if (orden) q = q.sort({ [orden]: -1 });
    return (await q.limit(limite).toArray()).map(d => this.limpio(d));
  }
  async sumar(col, id, cantidades) { await this.c(col).updateOne({ _id: id }, { $inc: cantidades }); }
  async indices() {
    await this.c("credenciales").createIndex({ usuario: 1 }, { unique: true });
    await this.c("pasajeros").createIndex({ telefono: 1 }, { unique: true });
    await this.c("viajes").createIndex({ pasajeroId: 1, creado: -1 });
    await this.c("viajes").createIndex({ conductorId: 1, creado: -1 });
    await this.c("viajes").createIndex({ estado: 1, creado: -1 });
    await this.c("viajes").createIndex({ compartir: 1 });
    await this.c("reservas").createIndex({ estado: 1, para: 1 });
    await this.c("reservas").createIndex({ pasajeroId: 1 });
  }
}

module.exports = { Memoria, Mongo };
