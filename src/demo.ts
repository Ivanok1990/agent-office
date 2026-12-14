import { play } from "./sound";
import { store } from "./store";
import type { Agent, EventKind, Status } from "./types";

/**
 * Agentes falsos para diseñar la oficina en el navegador sin Tauri.
 * ?static        estados fijos (para capturas)
 * ?select=N      abre el panel del agente N
 */
export function startDemo() {
  const params = new URLSearchParams(location.search);
  const tools = ["Bash npm test", "Edit main.rs", "Read README.md", "Grep TODO", "WebFetch docs.claude.com", "Write sprites.ts"];
  const seeds: [string, string, Status][] = [
    ["claude-code", "colibrisearcher", "working"],
    ["opencode", "mi-ruta", "thinking"],
    ["claude-code", "portfolio-v2", "waiting"],
    ["claude-code", "agent-office", "done"],
    ["opencode", "nica-arcade", "error"],
    ["claude-code", "turing-machine", "idle"],
  ];
  const kindOf: Record<Status, EventKind> = {
    thinking: "start", working: "tool", waiting: "waiting", done: "done", error: "error", idle: "idle",
  };
  const now = Date.now();
  const agents: Agent[] = seeds.map(([source, label, status], i) => ({
    id: `demo:${i}`,
    source,
    label,
    status,
    detail: status === "working" ? tools[0] : status === "waiting" ? "Claude needs your permission to use Bash" : null,
    cwd: `/Users/omar/Documents/${label}`,
    startedAt: now - (i + 1) * 7 * 60_000,
    updatedAt: now - (status === "idle" ? 120_000 : 5_000),
    history: tools.slice(0, 4).map((t, j) => ({
      agentId: `demo:${i}`, source, label, kind: "tool" as EventKind, detail: t, ts: now - (4 - j) * 40_000,
    })),
  }));
  agents.forEach((a) => store.upsert(a, true));
  if (params.has("select")) store.select(`demo:${params.get("select")}`);
  if (params.has("static")) return;

  // ?scenario: guion fijo para probar descanso, regreso y salida.
  if (params.has("scenario")) {
    const set = (i: number, status: Status, detail: string | null = null) => {
      const a = agents[i];
      store.upsert({ ...a, status, detail, updatedAt: Date.now() });
    };
    setTimeout(() => set(0, "done"), 500); // termina → confeti → descanso
    setTimeout(() => store.remove(agents[5].id), 1000); // se va por la puerta
    setTimeout(() => set(0, "working", "Edit main.ts"), 9000); // vuelve a su escritorio
    return;
  }

  // ?delegation: Claude le pasa una tarea a Codex, Codex trabaja y devuelve la respuesta.
  if (params.has("delegation")) {
    const claude = agents[0];
    const cwd = claude.cwd;
    const helper: Agent = {
      id: "dl:demo", source: "codex", label: claude.label, status: "thinking",
      detail: "De Claude: escribí tests para state.rs", cwd, startedAt: Date.now(), updatedAt: Date.now(), history: [],
    };
    store.upsert({ ...claude, status: "working", detail: "Delega a Codex: escribí tests para state.rs" });
    store.remove(agents[5].id); // libera un escritorio
    const at = (ms: number, fn: () => void) => setTimeout(fn, ms);
    at(1500, () => store.upsert({ ...helper }));
    at(1800, () => store.delegate({ phase: "sent", from: "claude-code", to: helper.id, cwd, task: "tests" }));
    at(4500, () => store.upsert({ ...helper, status: "working", detail: "Bash cargo test", updatedAt: Date.now() }));
    at(8000, () => store.upsert({ ...helper, status: "done", detail: "Listo", updatedAt: Date.now() }));
    at(8200, () => store.delegate({ phase: "returned", from: "claude-code", to: helper.id, cwd, task: "tests" }));
    at(9500, () => store.upsert({ ...claude, status: "done", detail: null, updatedAt: Date.now() }));
    at(14000, () => store.remove(helper.id));
    return;
  }

  const statuses: Status[] = ["thinking", "working", "working", "waiting", "done", "idle", "error"];
  let next = agents.length;
  setInterval(() => {
    const roll = Math.random();
    if (roll < 0.08 && store.all().length < 8) {
      // Llega un agente nuevo por la puerta.
      const a: Agent = {
        id: `demo:${next}`, source: Math.random() < 0.5 ? "claude-code" : "opencode", label: `proyecto-${next++}`,
        status: "thinking", detail: null, cwd: null, startedAt: Date.now(), updatedAt: Date.now(), history: [],
      };
      agents.push(a);
      store.upsert(a);
      return;
    }
    if (roll < 0.12 && agents.length > 3) {
      // Alguien cierra la sesión y se va.
      const [gone] = agents.splice(Math.floor(Math.random() * agents.length), 1);
      store.remove(gone.id);
      return;
    }
    const a = agents[Math.floor(Math.random() * agents.length)];
    const prev = a.status;
    a.status = statuses[Math.floor(Math.random() * statuses.length)];
    a.detail = a.status === "working" ? tools[Math.floor(Math.random() * tools.length)] : null;
    a.updatedAt = Date.now();
    a.history = [...a.history, { agentId: a.id, source: a.source, label: a.label, kind: kindOf[a.status], detail: a.detail, ts: a.updatedAt }].slice(-30);
    store.upsert({ ...a });
    if (prev !== a.status && (a.status === "waiting" || a.status === "error" || a.status === "done")) play(a.status);
  }, 1800);
}
