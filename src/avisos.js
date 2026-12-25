// Avisos en vivo (Server-Sent Events). Cada pantalla abierta mantiene una conexión.
const crypto = require("crypto");

class Avisos {
  constructor() { this.clientes = new Set(); this.boletos = new Map(); }
  // El navegador no puede enviar la sesión en la cabecera de EventSource: pide un boleto de un solo uso.
  boleto(quien) {
    const ahora = Date.now();
    for (const [k, b] of this.boletos) if (b.vence < ahora) this.boletos.delete(k);
    const t = crypto.randomBytes(18).toString("hex");
    this.boletos.set(t, { quien, vence: ahora + 60000 });
    return t;
  }
  canjear(t) { const b = this.boletos.get(t); this.boletos.delete(t); return b && b.vence > Date.now() ? b.quien : null; }
  conectar(req, res, quien) {
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    res.write("retry: 4000\n\n");
    const c = { res, ...(quien || { rol: "publico" }) };
    this.clientes.add(c);
    const latido = setInterval(() => res.write(": .\n\n"), 25000);
    req.on("close", () => { clearInterval(latido); this.clientes.delete(c); });
  }
  enviar(filtro, tipo, datos) {
    let msg;
    for (const c of this.clientes) if (filtro(c)) c.res.write(msg ||= `data: ${JSON.stringify({ tipo, ...datos })}\n\n`);
  }
  a(rol, id, tipo, datos) { this.enviar(c => c.rol === rol && c.id === id, tipo, datos); }
  admin(tipo, datos) { this.enviar(c => c.rol === "admin", tipo, datos); }
  todos(tipo, datos) { this.enviar(() => true, tipo, datos); }
}
module.exports = { Avisos };
