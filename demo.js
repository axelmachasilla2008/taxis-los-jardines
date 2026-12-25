// Demostración: npm run demo
// Todo es simulado y vive en memoria. No lee el archivo .env ni toca la base de datos real.

const path = require("path");
const crypto = require("crypto");
const { Memoria } = require("./src/almacen");
const { crearApp } = require("./src/app");
const { sembrar, simular, CUENTAS } = require("./src/simulador");

(async () => {
  const PORT = process.env.PORT || 3100, store = new Memoria();
  await sembrar(store);
  const { app, despacho } = await crearApp({ store, adminClave: CUENTAS.admin.clave, secreto: crypto.randomBytes(32).toString("hex"), publico: path.resolve(process.argv[2] || path.join(__dirname, "public")), demo: CUENTAS });
  const pedido = simular(despacho);
  // Va antes del 404 de /api, por eso se inserta en un servidor propio que envuelve a la aplicación.
  const express = require("express"), raiz = express();
  raiz.post("/api/demo/pedido", (_req, res) => pedido("demoyo").then(() => res.json({ ok: true })).catch(e => res.status(e.codigo || 500).json({ error: e.message })));
  raiz.use(app);
  raiz.listen(PORT, () => console.log(`\nDemostración lista:\n  Pasajero:  http://localhost:${PORT}\n  Conductor: http://localhost:${PORT}/conductor\n  Panel:     http://localhost:${PORT}/panel\nLas cuentas de prueba aparecen en cada pantalla de entrada.\n`));
})();
