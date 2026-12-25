// Avisos al celular aunque la pantalla esté apagada (Web Push). Sin dependencias: cifrado RFC 8291 y firma VAPID RFC 8292.
const crypto = require("crypto");

const b64 = b => Buffer.from(b).toString("base64url"), de64 = s => Buffer.from(String(s || ""), "base64url");
// Solo se envía a los servicios de los navegadores: la dirección la manda el celular y podría ser cualquiera.
const SERVICIOS = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;

function cifrar(texto, { p256dh, auth }, prueba = {}) {
  const ec = crypto.createECDH("prime256v1"); prueba.privada ? ec.setPrivateKey(prueba.privada) : ec.generateKeys();
  const sal = prueba.sal || crypto.randomBytes(16), yo = ec.getPublicKey(), el = de64(p256dh);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", ec.computeSecret(el), de64(auth), Buffer.concat([Buffer.from("WebPush: info\0"), el, yo]), 32));
  const deriva = (info, n) => Buffer.from(crypto.hkdfSync("sha256", ikm, sal, Buffer.from(info + "\0"), n));
  const c = crypto.createCipheriv("aes-128-gcm", deriva("Content-Encoding: aes128gcm", 16), deriva("Content-Encoding: nonce", 12));
  const cab = Buffer.alloc(5); cab.writeUInt32BE(4096, 0); cab[4] = yo.length;
  return Buffer.concat([sal, cab, yo, c.update(Buffer.concat([Buffer.from(texto), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

function suscripcion(x) {
  const endpoint = String(x?.endpoint || ""), p256dh = String(x?.keys?.p256dh || ""), auth = String(x?.keys?.auth || "");
  if (endpoint.length > 1000 || !SERVICIOS.test(endpoint) || de64(p256dh).length !== 65 || de64(p256dh)[0] !== 4 || de64(auth).length !== 16) return null;
  return { endpoint, p256dh, auth };
}

class Push {
  constructor({ store, sitio, enviarHttp = fetch }) { Object.assign(this, { store, sitio, enviarHttp }); this.subs = new Map(); }
  async iniciar() {
    let k = await this.store.get("config", "push");
    if (!k) { k = { jwk: crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }) }; await this.store.set("config", "push", k); }
    this.llave = crypto.createPrivateKey({ key: k.jwk, format: "jwk" });
    this.publica = b64(Buffer.concat([Buffer.from([4]), de64(k.jwk.x), de64(k.jwk.y)]));
    for (const { id, data } of await this.store.list("avisos")) this.subs.set(id, data.subs || []);
  }
  tiene(id) { return !!this.subs.get(id)?.length; }
  async poner(id, l) { if (l.length) { this.subs.set(id, l); await this.store.set("avisos", id, { subs: l }); } else { this.subs.delete(id); await this.store.delete("avisos", id); } }
  async agregar(id, x) {
    const s = suscripcion(x); if (!s) return false;
    // Un celular avisa a una sola cuenta por tipo de pantalla: si entra otra persona, la anterior deja de recibir.
    for (const [otro, l] of [...this.subs]) if (otro !== id && l.some(y => y.endpoint === s.endpoint)) await this.poner(otro, l.filter(y => y.endpoint !== s.endpoint));
    await this.poner(id, [s, ...(this.subs.get(id) || []).filter(y => y.endpoint !== s.endpoint)].slice(0, 4)); return true;
  }
  async quitar(id, endpoint) { const l = this.subs.get(id); if (l) await this.poner(id, endpoint ? l.filter(y => y.endpoint !== endpoint) : []); }
  firma(endpoint) {
    const cuerpo = b64(JSON.stringify({ typ: "JWT", alg: "ES256" })) + "." + b64(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: this.sitio }));
    return cuerpo + "." + b64(crypto.sign("sha256", Buffer.from(cuerpo), { key: this.llave, dsaEncoding: "ieee-p1363" }));
  }
  // datos: { titulo, texto, url, tag }. Nunca falla: un aviso perdido no debe detener un viaje.
  async enviar(id, datos, segundos = 120) {
    await Promise.all((this.subs.get(id) || []).map(async s => {
      try {
        const r = await this.enviarHttp(s.endpoint, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10000), body: cifrar(JSON.stringify(datos), s), headers: { TTL: String(segundos), Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: `vapid t=${this.firma(s.endpoint)}, k=${this.publica}` } });
        if (r.status === 404 || r.status === 410) await this.quitar(id, s.endpoint);      // el celular ya no existe o quitó el permiso
        else if (r.status >= 400) console.error("Aviso al celular rechazado:", r.status);
      } catch (e) { console.error("Aviso al celular no enviado:", e.message); }
    }));
  }
}
module.exports = { Push, cifrar, suscripcion };
