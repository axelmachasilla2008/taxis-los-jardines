// Se carga antes que la página para que no parpadee con el tema equivocado.
(() => {
  let t = null; try { t = JSON.parse(localStorage.getItem("tema")); } catch {}
  const mq = matchMedia("(prefers-color-scheme: dark)");
  window.ponerTema = v => {
    const o = (v || (mq.matches ? "dark" : "light")) === "dark";
    document.documentElement.dataset.theme = o ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", o ? "#16271d" : "#ffffff");
  };
  ponerTema(t); mq.addEventListener?.("change", () => { let g = null; try { g = JSON.parse(localStorage.getItem("tema")); } catch {} ponerTema(g); });
})();
