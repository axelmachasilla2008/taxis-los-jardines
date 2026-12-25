// El corazón de la aplicación: busca el taxi más cercano, lleva cada viaje de principio a fin y maneja el chat.
//
// buscando -> en_camino -> llego -> en_viaje -> finalizado
//     \-> sin_taxi          \-> cancelado
//
// Los viajes activos viven en memoria (un solo servidor) y cada cambio se guarda en la base de datos,
// así que si el servidor se reinicia, los viajes en curso continúan.

const crypto = require("crypto");
const geo = require("./geo");
const { estimar, str } = require("./tarifas");

const ESTADOS = ["disponible", "carrera", "no"];
const ACTIVOS = ["buscando", "en_camino", "llego", "en_viaje"];
const HORA = 3600 * 1000;
const newId = () => crypto.randomBytes(10).toString("hex");
const primerNombre = n => String(n || "").trim().split(/\s+/)[0] || "";

class Fallo extends Error { constructor(codigo, msg) { super(msg); this.codigo = codigo; } }

const promedio = c => (c?.n ? +(c.suma / c.n).toFixed(1) : null);

class Despacho {
  constructor({ store, avisos, tarifas, push, op = {} }) {
    Object.assign(this, { store, avisos, tarifas, push: push || { tiene: () => false, enviar: async () => {} } });
    this.op = {
      ofertaMs: 20000,          // tiempo que tiene un taxista para aceptar
      preferidoMs: 45000,       // más tiempo si el pasajero lo eligió a él
      buscaMs: 3 * 60000,       // cuánto se busca antes de avisar que no hay taxis
      ofertaPushMs: 45000,      // más tiempo si hay que despertarle el celular
      posPushMs: 45 * 60000,    // con avisos al celular sirve una ubicación menos reciente
      posFrescaMs: 2 * 60000,   // una ubicación más vieja no sirve para enviar pedidos
      radioM: 10000,            // distancia máxima a la que se ofrece un pedido
      autoNoMs: 8 * HORA,       // sin actividad, el taxista pasa solo a "No disponible"
      ...op
    };
    this.taxistas = new Map(); this.estados = new Map(); this.posiciones = new Map();
    this.viajes = new Map(); this.cerrados = new Map(); this.colas = new Map(); this.calificando = new Set(); this.trazando = new Set();
  }

  // ---------- Carga y sincronización ----------
  async iniciar() {
    await this.sincronizar();
    // Tras un reinicio, los taxistas necesitan unos segundos para reconectarse.
    for (const v of this.viajes.values()) if (v.estado === "buscando") { v.oferta = null; v.buscaHasta = Math.max(v.buscaHasta, Date.now() + 60000); }
  }
  async sincronizar() {
    const [ts, es, vs] = await Promise.all([this.store.list("taxistas"), this.store.list("estados"), this.store.buscar("viajes", { estado: { $in: ACTIVOS } }, { limite: 500 })]);
    this.taxistas = new Map(ts.map(t => [t.id, { id: t.id, ...t.data }]));
    // Lo que está en memoria manda si es más nuevo que lo leído de la base.
    for (const e of es) if ((e.data.actualizado || 0) >= (this.estados.get(e.id)?.actualizado || 0)) this.estados.set(e.id, e.data);
    for (const e of es) if (e.data.pos && !this.posiciones.has(e.id)) this.posiciones.set(e.id, e.data.pos);
    for (const { id, data } of vs) {
      const m = this.viajes.get(id), act = data.act || 0;
      if (act > (this.cerrados.get(id) || 0) && (!m || act > (m.act || 0))) this.viajes.set(id, { id, ...data });
    }
    const viejo = Date.now() - 10 * 60000; for (const [id, t] of this.cerrados) if (t < viejo) this.cerrados.delete(id);
  }
  async recargarTaxista(id) {
    const d = await this.store.get("taxistas", id);
    if (d) this.taxistas.set(id, { id, ...d }); else { this.taxistas.delete(id); this.estados.delete(id); this.posiciones.delete(id); }
    this.avisos.todos("directorio");
  }
  // Guarda en orden: un cambio nunca pisa a otro más nuevo.
  guardar(v) {
    v.act = Date.now();
    const { id, ...data } = structuredClone(v);
    const p = (this.colas.get(id) || Promise.resolve()).catch(() => {}).then(() => this.store.set("viajes", id, data));
    this.colas.set(id, p);
    p.catch(e => console.error("No se guardó el viaje", id, e.message)).finally(() => { if (this.colas.get(id) === p) this.colas.delete(id); });
    return p;
  }

  // ---------- Taxistas ----------
  estadoDe(id) {
    const e = this.estados.get(id); if (!e) return "no";
    const k = ESTADOS.includes(e.estado) ? e.estado : (e.enLinea ? "disponible" : "no");
    return k !== "no" && Date.now() - (e.actualizado || 0) > this.op.autoNoMs ? "no" : k;
  }
  async ponerEstado(id, estado) {
    // "enLinea" se mantiene por compatibilidad con los registros antiguos.
    const e = { estado, enLinea: estado === "disponible", actualizado: Date.now(), pos: this.posiciones.get(id) || null };
    this.estados.set(id, e);
    this.avisos.todos("directorio");
    this.avisos.a("conductor", id, "estado", { estado });
    await this.store.set("estados", id, e);
  }
  posicionFresca(id) { const p = this.posiciones.get(id); return p && Date.now() - p.t < this.op.posFrescaMs ? p : null; }
  // Con la pantalla apagada el celular deja de enviar su ubicación, pero un aviso todavía lo despierta.
  alcanzable(id) { const f = this.posicionFresca(id); if (f) return f; const p = this.posiciones.get(id); return p && this.push.tiene(id) && Date.now() - p.t < this.op.posPushMs ? p : null; }
  viajeDeConductor(id) { for (const v of this.viajes.values()) if (v.conductorId === id) return v; return null; }
  viajeDePasajero(id) { for (const v of this.viajes.values()) if (v.pasajeroId === id) return v; return null; }
  ofertaDe(id) { for (const v of this.viajes.values()) if (v.oferta?.conductorId === id) return v; return null; }
  libre(id) { return this.estadoDe(id) === "disponible" && !this.viajeDeConductor(id) && !this.ofertaDe(id); }

  perfil(t) {
    return {
      id: t.id, nombre: t.nombre, telefono: t.telefono, unidad: t.unidad || "", placa: t.placa || "", modelo: t.modelo || "", color: t.color || "",
      desde: t.desde || null, bio: t.bio || "", horario: t.horario || "", servicios: t.servicios || [], foto: t.foto || 0,
      estrellas: promedio(t.calif), opiniones: t.calif?.n || 0, viajes: t.viajes || 0, etiquetas: t.etiquetas || {},
      estado: this.estadoDe(t.id), actualizado: this.estados.get(t.id)?.actualizado || 0, enApp: !!this.alcanzable(t.id)
    };
  }

  posicion(id, p, rumbo) {
    this.posiciones.set(id, { ...p, rumbo: Number.isFinite(rumbo) ? Math.round(rumbo) : null, t: Date.now() });
    const e = this.estados.get(id);
    if (e && this.estadoDe(id) !== "no" && Date.now() - e.actualizado > 10 * 60000) { e.actualizado = Date.now(); e.pos = this.posiciones.get(id); this.store.set("estados", id, e).catch(() => {}); }
    const pos = this.posiciones.get(id), v = this.viajeDeConductor(id);
    if (v) {
      this.avisos.a("pasajero", v.pasajeroId, "posicion", { pos });
      this.avisos.a("seguidor", v.id, "posicion", { pos });
      if (v.estado === "en_camino" && !v.recogida) this.trazarRecogida(v);
    }
    this.avisos.admin("posicion", { id, pos });
  }

  // Taxis libres alrededor, sin nombres y con la posición redondeada (unos 100 m): se ven en el mapa sin exponer a nadie.
  // Los minutos por taxista van aparte, sin relación con los puntos del mapa, y solo para pasajeros con cuenta.
  cerca(p, conNombres) {
    const r = [], llegan = [];
    for (const t of this.taxistas.values()) {
      const q = this.libre(t.id) && this.posicionFresca(t.id); if (!q) continue;
      const v = { lat: +q.lat.toFixed(3), lng: +q.lng.toFixed(3) }, m = geo.distancia(p, v); if (m > this.op.radioM) continue;
      r.push({ ...v, rumbo: q.rumbo }); llegan.push({ id: t.id, min: Math.max(1, Math.ceil(geo.segundosA(m) / 60)) });
    }
    llegan.sort((a, b) => a.min - b.min);
    return { taxis: r.sort((a, b) => a.lat - b.lat || a.lng - b.lng).slice(0, 40), min: llegan[0]?.min ?? null, llegan: conNombres ? llegan.slice(0, 20) : [] };
  }

  // ---------- Pedir ----------
  async pedir(pasajero, { origen, destino, referencia, nota, pago, preferido, reserva, buscaHasta }) {
    if (this.viajeDePasajero(pasajero.id)) throw new Fallo(409, "Ya tienes un viaje en curso.");
    if (!origen) throw new Fallo(400, "Falta el punto de recogida.");
    if (preferido && !this.taxistas.has(preferido)) throw new Fallo(404, "Ese taxista ya no está en la cooperativa.");
    if (preferido && !(this.libre(preferido) && this.alcanzable(preferido))) throw new Fallo(409, "Ese taxista ya no está libre. Pide el más cercano o elige otro.");
    const r = destino ? await geo.ruta(origen, destino) : null;
    if (this.vetado?.(pasajero.telefono)) throw new Fallo(403, "Tu número está bloqueado y no puede pedir taxis. Si es un error, llama a la central.");
    if (this.viajeDePasajero(pasajero.id)) throw new Fallo(409, "Ya tienes un viaje en curso.");   // doble toque mientras se calculaba la ruta
    const ahora = Date.now(), t = this.tarifas();
    const v = {
      id: newId(), estado: "buscando", creado: ahora, tiempos: { creado: ahora },
      pasajeroId: pasajero.id, pasajero: { nombre: pasajero.nombre, telefono: pasajero.telefono, foto: pasajero.foto || 0, estrellas: promedio(pasajero.calif), viajes: pasajero.viajes || 0 },
      origen: { ...origen, referencia: str(referencia, 140) }, destino: destino || null,
      ruta: r?.linea || null, metros: r?.metros || null, segundos: r?.segundos || null,
      precio: t.mostrar ? estimar(r?.metros || 0, t) : null, precioFinal: null,
      pago: pago === "transferencia" ? "transferencia" : "efectivo", nota: str(nota, 140),
      conductorId: null, conductor: null, oferta: null, preferido: preferido || null,
      rechazos: [], vencidas: {}, reserva: reserva || null, buscaHasta: Math.max(buscaHasta || 0, ahora + (preferido ? this.op.preferidoMs + 5000 : this.op.buscaMs)),
      chat: [], calif: {}, compartir: crypto.randomBytes(12).toString("hex")
    };
    this.viajes.set(v.id, v);
    this.ofrecer(v);
    await this.guardar(v);
    this.avisos.admin("viajes");
    return v;
  }

  candidatos(v) {
    const r = [];
    for (const t of this.taxistas.values()) {
      if (v.preferido && t.id !== v.preferido) continue;
      if (v.rechazos.includes(t.id) || (v.vencidas[t.id] || 0) >= (v.preferido ? 1 : 2) || !this.libre(t.id)) continue;
      const p = this.alcanzable(t.id); if (!p) continue;
      const m = geo.distancia(p, v.origen);
      if (v.preferido || m <= this.op.radioM) r.push({ id: t.id, m, veces: v.vencidas[t.id] || 0, dormido: this.posicionFresca(t.id) ? 0 : 1 });
    }
    return r.sort((a, b) => a.veces - b.veces || a.dormido - b.dormido || a.m - b.m);
  }
  ofrecer(v) {
    const c = this.candidatos(v)[0]; if (!c) return false;
    const ms = v.preferido ? this.op.preferidoMs : c.dormido ? this.op.ofertaPushMs : this.op.ofertaMs;
    v.oferta = { conductorId: c.id, metros: Math.round(c.m), total: ms, vence: Date.now() + ms };
    this.avisos.a("conductor", c.id, "oferta", { oferta: this.vistaOferta(v) });
    this.push.enviar(c.id, { titulo: v.preferido ? "Un pasajero te eligió a ti" : "Pedido nuevo cerca de ti", texto: `${primerNombre(v.pasajero.nombre)} está en ${v.origen.nombre}${v.origen.referencia ? ` (${v.origen.referencia})` : ""}. ${v.destino ? `Va a ${v.destino.nombre}. ` : ""}Paga ${v.pago === "transferencia" ? "por transferencia" : "en efectivo"}.`, url: "/conductor", tag: "oferta", urgente: true }, Math.ceil(ms / 1000));
    this.avisarPasajero(v);
    return true;
  }
  quitarOferta(v, motivo) {
    const id = v.oferta?.conductorId; v.oferta = null;
    if (id) this.avisos.a("conductor", id, "oferta_fin", { id: v.id, motivo });
    return id;
  }
  responder(conductorId, viajeId, acepta) {
    const v = this.viajes.get(viajeId);
    if (!v || v.estado !== "buscando" || v.oferta?.conductorId !== conductorId) throw new Fallo(409, "El pedido ya no está disponible.");
    if (!acepta) {
      v.rechazos.push(conductorId); v.oferta = null;
      if (v.preferido) this.cerrar(v, "sin_taxi", { por: "conductor", motivo: "preferido" });
      else { this.ofrecer(v) || this.avisarPasajero(v); this.guardar(v); }
      return null;
    }
    const t = this.taxistas.get(conductorId);
    v.oferta = null; v.estado = "en_camino"; v.conductorId = conductorId; v.tiempos.aceptado = Date.now();
    v.conductor = { nombre: t.nombre, unidad: t.unidad || "", telefono: t.telefono, placa: t.placa || "", modelo: t.modelo || "", color: t.color || "", foto: t.foto || 0 };
    this.ponerEstado(conductorId, "carrera").catch(() => {});
    this.alPasajero(v, "Tu taxi va en camino", `Unidad ${v.conductor.unidad || "sin número"}, ${primerNombre(t.nombre)}${t.placa ? `, placa ${t.placa}` : ""}.`);
    this.publicar(v);
    this.trazarRecogida(v);
    return v;
  }
  // La ruta hasta el pasajero. Si el celular estaba dormido, se traza cuando llega su primera ubicación.
  trazarRecogida(v) {
    const p = this.posicionFresca(v.conductorId), quien = v.conductorId; if (!p || this.trazando.has(v.id)) return;
    this.trazando.add(v.id);
    geo.ruta(p, v.origen).then(r => { if (v.estado === "en_camino" && v.conductorId === quien) { v.recogida = { linea: r.linea, segundos: r.segundos }; this.publicar(v); } }).catch(() => {}).finally(() => this.trazando.delete(v.id));
  }

  // ---------- Avance del viaje ----------
  async avanzar(conductorId, viajeId, a, precio) {
    const v = this.viajes.get(viajeId);
    if (!v || v.conductorId !== conductorId) throw new Fallo(404, "Ese viaje ya no está activo.");
    const paso = { llego: "en_camino", en_viaje: "llego", finalizado: "en_viaje" }[a];
    if (!paso) throw new Fallo(400, "Paso no válido.");
    if (v.estado !== paso) throw new Fallo(409, "El viaje ya cambió. Actualiza la pantalla.");
    if (a === "finalizado") {
      // Anotar el valor es opcional.
      const n = precio == null || precio === "" ? null : Number(precio);
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > 500)) throw new Fallo(400, "Escribe el valor cobrado, entre 0 y 500 dólares, o déjalo vacío.");
      v.precioFinal = n === null ? null : +n.toFixed(2);
      await this.cerrar(v, "finalizado");
      return v;
    }
    v.estado = a; v.tiempos[a] = Date.now(); v.recogida = null;
    if (a === "llego") this.alPasajero(v, "Tu taxi ya está afuera", "Revisa que la unidad y la placa coincidan antes de subir.");
    this.publicar(v);
    return v;
  }

  async cancelar(quien, viajeId, motivo) {
    const v = this.viajes.get(viajeId);
    if (!v) throw new Fallo(404, "Ese viaje ya terminó.");
    motivo = str(motivo, 80);
    if (quien.rol === "pasajero") {
      if (v.pasajeroId !== quien.id) throw new Fallo(404, "Ese viaje ya terminó.");
      if (v.estado === "en_viaje") throw new Fallo(409, "El viaje ya empezó. Habla con el conductor.");
      return this.cerrar(v, "cancelado", { por: "pasajero", motivo });
    }
    if (quien.rol === "admin") return this.cerrar(v, "cancelado", { por: "central", motivo });
    if (v.conductorId !== quien.id) throw new Fallo(404, "Ese viaje ya terminó.");
    if (v.estado === "en_viaje") throw new Fallo(409, "El viaje ya empezó: termínalo en lugar de cancelarlo.");
    if (motivo === "no_aparecio" || v.preferido) return this.cerrar(v, v.preferido && motivo !== "no_aparecio" ? "sin_taxi" : "cancelado", { por: "conductor", motivo: motivo === "no_aparecio" ? motivo : "preferido" });
    // El taxista no puede ir: se busca otro sin que el pasajero tenga que pedir de nuevo.
    v.rechazos.push(quien.id);
    Object.assign(v, { estado: "buscando", conductorId: null, conductor: null, recogida: null, chat: [], reintento: true, buscaHasta: Date.now() + this.op.buscaMs, tiempos: { creado: v.tiempos.creado } });
    this.avisos.a("conductor", quien.id, "viaje_fin", { id: v.id, estado: "cancelado", por: "conductor" });
    this.alPasajero(v, "Buscamos otro taxi para ti", "El conductor no pudo ir. Ya avisamos al siguiente más cercano.");
    this.ponerEstado(quien.id, "disponible").catch(() => {});
    this.ofrecer(v) || this.avisarPasajero(v);
    this.avisos.admin("viajes");
    return this.guardar(v);
  }

  async cerrar(v, estado, fin = {}) {
    const conductorId = v.conductorId;
    const avisado = this.quitarOferta(v, "cancelado");
    // Reemplaza el aviso del pedido en el celular bloqueado, para que nadie salga a recoger un pedido cancelado.
    if (avisado && estado === "cancelado") this.push.enviar(avisado, { titulo: "Pedido cancelado", texto: `${primerNombre(v.pasajero.nombre)} ya no necesita el taxi.`, url: "/conductor", tag: "oferta" }, 600);
    v.estado = estado; v.fin = fin; v.tiempos.fin = Date.now();
    this.viajes.delete(v.id); this.cerrados.set(v.id, Date.now() + 1000);
    this.avisarPasajero(v);
    this.avisos.a("seguidor", v.id, "seguimiento", { viaje: this.vistaSeguidor(v) });
    if (estado === "sin_taxi") this.alPasajero(v, "No encontramos un taxi libre", "Intenta otra vez o llama a la central.");
    else if (estado === "cancelado" && fin.por !== "pasajero") this.alPasajero(v, "Tu viaje fue cancelado", "Puedes pedir otro taxi cuando quieras.");
    if (conductorId) {
      if (estado === "cancelado" && fin.por !== "conductor") this.push.enviar(conductorId, { titulo: "Viaje cancelado", texto: `Ya no recojas a ${primerNombre(v.pasajero.nombre)}.`, url: "/conductor", tag: "viaje" }, 600);
      this.avisos.a("conductor", conductorId, "viaje_fin", { id: v.id, estado, por: fin.por, motivo: fin.motivo, precio: v.precioFinal, pasajero: primerNombre(v.pasajero.nombre) });
      this.ponerEstado(conductorId, "disponible").catch(() => {});
    }
    this.avisos.admin("viajes");
    await this.guardar(v);
    if (estado === "finalizado") {
      await Promise.all([this.store.sumar("taxistas", conductorId, { viajes: 1 }), this.store.sumar("pasajeros", v.pasajeroId, { viajes: 1 })]);
      await this.recargarTaxista(conductorId);
    }
    return v;
  }

  // Revisa cada segundo: pedidos sin respuesta, búsquedas largas y viajes olvidados.
  revisar() {
    const ahora = Date.now();
    for (const v of [...this.viajes.values()]) {
      if (v.estado === "buscando") {
        if (v.oferta && (v.oferta.vence <= ahora || this.estadoDe(v.oferta.conductorId) !== "disponible")) {
          const id = this.quitarOferta(v, "vencida");
          v.vencidas[id] = (v.vencidas[id] || 0) + 1;
          if (v.preferido) { this.cerrar(v, "sin_taxi", { por: "sistema", motivo: "preferido" }).catch(() => {}); continue; }
          this.ofrecer(v) || this.avisarPasajero(v);
          this.guardar(v).catch(() => {});
        } else if (!v.oferta) {
          if (ahora >= v.buscaHasta) this.cerrar(v, "sin_taxi", { por: "sistema", motivo: v.preferido ? "preferido" : "nadie" }).catch(() => {});
          else if (this.ofrecer(v)) this.guardar(v).catch(() => {});
        }
      } else if (ahora - (v.act || v.creado) > 12 * HORA) {
        this.cerrar(v, "cancelado", { por: "sistema", motivo: "olvidado" }).catch(() => {});
      }
    }
  }

  // ---------- Chat ----------
  mensaje(rol, v, texto) {
    texto = str(texto, 500);
    if (!texto) throw new Fallo(400, "Escribe un mensaje.");
    if (!v.conductorId || !this.viajes.has(v.id)) throw new Fallo(409, "El chat se cierra cuando termina el viaje.");
    const m = { id: newId().slice(0, 12), de: rol, texto, t: Date.now(), leido: false };
    v.chat.push(m); if (v.chat.length > 200) v.chat.shift();
    this.alChat(v, "mensaje", { viaje: v.id, m });
    rol === "conductor" ? this.alPasajero(v, primerNombre(v.conductor.nombre), texto, "chat") : this.push.enviar(v.conductorId, { titulo: primerNombre(v.pasajero.nombre), texto, url: "/conductor", tag: "chat" }, 600);
    this.guardar(v).catch(() => {});
    return m;
  }
  leer(rol, v) {
    let n = 0; for (const m of v.chat) if (m.de !== rol && !m.leido) { m.leido = true; n++; }
    if (!n) return;
    this.alChat(v, "leido", { viaje: v.id, por: rol });
    if (this.viajes.has(v.id)) this.guardar(v).catch(() => {});
  }
  escribiendo(rol, v) { rol === "pasajero" ? this.avisos.a("conductor", v.conductorId, "escribiendo", { viaje: v.id }) : this.avisos.a("pasajero", v.pasajeroId, "escribiendo", { viaje: v.id }); }
  alChat(v, tipo, d) { this.avisos.a("pasajero", v.pasajeroId, tipo, d); this.avisos.a("conductor", v.conductorId, tipo, d); }

  // ---------- Calificar y pedir ayuda ----------
  async calificar(rol, id, v, { estrellas, etiquetas, comentario }) {
    const n = Math.round(Number(estrellas)), campo = rol === "pasajero" ? "alConductor" : "alPasajero", llave = v.id + campo;
    if (v.estado !== "finalizado") throw new Fallo(409, "Podrás calificar cuando termine el viaje.");
    if (!(n >= 1 && n <= 5)) throw new Fallo(400, "Elige de 1 a 5 estrellas.");
    if (v.calif?.[campo] || this.calificando.has(llave)) throw new Fallo(409, "Ya calificaste este viaje.");
    this.calificando.add(llave);
    try {
      const tags = (Array.isArray(etiquetas) ? etiquetas : []).filter(e => ETIQUETAS.includes(e)).slice(0, 6);
      await this.store.update("viajes", v.id, { calif: { ...v.calif, [campo]: { estrellas: n, etiquetas: tags, comentario: str(comentario, 300), t: Date.now() } } });
      if (rol === "pasajero") {
        await this.store.sumar("taxistas", v.conductorId, { "calif.suma": n, "calif.n": 1, ...Object.fromEntries(tags.map(e => ["etiquetas." + e, 1])) });
        await this.recargarTaxista(v.conductorId);
      } else await this.store.sumar("pasajeros", v.pasajeroId, { "calif.suma": n, "calif.n": 1 });
    } finally { this.calificando.delete(llave); }
  }
  alerta(rol, v) {
    v.alerta = { por: rol, t: Date.now() };
    this.avisos.admin("alerta", { viaje: this.vistaAdmin(v) });
    this.guardar(v).catch(() => {});
  }

  // ---------- Qué ve cada quien ----------
  publicar(v) {
    this.avisarPasajero(v);
    if (v.conductorId) this.avisos.a("conductor", v.conductorId, "viaje", { viaje: this.vistaConductor(v) });
    this.avisos.a("seguidor", v.id, "seguimiento", { viaje: this.vistaSeguidor(v) });
    this.avisos.admin("viajes");
    this.guardar(v).catch(() => {});
  }
  alPasajero(v, titulo, texto, tag = "viaje") { this.push.enviar(v.pasajeroId, { titulo, texto, url: "/", tag }, 600); }
  avisarPasajero(v) { this.avisos.a("pasajero", v.pasajeroId, "viaje", { viaje: this.vistaPasajero(v) }); }
  comun(v) {
    return {
      id: v.id, estado: v.estado, creado: v.creado, tiempos: v.tiempos, origen: v.origen, destino: v.destino, ruta: v.ruta, metros: v.metros, segundos: v.segundos,
      precio: v.precio, precioFinal: v.precioFinal, pago: v.pago, nota: v.nota, recogida: v.recogida || null, fin: v.fin || null, reserva: v.reserva || null, chat: v.chat || []
    };
  }
  vistaPasajero(v) {
    const t = this.taxistas.get(v.conductorId), o = v.oferta && this.taxistas.get(v.oferta.conductorId);
    return {
      ...this.comun(v), compartir: v.compartir, reintento: !!v.reintento, preferido: v.preferido, calificado: v.calif?.alConductor?.estrellas || 0,
      conductor: v.conductor && { ...v.conductor, id: v.conductorId, estrellas: promedio(t?.calif), opiniones: t?.calif?.n || 0, viajes: t?.viajes || 0 },
      pos: ACTIVOS.includes(v.estado) && v.conductorId ? this.posiciones.get(v.conductorId) || null : null,
      oferta: o ? { id: o.id, unidad: o.unidad || "", nombre: primerNombre(o.nombre), foto: o.foto || 0, estrellas: promedio(o.calif), opiniones: o.calif?.n || 0, metros: v.oferta.metros, segundos: geo.segundosA(v.oferta.metros) } : null
    };
  }
  vistaConductor(v) { return { ...this.comun(v), pasajero: { ...v.pasajero, id: v.pasajeroId }, calificado: v.calif?.alPasajero?.estrellas || 0 }; }
  vistaOferta(v) {
    return {
      id: v.id, restante: Math.max(0, v.oferta.vence - Date.now()), total: v.oferta.total || this.op.ofertaMs, reserva: v.reserva || null, directo: !!v.preferido,
      // El teléfono solo se entrega cuando acepta: así no lo recibe quien rechaza el pedido.
      pasajero: { id: v.pasajeroId, nombre: v.pasajero.nombre, foto: v.pasajero.foto || 0, estrellas: v.pasajero.estrellas, viajes: v.pasajero.viajes },
      origen: v.origen, destino: v.destino, metros: v.metros, segundos: v.segundos, precio: v.precio, pago: v.pago, nota: v.nota,
      hasta: { metros: Math.round(v.oferta.metros * 1.35), segundos: geo.segundosA(v.oferta.metros) }
    };
  }
  vistaSeguidor(v) {
    const activo = ACTIVOS.includes(v.estado);
    return {
      estado: v.estado, tiempos: v.tiempos, pasajero: primerNombre(v.pasajero.nombre), origen: v.origen && { lat: v.origen.lat, lng: v.origen.lng, nombre: v.origen.nombre },
      destino: v.destino, ruta: activo ? v.ruta : null, pos: activo && v.conductorId ? this.posiciones.get(v.conductorId) || null : null,
      conductor: v.conductor && { nombre: v.conductor.nombre, unidad: v.conductor.unidad, placa: v.conductor.placa, modelo: v.conductor.modelo, color: v.conductor.color, foto: v.conductor.foto, id: v.conductorId }
    };
  }
  vistaAdmin(v) {
    return {
      id: v.id, estado: v.estado, creado: v.creado, tiempos: v.tiempos, pasajero: { nombre: v.pasajero.nombre, telefono: v.pasajero.telefono }, conductor: v.conductor, conductorId: v.conductorId,
      origen: v.origen, destino: v.destino, precio: v.precio, precioFinal: v.precioFinal, pago: v.pago, fin: v.fin || null, alerta: v.alerta || null,
      estrellas: v.calif?.alConductor?.estrellas || 0, comentario: v.calif?.alConductor?.comentario || ""
    };
  }
}

const ETIQUETAS = ["puntual", "amable", "conduce_bien", "auto_limpio", "conoce_rutas", "precio_justo"];

module.exports = { Despacho, Fallo, ESTADOS, ACTIVOS, newId, primerNombre, promedio };
