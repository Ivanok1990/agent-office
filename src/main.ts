import Phaser from "phaser";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { OfficeScene, BASE_WIDTH, BASE_HEIGHT } from "./game/OfficeScene";
import { setupPanel } from "./panel";
import { play } from "./sound";
import { store } from "./store";
import type { Agent, Attention, Delegation } from "./types";

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "app",
  width: BASE_WIDTH,
  height: BASE_HEIGHT,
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
// de pantalla. Con escalas como 2.8 los píxeles salen de tamaños distintos.
function fitIntegerZoom() {
  const zoom = Math.max(1, Math.floor(Math.min(innerWidth / BASE_WIDTH, innerHeight / BASE_HEIGHT)));
  game.scale.setZoom(zoom);
}
window.addEventListener("resize", fitIntegerZoom);
fitIntegerZoom();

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
  // Abierto con `npm run dev` en un navegador normal: mostramos datos de prueba.
  setupPanel(null);
  import("./demo").then((m) => m.startDemo());
}
