// Reconocimiento facial del taxista. Todo se calcula en su celular: el video nunca se envía.
// Pide mirar de frente y girar la cabeza, para que no sirva una foto impresa.
import { $, ico, ventana, toast, guardado } from "./comun.js";

const BASE = new URL("../vendor/rostro/", import.meta.url).href;
let motor;
const cargar = () => (motor ||= (async () => {
  const f = await import(BASE + "face-api.esm.js");
  if (!(await f.tf.setBackend("webgl").catch(() => false))) await f.tf.setBackend("cpu");
  await f.tf.ready();
  await Promise.all([f.nets.tinyFaceDetector, f.nets.faceLandmark68Net, f.nets.faceRecognitionNet].map(n => n.loadFromUri(BASE)));
  return f;
})().catch(e => { motor = null; throw e; }));

const espera = ms => new Promise(r => setTimeout(r, ms));
const lejos = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
const corto = v => Array.from(v, x => +x.toFixed(5));
// 0.5 es de frente; sube cuando la persona gira hacia su izquierda y baja hacia su derecha.
const giro = p => (p[30].x - p[0].x) / Math.max(1, p[16].x - p[0].x);

function recortar(video, caja, lado, calidad) {
  const L = Math.min(video.videoWidth, video.videoHeight, Math.max(caja.width, caja.height) * 1.9), c = document.createElement("canvas"); c.width = c.height = lado;
  const x = Math.max(0, Math.min(video.videoWidth - L, caja.x + caja.width / 2 - L / 2)), y = Math.max(0, Math.min(video.videoHeight - L, caja.y + caja.height / 2 - L * 0.54));
  c.getContext("2d").drawImage(video, x, y, L, L, 0, 0, lado, lado);
  return new Promise(r => c.toBlob(r, "image/jpeg", calidad));
}
const enTexto = b => new Promise(r => { const l = new FileReader(); l.onload = () => r(l.result.split(",")[1]); l.readAsDataURL(b); });

const CAMARA = {
  NotAllowedError: "La cámara está bloqueada. Permítela en los ajustes del navegador para esta página y vuelve a intentarlo.",
  NotFoundError: "Este equipo no tiene cámara. Entra desde tu celular.",
  NotReadableError: "Otra aplicación está usando la cámara. Ciérrala e inténtalo otra vez."
};

// Sigue los pasos con la cámara. Devuelve { datos, foto, retrato }, o lanza un error con el motivo.
async function mirar({ video, decir, marcar, vivo, veces }) {
  const f = await cargar(); if (!vivo()) return null;
  const ojo = new f.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }), lado = Math.random() < 0.5 ? "izquierda" : "derecha", fin = Date.now() + 75000;
  const datos = []; let paso = "frente", seguidas = 0, desde = 0, foto, retrato;
  const leer = () => f.detectSingleFace(video, ojo).withFaceLandmarks().withFaceDescriptor();
  // Si cambia la persona a mitad del proceso (o muestran una foto y giran otra cabeza), se empieza de nuevo.
  const deNuevo = () => { datos.length = 0; foto = retrato = null; paso = "frente"; seguidas = 0; marcar(0); decir("Empecemos otra vez"); return espera(900); };
  while (vivo()) {
    if (Date.now() > fin) throw new Error("No pudimos ver bien tu rostro. Busca un lugar con más luz e inténtalo otra vez.");
    const caras = await f.detectAllFaces(video, ojo).withFaceLandmarks(); if (!vivo()) return null;
    if (caras.length !== 1) { seguidas = 0; decir(caras.length ? "Que salga una sola persona" : "Pon tu cara dentro del círculo"); await espera(120); continue; }
    const { box } = caras[0].detection, g = giro(caras[0].landmarks.positions), W = video.videoWidth, H = video.videoHeight, M = Math.min(W, H);
    if (box.width < M * 0.26) { seguidas = 0; decir("Acércate un poco"); await espera(120); continue; }
    if (Math.abs(box.x + box.width / 2 - W / 2) > M * 0.24 || Math.abs(box.y + box.height / 2 - H / 2) > M * 0.28) { seguidas = 0; decir("Pon tu cara en el centro"); await espera(120); continue; }
    const deFrente = g > 0.4 && g < 0.6;
    if (paso === "giro") {
      decir(Date.now() - desde > 5000 ? `Gira un poco más hacia tu ${lado}` : `Gira la cabeza hacia tu ${lado}`);
      if (lado === "izquierda" ? g > 0.64 : g < 0.36) {
        const r = await leer(); if (!vivo()) return null; if (!r) continue;
        if (lejos(corto(r.descriptor), datos[0]) > 0.6) { await deNuevo(); continue; }        // de lado se parece un poco menos
        paso = "vuelve"; seguidas = 0; marcar(2);
      }
      await espera(60); continue;
    }
    decir(paso === "frente" ? "Mira de frente y quédate quieto" : "Vuelve a mirar de frente");
    if (!deFrente || ++seguidas < 2) { if (!deFrente) seguidas = 0; await espera(80); continue; }
    const r = await leer(); if (!vivo()) return null; if (!r) continue;
    const v = corto(r.descriptor);
    if (datos.length && lejos(v, datos[0]) > 0.5) { await deNuevo(); continue; }
    datos.push(v);
    if (!foto) { foto = await recortar(video, r.detection.box, 320, 0.8); retrato = await recortar(video, r.detection.box, 360, 0.84); }
    if (paso === "frente") { if (datos.length >= veces - 1) { paso = "giro"; desde = Date.now(); marcar(1); } else await espera(350); }
    else { marcar(3); return { datos, foto: await enTexto(foto), retrato }; }
  }
  return null;
}

const aceptar = yo => new Promise(r => {
  let v = null;
  const d = ventana(`<div class="pila"><p>Así los pasajeros saben que quien maneja eres tú. Tarda menos de un minuto.</p>
    <div class="nota pila chico"><p><b>Qué se guarda:</b> una foto y las medidas de tu rostro. Solo las usa la cooperativa para confirmar que eres tú.</p><p><b>Quién ve la foto:</b> la administración. Los pasajeros solo la ven si la usas como foto de perfil.</p><p><b>Cómo se borra:</b> pídelo a la central cuando quieras.</p></div>
    <label class="interruptor"><span class="crece"><b>Usarla como mi foto de perfil</b></span><input type="checkbox" role="switch" id="rPerfil" ${yo.foto ? "" : "checked"}></label>
    <button class="btn pri alto ancho" data-si>Acepto y registro mi rostro</button><button class="btn ancho" data-cierra>Ahora no</button></div>`, { titulo: "Registra tu rostro", alCerrar: () => r(v) });
  $("[data-si]", d).onclick = () => { v = { perfil: $("#rPerfil", d).checked }; d.close(); };
});

// Registra el rostro la primera vez; después solo lo confirma. Devuelve los datos nuevos del taxista, o null si lo dejó.
export async function reconocer(api, yo) {
  const nuevo = !yo.rostro.tiene, gusto = nuevo ? await aceptar(yo) : null; if (nuevo && !gusto) return null;
  return new Promise(listo => {
    let abierta = true, flujo = null, turno = 0, salida = null;
    const apagar = () => { flujo?.getTracks().forEach(t => t.stop()); flujo = null; };
    const d = ventana(`<div class="rostro"><div class="rostro-ojo"><video playsinline muted autoplay></video><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48.5"/><circle class="va" cx="50" cy="50" r="48.5" pathLength="3"/></svg></div>
      <p class="rostro-dice" role="status">Abriendo la cámara…</p><p class="gris chico rostro-nota"></p><button class="btn pri ancho" data-otra hidden>Intentar otra vez</button></div>`, { titulo: nuevo ? "Registra tu rostro" : "Confirma tu rostro", alCerrar: () => { abierta = false; apagar(); listo(salida); } });
    const video = $("video", d), dice = $(".rostro-dice", d), nota = $(".rostro-nota", d), otra = $("[data-otra]", d), decir = t => { if (dice.textContent !== t) dice.textContent = t; }, marcar = n => $(".va", d).style.setProperty("--n", n);
    async function probar() {
      const mio = ++turno, vivo = () => abierta && mio === turno; otra.hidden = true; nota.textContent = ""; marcar(0); decir("Abriendo la cámara…");
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no deja usar la cámara. Prueba con Chrome o Safari.");
        const c = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }).catch(e => { throw new Error(CAMARA[e.name] || "No se pudo abrir la cámara. Inténtalo otra vez."); });
        if (!vivo()) return c.getTracks().forEach(t => t.stop());
        flujo = c; video.srcObject = c; await video.play();
        decir("Preparando…"); if (!guardado.get("rostroListo")) nota.textContent = "La primera vez descarga unos 8 MB. Después abre rápido.";
        await cargar().catch(() => { throw new Error("No se pudo descargar el reconocimiento. Revisa tu internet e inténtalo otra vez."); });
        guardado.set("rostroListo", 1); nota.textContent = "Sin gorra ni gafas oscuras, y con buena luz.";
        const r = await mirar({ video, decir, marcar, vivo, veces: nuevo ? 3 : 2 }); if (!r) return;
        decir("Comprobando…"); nota.textContent = "";
        salida = (await api("POST", "/api/conductor/rostro" + (nuevo ? "" : "/confirmar"), nuevo ? { datos: r.datos, foto: r.foto, acepto: true } : { datos: r.datos })).yo;
        if (gusto?.perfil) await api("PUT", "/api/foto", r.retrato).then(x => { salida.foto = x.foto; }).catch(() => toast("Tu rostro quedó registrado, pero la foto de perfil no se guardó."));
        toast(nuevo ? "Tu rostro quedó registrado" : "Rostro confirmado"); if (abierta) d.close();
      } catch (e) {
        if (!vivo()) return; apagar(); video.srcObject = null; marcar(0); decir(e.message); otra.hidden = false;
        nota.textContent = nuevo ? "" : "Si no lo logras, llama a la central: puede autorizarte por hoy."; if (!e.codigo && !(e instanceof Error)) console.error(e);
      }
    }
    otra.onclick = probar; probar();
  });
}

export const tarjetaRostro = r => `<section class="bloque fila"><span class="ic ${r.ok ? "t-auto" : "t-viaje"}">${ico("usuario")}</span><div class="crece"><b>Tu rostro</b><p class="gris chico">${!r.tiene ? "Regístralo para que los pasajeros sepan que eres tú." : r.ok ? "Confirmado por hoy." : "Registrado."}</p></div>${r.tiene && r.ok ? "" : `<button class="btn" data-a="rostro">${r.tiene ? "Confirmar" : "Registrar"}</button>`}</section>`;
