// Avisos del celular con la pantalla apagada (notificaciones). El permiso solo se pide cuando la persona toca el botón.
import { $, ico, toast, hacer, ventana } from "./comun.js";

const hay = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && location.protocol === "https:";
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent), instalada = matchMedia("(display-mode:standalone)").matches || navigator.standalone === true;

// Instalar la aplicación con su ícono. Chrome avisa cuando se puede; si no, se explica cómo hacerlo a mano.
let instalador = null;
const pintarInstalar = () => document.querySelectorAll("[data-instalar]").forEach(x => { x.hidden = instalada || recien; });
let recien = false;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); instalador = e; });
addEventListener("appinstalled", () => { instalador = null; recien = true; pintarInstalar(); toast("Listo, ya tienes el ícono en tu celular"); });
document.addEventListener("click", async e => {
  if (!e.target.closest("[data-instala]")) return;
  if (instalador) { const i = instalador; instalador = null; i.prompt(); await i.userChoice.catch(() => {}); return; }
  ventana(esIphone ? `<p>En Safari, toca Compartir y luego «Agregar a inicio».</p><button class="btn pri ancho" data-cierra>Entendido</button>`
    : `<ol class="pasos"><li>Abre esta página en Chrome.</li><li>Toca los tres puntos ⋮ de arriba.</li><li>Elige «Instalar aplicación» o «Agregar a la pantalla principal».</li></ol><p class="gris chico">Si llegaste desde WhatsApp o Facebook, primero abre el enlace en Chrome.</p><button class="btn pri ancho" data-cierra>Entendido</button>`, { titulo: "Instalar la aplicación" });
});
export const tarjetaInstalar = texto => (instalada || recien ? "" : `<div class="nota convenir instalar" data-instalar>${ico("bajar", 24)}<span class="crece"><b>Instala la aplicación</b><span>${texto}</span><button class="btn verde mini" data-instala style="margin-top:8px">Instalar</button></span></div>`);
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
