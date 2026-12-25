// Repite las demás pruebas con el almacén de MongoDB, sobre una imitación en memoria
// que guarda en BSON y da los mismos errores que MongoDB (índices únicos, sumas sobre vacío).
const { BSON } = require("mongodb");
const { Mongo } = require("../src/almacen");

const guardar = d => BSON.serialize(d, { ignoreUndefined: false });
const leer = b => BSON.deserialize(b);
const igual = (a, b) => (b == null ? a == null : a === b);
const cumple = (d, filtro) => Object.entries(filtro).every(([k, v]) => {
  if (v && typeof v === "object") return Object.entries(v).every(([op, x]) => {
    if (op === "$in") return x.some(y => igual(d[k], y));
    if (op === "$gte") return typeof d[k] === typeof x && d[k] >= x;
    if (op === "$lt") return typeof d[k] === typeof x && d[k] < x;
    throw new Error("Operador sin imitar: " + op);
  });
  return igual(d[k], v);
});

class Coleccion {
  constructor() { this.docs = new Map(); this.unicos = []; }
  todos() { return [...this.docs.values()].map(leer); }
  revisar(doc) {
    for (const campo of this.unicos) if (this.todos().some(d => d._id !== doc._id && igual(d[campo], doc[campo]))) throw Object.assign(new Error("E11000 duplicate key: " + campo), { code: 11000 });
  }
  async createIndex(claves, { unique } = {}) {
    const [campo] = Object.keys(claves); if (!unique) return;
    const vals = this.todos().map(d => d[campo] ?? null); if (new Set(vals).size !== vals.length) throw Object.assign(new Error("E11000 duplicate key: " + campo), { code: 11000 });
    this.unicos.push(campo);
  }
  async findOne(f) { return this.todos().find(d => cumple(d, f)) || null; }
  find(f) {
    let r = this.todos().filter(d => cumple(d, f));
    const elegir = (d, cs) => { const o = { _id: d._id }; for (const c of cs) { const ps = c.split("."); let a = d, b = o; for (const [i, p] of ps.entries()) { if (a == null || !(p in a)) break; if (i === ps.length - 1) b[p] = a[p]; else { if (a[p] === null || typeof a[p] !== "object") break; b = (b[p] ||= {}); a = a[p]; } } } return o; };
    let campos = null;
    const q = { project: o => { campos = Object.keys(o); return q; }, sort: o => { const [[k, s]] = Object.entries(o); r.sort((a, b) => s * ((a[k] ?? -Infinity) - (b[k] ?? -Infinity))); return q; }, limit: n => { r = r.slice(0, n); return q; }, toArray: async () => (campos ? r.map(d => elegir(d, campos)) : r) };
    return q;
  }
  async replaceOne({ _id }, data, { upsert } = {}) {
    if (typeof _id !== "string" || (!this.docs.has(_id) && !upsert)) throw new Error("replaceOne sin _id válido");
    const doc = leer(guardar({ _id, ...data })); this.revisar(doc); this.docs.set(_id, guardar(doc));
  }
  async updateOne({ _id }, { $set = {}, $inc = {} }) {
    if (!this.docs.has(_id)) return { matchedCount: 0 };
    const d = leer(this.docs.get(_id)); Object.assign(d, leer(guardar($set)));
    for (const [ruta, n] of Object.entries($inc)) {
      const partes = ruta.split("."), fin = partes.pop(); let o = d;
      for (const p of partes) { if (!(p in o)) o[p] = {}; if (o[p] === null || typeof o[p] !== "object") throw new Error(`Cannot create field '${fin}' in element {${p}: ${o[p]}}`); o = o[p]; }
      if (fin in o && typeof o[fin] !== "number") throw new Error("Cannot apply $inc to a value of non-numeric type: " + ruta);
      o[fin] = (o[fin] || 0) + n;
    }
    this.revisar(d); this.docs.set(_id, guardar(d)); return { matchedCount: 1 };
  }
  async deleteOne({ _id }) { this.docs.delete(_id); }
}

global.crearAlmacen = () => { const cols = {}; return new Mongo({ collection: n => (cols[n] ||= new Coleccion()) }); };
require("./viajes.test.js");
require("./nuevas.test.js");
