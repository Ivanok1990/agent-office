import Phaser from "phaser";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { OfficeScene } from "./game/OfficeScene";
import { computeLayout, getLayout, sameWorld, setLayout } from "./game/layout";
import { setupPanel } from "./panel";
import { play } from "./sound";
import { store } from "./store";
import type { Agent, Attention, Delegation } from "./types";
import "./styles.css";

// La oficina ocupa el contenedor #app: toda la ventana en la app, y el espacio
// entre el encabezado y la lista de agentes en la demo pública (demo.html).
const host = document.getElementById("app")!;
const hostSize = () => [host.clientWidth || innerWidth, host.clientHeight || innerHeight] as const;
setLayout(computeLayout(...hostSize()));

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "app",
  width: getLayout().width,
  height: getLayout().height,
  pixelArt: true, // sin suavizado: píxeles nítidos
  roundPixels: true,
  backgroundColor: "#1c1a2b",
  // Una oficina pixel art no necesita 60 FPS; limitar ahorra CPU y batería.
  fps: { target: 24, limit: 24 },
  scale: {
    mode: Phaser.Scale.NONE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [OfficeScene],
});

// Escalado entero: cada píxel del juego mide exactamente 2, 3, 4... píxeles
// de pantalla (con 2.8 saldrían de tamaños distintos). El mundo crece para
// llenar la ventana y la oficina se reacomoda: ver game/layout.ts.
function fitToWindow() {
  const next = computeLayout(...hostSize());
  const changed = !sameWorld(next, getLayout());
  setLayout(next);
  if (changed) {
    game.scale.resize(next.width, next.height);
    // La escena se vuelve a armar desde el store: los agentes quedan en su lugar.
    const scene = game.scene.getScene("office");
    if (scene?.sys.isActive()) scene.scene.restart();
  }
  game.scale.setZoom(next.zoom);
}

// ResizeObserver avisa de cualquier cambio de tamaño, también los que no
// disparan el evento "resize" (pantalla completa, zoom del WebView, emuladores).
let resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(fitToWindow, 120); // no rearmar en cada píxel del arrastre
}).observe(host);
fitToWindow();

// ---- Puente con Rust -------------------------------------------------------

async function connect() {
  // Primero escuchamos, después pedimos el estado inicial: así no se pierde
  // ningún evento que llegue entre medio.
  await listen<Agent>("agent-update", (e) => store.upsert(e.payload));
  await listen<string>("agent-removed", (e) => store.remove(e.payload));
  await listen<Attention>("agent-attention", (e) => play(e.payload.kind));
  await listen<Delegation>("agent-delegation", (e) => store.delegate(e.payload));
  const agents = await invoke<Agent[]>("get_agents");
  agents.forEach((a) => store.upsert(a, true));
}

// ---- Pausar animaciones cuando no se ven -----------------------------------
// No dependemos de que WebView2/WebKit frenen requestAnimationFrame solos,
// porque cada motor lo hace distinto.

let sleeping = false;
function setSleeping(sleep: boolean) {
  if (sleep === sleeping) return;
  sleeping = sleep;
  if (sleep) game.loop.sleep();
  else game.loop.wake();
}

async function watchVisibility() {
  const win = getCurrentWindow();
  const update = async () => {
    const minimized = await win.isMinimized().catch(() => false);
    const visible = await win.isVisible().catch(() => true);
    setSleeping(document.hidden || minimized || !visible);
  };
  document.addEventListener("visibilitychange", update);
  await win.onResized(update);
  await win.onFocusChanged(update);
}

const inTauri = "__TAURI_INTERNALS__" in window;
if (inTauri) {
  setupPanel((cmd, agentId) => invoke(cmd, { agentId }));
  connect().catch((err) => console.error("[agent-office] no se pudo conectar con Rust", err));
  watchVisibility().catch(console.error);
} else {
  // Fuera de Tauri: la demo pública (demo.html) o los datos de prueba de `npm run dev`.
  setupPanel(null);
  if (document.body.dataset.demo === "showcase") import("./showcase").then((m) => m.startShowcase());
  else import("./demo").then((m) => m.startDemo());
}
