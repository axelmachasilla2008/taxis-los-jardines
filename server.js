// Servidor de Taxis Los Jardines.
// Sirve la página (carpeta public/) y la API, con los datos en MongoDB Atlas.
// Para probar sin tocar los datos reales: npm run demo

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Memoria, Mongo } = require("./src/almacen");
const { crearApp } = require("./src/app");

// En la computadora, lee las contraseñas del archivo .env (en Render se ponen en "Environment").
try {
  for (const line of fs.readFileSync(path.join(__dirname, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env) && !/^PON_AQUI|CONTRASEÑA/.test(m[2])) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

const { PORT = 3000, MONGODB_URI, DB_NAME = "taxis_los_jardines", ADMIN_PASSWORD, JWT_SECRET } = process.env;
if (!JWT_SECRET) console.warn("Aviso: falta JWT_SECRET; las sesiones se cierran cada vez que el servidor reinicia.");
if (!ADMIN_PASSWORD) console.warn("Aviso: falta ADMIN_PASSWORD; nadie podrá entrar al Panel.");

async function main() {
  let store;
  if (MONGODB_URI) {
    const { MongoClient } = require("mongodb");
    const cliente = new MongoClient(MONGODB_URI);
    await cliente.connect();
    store = new Mongo(cliente.db(DB_NAME));
    console.log("Conectado a MongoDB.");
  } else {
    store = new Memoria();
    console.warn("Aviso: sin MONGODB_URI; los datos se guardan solo en memoria.");
  }
  const { app } = await crearApp({ store, adminClave: ADMIN_PASSWORD, secreto: JWT_SECRET || crypto.randomBytes(32).toString("hex"), publico: path.join(__dirname, "public") });
  app.listen(PORT, () => console.log(`Taxis Los Jardines en http://localhost:${PORT}`));
}

main().catch(err => { console.error("No se pudo iniciar:", err.message); process.exit(1); });
