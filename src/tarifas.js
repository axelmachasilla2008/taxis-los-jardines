// Tarifas: la tabla de destinos de la cooperativa y el cálculo aproximado por distancia.

const str = (v, max) => String(v ?? "").trim().slice(0, max);
const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? +n.toFixed(2) : def; };
const hora = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : null);

// Valores de ejemplo, deducidos de la tabla de ejemplo original. La cooperativa los cambia en el Panel.
const CALCULO = { base: 0.8, porKm: 0.55, minima: 1.5, recargoNoche: 33 };
const EJEMPLO = {
  ejemplo: true,
  items: [
    { destino: "Carrera dentro de Quinindé", dia: "$1,50 – $2,00", noche: "$2,00 – $3,00" },
    { destino: "Viaje a Esmeraldas", dia: "$50 – $65", noche: "$60 – $75" }
  ]
};

function limpiar(b) {
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 30)
    .map(i => ({ destino: str(i?.destino, 60), dia: str(i?.dia, 30), noche: str(i?.noche, 30) }))
    .filter(i => i.destino);
  const c = b.calculo || {};
  return {
    mostrar: b.mostrar === true,      // si es falso, el valor se acuerda con el conductor y no se enseña ningún precio
    items, nocheDesde: hora(b.nocheDesde) || "19:00", nocheHasta: hora(b.nocheHasta) || "06:00",
    calculo: {
      base: num(c.base, 0, 50, CALCULO.base), porKm: num(c.porKm, 0, 20, CALCULO.porKm),
      minima: num(c.minima, 0, 50, CALCULO.minima), recargoNoche: num(c.recargoNoche, 0, 200, CALCULO.recargoNoche)
    },
    ejemplo: !!b.ejemplo, calculoEjemplo: !!b.calculoEjemplo, actualizado: Date.now()
  };
}
// Las tarifas guardadas con la versión anterior no tenían cálculo por distancia.
const completar = t => (t?.calculo ? t : { ...limpiar(t || EJEMPLO), ejemplo: !!(t || EJEMPLO).ejemplo, calculoEjemplo: true });

const MIN = s => { const [h, m] = s.split(":"); return +h * 60 + +m; };
// Ecuador continental es UTC-5 todo el año; el servidor de Render trabaja en UTC.
const enEcuador = (t = Date.now()) => new Date(t - 5 * 3600 * 1000);
function esNoche(t, cuando) {
  const d = enEcuador(cuando), m = d.getUTCHours() * 60 + d.getUTCMinutes(), a = MIN(t.nocheDesde), b = MIN(t.nocheHasta);
  return a > b ? (m >= a || m < b) : (m >= a && m < b);
}
function estimar(metros, t, cuando) {
  const c = t.calculo, noche = esNoche(t, cuando), f = noche ? 1 + c.recargoNoche / 100 : 1;
  const bruto = Math.max(c.minima, c.base + (metros / 1000) * c.porKm) * f;
  const paso = bruto < 10 ? 0.25 : 1;                 // redondeo a monedas de 25 centavos, o a dólares en viajes largos
  return { valor: +(Math.round(bruto / paso) * paso).toFixed(2), noche, minimo: +(Math.round(c.minima * f / 0.25) * 0.25).toFixed(2) };
}

module.exports = { EJEMPLO, limpiar, completar, esNoche, estimar, enEcuador, str };
