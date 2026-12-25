// Modo demostración: taxistas y pasajeros simulados para enseñar la aplicación sin datos reales.

const bcrypt = require("bcryptjs");
const geo = require("./geo");
const RUTAS = require("./demo-rutas.json");

const GENTE = [
  ["Wilson Mendoza", "017", "Chevrolet Aveo", 2009, "Conozco todos los barrios de Quinindé. Hago viajes a Esmeraldas y Santo Domingo con reserva.", ["aire", "maletero", "fuera_ciudad"], 4.9, 212],
  ["Rosa Quiñónez", "008", "Hyundai Accent", 2016, "Manejo con calma. Llevo sillita para niños si me avisas por el chat.", ["aire", "ninos", "transferencia"], 5, 148],
  ["Jhon Caicedo", "032", "Chevrolet Sail", 2019, "Turno de noche. Escríbeme la referencia de tu casa y llego directo.", ["aire", "transferencia"], 4.7, 96],
  ["Segundo Zambrano", "004", "Nissan Sentra", 1998, "Socio fundador. Más de veinticinco años al volante.", ["maletero", "encomiendas"], 4.8, 340],
  ["Maritza Cedeño", "021", "Kia Rio", 2014, "Puntual y con el carro siempre limpio.", ["aire", "mascotas"], 4.9, 175],
  ["Darwin Arroyo", "045", "Chevrolet Sail", 2021, "", ["encomiendas"], 4.5, 41],
  ["Luis Bone", "011", "Hyundai Accent", 2012, "Llevo compras del mercado y encomiendas.", ["maletero", "encomiendas"], 4.6, 188]
];
const CUENTAS = { conductor: { usuario: "conductor", clave: "taxi-demo" }, admin: { clave: "panel-demo" } };
const PEDIDOS = [
  { nombre: "Ana Demo", origen: { nombre: "Mercado Municipal", lat: 0.33333, lng: -79.47051 }, destino: { nombre: "Parque Las Maravillas", lat: 0.32941, lng: -79.45734 }, referencia: "Entrada de las verduras, tengo dos fundas", pago: "efectivo" },
  { nombre: "Pedro Demo", origen: { nombre: "Terminal Trans Esmeraldas", lat: 0.32257, lng: -79.47252 }, destino: { nombre: "Clínica Samaniego", lat: 0.33116, lng: -79.47089 }, referencia: "Estoy en la puerta principal", pago: "transferencia" },
  { nombre: "Lucía Demo", origen: { nombre: "Parque Central", lat: 0.33473, lng: -79.46966 }, destino: null, referencia: "Junto a la glorieta", pago: "efectivo" }
];
const azar = (a, b) => a + Math.random() * (b - a);

async function sembrar(store) {
  const hash = await bcrypt.hash(CUENTAS.conductor.clave, 8), ahora = Date.now();
  for (const [i, [nombre, unidad, modelo, desde, bio, servicios, nota, viajes]] of GENTE.entries()) {
    const id = "demo" + unidad, n = Math.round(viajes * 0.4);
    await store.set("taxistas", id, { nombre, unidad, modelo, desde, bio, servicios, color: "Amarillo", telefono: "+593 00 000 00" + unidad.slice(1), placa: `XXA-0${unidad}`, horario: i === 2 ? "18:00 a 04:00" : "06:00 a 20:00", viajes, calif: { suma: nota * n, n }, etiquetas: { puntual: Math.round(n * 0.7), amable: Math.round(n * 0.6), conduce_bien: Math.round(n * 0.4) }, creado: ahora });
    await store.set("rostros", id, { permiso: ahora + 30 * 86400000 });      // los taxistas simulados no tienen cámara
    await store.set("estados", id, { estado: i === 5 ? "no" : "disponible", enLinea: i !== 5, actualizado: ahora });
  }
  // La cuenta con la que se prueba la pantalla del conductor.
  await store.set("taxistas", "demoyo", { nombre: "Conductor de Prueba", unidad: "099", modelo: "Chevrolet Sail", color: "Amarillo", placa: "XXA-0099", telefono: "+593 00 000 0099", desde: 2020, bio: "", servicios: ["aire"], viajes: 0, creado: ahora });
  await store.set("credenciales", "demoyo", { usuario: CUENTAS.conductor.usuario, hash, creado: ahora });
  const comentarios = ["Llegó rapidísimo y me ayudó con las maletas.", "Muy amable, manejó con cuidado.", "Todo bien, carro limpio."];
  for (let i = 0; i < 12; i++) {
    const t = ahora - azar(0.05, 6) * 86400000, p = PEDIDOS[i % 2], quien = GENTE[i % 5];
    await store.set("viajes", "demoviaje" + i, { estado: "finalizado", creado: t, act: t, tiempos: { creado: t, aceptado: t + 6e4, llego: t + 2e5, en_viaje: t + 25e4, fin: t + 8e5 }, pasajeroId: "demopas", pasajero: { nombre: p.nombre, telefono: "" }, conductorId: "demo" + quien[1], conductor: { nombre: quien[0], unidad: quien[1], placa: `XXA-0${quien[1]}`, modelo: quien[2], telefono: "" }, origen: p.origen, destino: p.destino, metros: 2300, precio: { valor: 2 }, precioFinal: [1.5, 2, 2.5, 3][i % 4], pago: p.pago, chat: [], calif: { alConductor: { estrellas: 5 - (i % 4 === 3), etiquetas: [], comentario: comentarios[i % 3], t } } });
  }
}

function simular(d) {
  const autos = GENTE.map(([, unidad], i) => ({ id: "demo" + unidad, ruta: RUTAS[i % RUTAS.length], k: Math.floor(azar(0, 40)), dir: 1, plan: null }));
  const bots = new Map(); let turno = 0;

  // Avanza `metros` por una línea; devuelve true al llegar.
  function mover(a, linea, metros, vaiven) {
    while (metros > 0) {
      const sig = linea[a.k + a.dir];
      if (!sig) { if (!vaiven) return true; a.dir = -a.dir; if (!linea[a.k + a.dir]) return true; continue; }
      const de = a.pos, hasta = { lat: sig[0], lng: sig[1] }, tramo = geo.distancia(de, hasta);
      a.rumbo = (Math.atan2(hasta.lng - de.lng, hasta.lat - de.lat) * 180 / Math.PI + 360) % 360;
      if (tramo <= metros) { a.pos = hasta; a.k += a.dir; metros -= tramo; }
      else { const f = metros / tramo; a.pos = { lat: de.lat + (hasta.lat - de.lat) * f, lng: de.lng + (hasta.lng - de.lng) * f }; metros = 0; }
    }
    return false;
  }
  const irA = async (a, destino) => { a.plan = { linea: null }; const r = await geo.ruta(a.pos, destino); a.plan = { linea: r.linea }; a.k = 0; a.dir = 1; };

  // El primer punto de cada recorrido.
  for (const a of autos) { a.k = Math.min(a.k, a.ruta.length - 1); const [lat, lng] = a.ruta[a.k]; a.pos = { lat, lng }; a.rumbo = 0; }

  async function pasoAuto(a) {
    const v = d.viajeDeConductor(a.id), o = d.ofertaDe(a.id), ahora = Date.now();
    if (o) { a.pensar ||= ahora + azar(2500, 4500); if (ahora > a.pensar) { a.pensar = 0; try { d.responder(a.id, o.id, true); a.plan = null; } catch {} } }
    if (!v) {
      if (a.ocupado) { a.ocupado = false; a.plan = null; a.regreso = true; }
      if (a.regreso) { a.regreso = false; let m = Infinity; a.ruta.forEach(([lat, lng], i) => { const x = geo.distancia(a.pos, { lat, lng }); if (x < m) { m = x; a.k = i; } }); a.dir = 1; }
      mover(a, a.ruta, 6, true);
    } else {
      a.ocupado = true;
      if (v.estado === "en_camino") {
        if (!a.plan) await irA(a, v.origen);
        else if (a.plan.linea && mover(a, a.plan.linea, 45)) { await d.avanzar(a.id, v.id, "llego").catch(() => {}); a.plan = null; a.espera = ahora + 7000; }
      } else if (v.estado === "llego") { if (ahora > a.espera) { await d.avanzar(a.id, v.id, "en_viaje").catch(() => {}); a.plan = null; } }
      else if (v.estado === "en_viaje") {
        if (!a.plan) await irA(a, v.destino || { lat: 0.32941, lng: -79.45734 });
        else if (a.plan.linea && mover(a, a.plan.linea, 55)) { await d.avanzar(a.id, v.id, "finalizado", v.precio?.valor).catch(() => {}); a.plan = null; }
      }
      conversar("conductor", v);
    }
    if (d.estadoDe(a.id) !== "no") d.posicion(a.id, geo.punto(a.pos), a.rumbo);
  }

  // Respuestas automáticas del chat.
  const FRASES = { conductor: ["Listo, ya voy para allá.", "Entendido, gracias por avisar.", "Voy por la avenida, llego en un momento."], pasajero: ["Aquí le espero, gracias.", "Sí, estoy afuera.", "Perfecto."] };
  function conversar(yo, v) {
    const u = v.chat.at(-1); if (!u || u.de === yo || bots.get(v.id) === u.id) return;
    bots.set(v.id, u.id);
    setTimeout(() => { d.leer(yo, v); d.escribiendo(yo, v); }, 900);
    setTimeout(() => { try { d.mensaje(yo, v, FRASES[yo][turno++ % 3]); } catch {} }, 2800);
  }
  setInterval(() => {
    for (const a of autos) if (!a.trabajando) { a.trabajando = true; pasoAuto(a).catch(e => console.error(e)).finally(() => { a.trabajando = false; }); }
    for (const v of d.viajes.values()) if (v.pasajeroId === "demopas" && v.conductorId) conversar("pasajero", v);
  }, 1000);

  // Un pasajero simulado pide directamente al conductor que está probando.
  return conductorId => { const p = PEDIDOS[turno++ % PEDIDOS.length]; return d.pedir({ id: "demopas", nombre: p.nombre, telefono: "+593 00 000 0001", viajes: 6, calif: { suma: 29, n: 6 } }, { ...p, preferido: conductorId }); };
}

module.exports = { sembrar, simular, CUENTAS };
