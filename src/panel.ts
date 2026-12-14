import { store } from "./store";
import { isMuted, setMuted } from "./sound";
import type { Agent, AgentEvent, Status } from "./types";

/**
 * Panel lateral (HTML, no Phaser): el texto del sistema se lee mejor que
 * la fuente pixel cuando hay frases largas como rutas o comandos.
 */

const STATUS_TEXT: Record<Status, string> = {
  idle: "Sin actividad",
  thinking: "Pensando",
  working: "Trabajando",
  waiting: "Te está esperando",
  done: "Terminó",
  error: "Error",
};

const STATUS_COLOR: Record<Status, string> = {
  idle: "#6b7080",
  thinking: "#60a5fa",
  working: "#facc15",
  waiting: "#c084fc",
  done: "#4ade80",
  error: "#f87171",
};

const SOURCE_TEXT: Record<string, string> = {
  "claude-code": "Claude Code",
  opencode: "OpenCode",
  codex: "Codex (ChatGPT)",
};

function eventText(ev: AgentEvent): [string, string] {
  switch (ev.kind) {
    case "start":
      return ["💭", ev.detail ? `Pidió: ${ev.detail}` : "Pensando"];
    case "tool":
      return ["🔧", ev.detail ?? "Herramienta"];
    case "waiting":
      return ["✋", ev.detail ?? "Esperando tu permiso"];
    case "idle":
      return ["🚪", "Llegó a la oficina"];
    case "done":
      return ["✅", "Terminó su turno"];
    case "error":
      return ["❌", ev.detail ?? "Error"];
    default:
      return ["•", ev.detail ?? ev.kind];
  }
}

function ago(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 10) return "ahora";
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  return `hace ${h} h ${m % 60} min`;
}

function clock(ts: number): string {
  return new Date(ts).toLocaleTimeString("es-NI", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

type Opener = (cmd: "open_folder" | "open_terminal", agentId: string) => Promise<void>;

export function setupPanel(opener: Opener | null) {
  const root = el("aside", "panel");
  root.setAttribute("aria-hidden", "true");
  document.body.appendChild(root);

  // Botón de silencio en la esquina.
  const mute = el("button", "mute");
  const paintMute = () => {
    mute.textContent = isMuted() ? "🔇" : "🔊";
    mute.title = isMuted() ? "Activar sonidos" : "Silenciar sonidos";
  };
  paintMute();
  mute.addEventListener("click", () => {
    setMuted(!isMuted());
    paintMute();
  });
  document.body.appendChild(mute);

  const close = () => store.select(null);
  window.addEventListener("keydown", (e) => e.key === "Escape" && close());

  let toast: HTMLElement | null = null;
  const showError = (msg: string) => {
    toast?.remove();
    toast = el("div", "panel-toast", msg);
    root.appendChild(toast);
    setTimeout(() => toast?.remove(), 4000);
  };

  const render = () => {
    const agent = store.get(store.selected);
    root.classList.toggle("open", !!agent);
    root.setAttribute("aria-hidden", agent ? "false" : "true");
    if (!agent) return;
    root.replaceChildren(...build(agent));
  };

  const build = (a: Agent): HTMLElement[] => {
    const header = el("header");
    const dot = el("span", "dot");
    dot.style.background = STATUS_COLOR[a.status];
    const title = el("div", "title");
    title.append(el("strong", undefined, a.label), el("span", "chip", SOURCE_TEXT[a.source] ?? a.source));
    const x = el("button", "close", "✕");
    x.title = "Cerrar (Esc)";
    x.addEventListener("click", close);
    header.append(dot, title, x);

    const info = el("dl");
    const row = (k: string, v: string) => {
      const dd = el("dd", undefined, v);
      dd.title = v;
      info.append(el("dt", undefined, k), dd);
    };
    row("Estado", a.detail && a.status !== "idle" ? `${STATUS_TEXT[a.status]}: ${a.detail}` : STATUS_TEXT[a.status]);
    row("Última actividad", ago(a.updatedAt));
    row("En la oficina", ago(a.startedAt).replace("hace", "desde hace"));
    if (a.cwd) row("Carpeta", a.cwd);

    const actions = el("div", "actions");
    const button = (label: string, cmd: "open_folder" | "open_terminal") => {
      const b = el("button", undefined, label);
      if (!opener || !a.cwd) {
        b.disabled = true;
        b.title = opener ? "Este agente no reportó su carpeta" : "Solo funciona dentro de la app";
      } else {
        b.addEventListener("click", () => opener(cmd, a.id).catch((e) => showError(String(e))));
      }
      return b;
    };
    actions.append(button("📁 Abrir carpeta", "open_folder"), button("⌨️ Abrir terminal", "open_terminal"));

    const list = el("ol", "history");
    [...a.history].reverse().forEach((ev) => {
      const [icon, text] = eventText(ev);
      const li = el("li");
      li.append(el("time", undefined, clock(ev.ts)), el("span", "icon", icon), el("span", "text", text));
      li.title = text;
      list.append(li);
    });
    if (!a.history.length) list.append(el("li", "empty", "Todavía no hay actividad."));

    return [header, info, actions, el("h3", undefined, "Historial"), list];
  };

  store.subscribe((change) => {
    if (change.type === "select") render();
    else if (change.type === "update" && change.agent.id === store.selected) render();
  });
  // Refresca los "hace X min".
  setInterval(() => store.selected && render(), 15_000);
}
