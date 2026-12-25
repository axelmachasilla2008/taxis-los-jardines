// Avisos del celular con la pantalla apagada (notificaciones). El permiso solo se pide cuando la persona toca el botón.
import { $, ico, toast, hacer } from "./comun.js";

const hay = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && location.protocol === "https:";
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent), instalada = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;
const bytes = t => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
export const estadoAvisos = () => (!hay ? (esIphone && !instalada ? "instalar" : "no") : Notification.permission === "granted" ? "si" : Notification.permission === "denied" ? "negado" : "puede");

async function suscribir(api, publica) {
  const r = await navigator.serviceWorker.ready; let x = await r.pushManager.getSubscription();
  // Si el servidor cambió de llave, la suscripción anterior ya no sirve.
  if (x && x.options.applicationServerKey && String(new Uint8Array(x.options.applicationServerKey)) !== String(bytes(publica))) { await x.unsubscribe(); x = null; }
  x ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publica) });
  await api("POST", "/api/avisos", x.toJSON());
}
// Al abrir la aplicación: renueva la suscripción si ya había permiso.
export const renovarAvisos = (api, publica) => { if (estadoAvisos() === "si") suscribir(api, publica).catch(e => console.error(e)); };
export async function quitarAvisos(api) {
  if (!hay) return; try { const x = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (x) await api("DELETE", "/api/avisos", { endpoint: x.endpoint }); } catch {}
}
export function tarjetaAvisos(texto) {
  const e = estadoAvisos(); if (e === "si" || e === "no") return "";
  const t = e === "puede" ? texto : e === "negado" ? "Están bloqueados. Actívalos en los permisos del navegador para esta página." : "En iPhone, toca Compartir y luego «Agregar a inicio». Abre la aplicación desde ahí y actívalos.";
  return `<div class="nota convenir" data-avisos>${ico("campana", 24)}<span class="crece"><b>Avisos en tu celular</b><span>${t}</span>${e === "puede" ? `<button class="btn verde mini" data-activa style="margin-top:8px">Activar avisos</button>` : ""}</span></div>`;
}
export function escucharActivar(api, publica) {
  document.addEventListener("click", e => { const b = e.target.closest("[data-activa]"); if (b) hacer(b, async () => {
    if (await Notification.requestPermission() !== "granted") return toast("No diste permiso. Puedes activarlo después.");
    try { await suscribir(api, publica()); } catch (x) { if (x.codigo) throw x; throw Object.assign(new Error("Este navegador no pudo activar los avisos."), { codigo: 400 }); }
    b.closest("[data-avisos]")?.remove(); toast("Listo, te avisaremos aunque el celular esté bloqueado");
  }); });
}
