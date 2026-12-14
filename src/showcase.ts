import { store } from "./store";
import type { Agent, EventKind, Status } from "./types";

/**
 * Demo pública (demo.html): una oficina con agentes de ejemplo que repite un
 * guion corto, incluida una tarea que Claude le pasa a Codex. No se conecta a
 * nada real y no usa nombres ni rutas de nadie.
 */

const KIND: Record<Status, EventKind> = {
  thinking: "start", working: "tool", waiting: "waiting", done: "done", error: "error", idle: "idle",
};

const SEEDS: [string, string, Status, string | null][] = [
  ["claude-code", "atlas", "working", "Bash npm test"],
  ["opencode", "faro", "thinking", "Revisa la estructura"],
  ["claude-code", "orbita", "waiting", "Pide permiso para correr las pruebas"],
  ["claude-code", "prisma", "done", null],
  ["opencode", "nexo", "error", "Falló una comprobación"],
  ["claude-code", "pixel", "idle", null],
];

const STATUS_TEXT: Record<Status, string> = {
  working: "Trabajando", thinking: "Pensando", waiting: "Te espera", done: "Terminó", error: "Error", idle: "En pausa",
};

const agents = new Map<string, Agent>();

function set(id: string, status: Status, detail: string | null = null) {
  const a = agents.get(id);
  if (!a) return;
  const now = Date.now();
  const ev = { agentId: id, source: a.source, label: a.label, kind: KIND[status], detail, ts: now };
  const next: Agent = { ...a, status, detail, updatedAt: now, history: [...a.history, ev].slice(-30) };
  agents.set(id, next);
  store.upsert(next);
}

function seed() {
  const now = Date.now();
  SEEDS.forEach(([source, label, status, detail], i) => {
    const id = `demo:${i}`;
    const a: Agent = {
      id, source, label, status, detail, cwd: `~/proyectos/${label}`,
      startedAt: now - (i + 1) * 4 * 60_000, updatedAt: now - (status === "idle" ? 90_000 : 5_000),
      history: [
        { agentId: id, source, label, kind: "start", detail: "Revisar el proyecto de ejemplo", ts: now - 60_000 },
        { agentId: id, source, label, kind: "tool", detail: "Read README.md", ts: now - 40_000 },
      ],
    };
    agents.set(id, a);
    store.upsert(a, true);
  });
}

/** Un ciclo del guion; al terminar vuelve a empezar. */
function cycle() {
  const at = (s: number, fn: () => void) => setTimeout(fn, s * 1000);
  const helper = "dl:codex";

  // Atlas le pasa a Codex la escritura de tests.
  at(2, () => set("demo:0", "working", "Delega a Codex: escribir tests de la API"));
  at(3, () => {
    const now = Date.now();
    const h: Agent = {
      id: helper, source: "codex", label: "atlas", status: "thinking", detail: "De Claude: escribir tests de la API",
      cwd: "~/proyectos/atlas", startedAt: now, updatedAt: now, history: [],
    };
    agents.set(helper, h);
    store.upsert(h);
  });
  at(3.4, () => store.delegate({ phase: "sent", from: "claude-code", to: helper, cwd: "~/proyectos/atlas", task: "tests" }));
  at(7, () => set(helper, "working", "Edit api.test.ts"));
  at(10, () => set(helper, "working", "Bash npm test"));
  at(13, () => set(helper, "done", "Listo: 6 tests nuevos"));
  at(13.2, () => store.delegate({ phase: "returned", from: "claude-code", to: helper, cwd: "~/proyectos/atlas", task: "tests" }));
  at(14.5, () => set("demo:0", "done"));

  // El resto de la oficina también se mueve.
  at(4, () => set("demo:1", "working", "Edit router.ts"));
  at(6, () => set("demo:2", "working", "Bash npm test"));
  at(9, () => set("demo:4", "thinking", "Reintenta la comprobación"));
  at(11, () => set("demo:1", "done"));
  at(12, () => set("demo:4", "working", "Edit config.ts"));
  at(16, () => set("demo:2", "done"));
  at(17, () => set("demo:4", "done"));
  at(18, () => set("demo:5", "thinking", "Nueva tarea"));
  at(21, () => set("demo:5", "working", "Grep TODO"));

  // Codex se va por la puerta y la oficina vuelve al principio.
  at(24, () => {
    agents.delete(helper);
    store.remove(helper);
  });
  at(30, () => {
    SEEDS.forEach(([, , status, detail], i) => set(`demo:${i}`, status, detail));
    cycle();
  });
}

/** Lista de agentes debajo de la oficina: cómoda para tocar en el celular. */
function roster() {
  const nav = document.getElementById("roster");
  if (!nav) return;
  const buttons = new Map<string, HTMLButtonElement>();
  store.subscribe((change) => {
    if (change.type === "select") {
      buttons.forEach((b, id) => b.setAttribute("aria-pressed", String(id === change.id)));
    } else if (change.type === "remove") {
      buttons.get(change.id)?.remove();
      buttons.delete(change.id);
    } else if (change.type === "update") {
      const a = change.agent;
      let b = buttons.get(a.id);
      if (!b) {
        b = document.createElement("button");
        b.type = "button";
        b.innerHTML = '<span class="status-dot" aria-hidden="true"></span><span class="agent-label"></span><small></small>';
        b.addEventListener("click", () => store.select(store.selected === a.id ? null : a.id));
        buttons.set(a.id, b);
        nav.appendChild(b);
      }
      b.dataset.status = a.status;
      b.dataset.source = a.source;
      b.querySelector(".agent-label")!.textContent = a.source === "codex" ? `${a.label} · Codex` : a.label;
      b.querySelector("small")!.textContent = STATUS_TEXT[a.status];
      b.setAttribute("aria-pressed", String(store.selected === a.id));
    }
  });
}

export function startShowcase() {
  roster();
  seed();
  cycle();
  document.getElementById("replay")?.addEventListener("click", () => location.reload());
}
