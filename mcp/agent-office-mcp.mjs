#!/usr/bin/env node
// Servidor MCP de Agent Office: deja que Claude Code y Codex (ChatGPT) se
// deleguen tareas entre ellos, cada uno usando su propia suscripción.
//
//   node agent-office-mcp.mjs --as claude   (lo carga Claude Code: delega a Codex)
//   node agent-office-mcp.mjs --as codex    (lo carga Codex: delega a Claude Code)
//
// Sin dependencias: habla MCP (JSON-RPC por stdin/stdout, un mensaje por línea).
// Regla de oro: stdout es solo para el protocolo; los logs van a stderr.
//
// La instalación la hace `npm run agents:install`.

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";

// ---- Configuración ---------------------------------------------------------

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const ME = arg("--as") === "codex" ? "codex" : "claude";
const PEER = ME === "claude" ? "codex" : "claude";
const NAME = { claude: "Claude (Claude Code)", codex: "Codex (ChatGPT)" };

/** Si este servidor corre dentro de un agente que ya es un ayudante, no ofrece delegar: evita bucles. */
const DEPTH = Number(process.env.AGENT_OFFICE_DEPTH || 0);
/** Cuánto puede tardar una tarea delegada antes de cortarla. */
const TIMEOUT_MS = Number(process.env.AGENT_OFFICE_TIMEOUT_MIN || 25) * 60_000;
/** Ayudantes trabajando al mismo tiempo desde este agente. */
const MAX_PARALLEL = 2;
/** Cuánto se queda el ayudante en la oficina después de terminar. */
const LINGER_MS = 20_000;

const BIN = {
  claude: process.env.AGENT_OFFICE_CLAUDE_BIN || "claude",
  codex: process.env.AGENT_OFFICE_CODEX_BIN || "codex",
};

const log = (...a) => console.error("[agent-office-mcp]", ...a);

// ---- Avisos a la oficina (opcional: si la app está cerrada no pasa nada) --

function readEndpoint() {
  try {
    const text = readFileSync(join(homedir(), ".agent-office", "endpoint"), "utf8");
    const v = Object.fromEntries(text.split(/\r?\n/).map((l) => l.split("=").map((s) => s.trim())));
    return v.port && v.token ? { port: v.port, token: v.token } : null;
  } catch {
    return null;
  }
}

async function post(path, source, body) {
  const ep = readEndpoint();
  if (!ep) return;
  try {
    await fetch(`http://127.0.0.1:${ep.port}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ep.token}`,
        "X-Agent-Source": source,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(500),
    });
  } catch {
    // La oficina es solo una vista: nunca frena la tarea.
  }
}

const SOURCE = { claude: "claude-code", codex: "codex" };
const office = (agentId, kind, detail, cwd, helper) =>
  post("/event", SOURCE[helper], { agentId, kind, detail, cwd, label: `${basename(cwd)}` });
const delegation = (phase, helperId, cwd, task) =>
  post("/delegation", SOURCE[ME], { phase, from: SOURCE[ME], to: helperId, cwd, task });

// ---- Utilidades ------------------------------------------------------------

const short = (s, max = 70) => {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
};
const fileName = (p) => (p ? basename(String(p)) : "");

/** "/bin/zsh -lc 'npm test'" -> "npm test" */
const cleanCommand = (c) => {
  const s = Array.isArray(c) ? c.join(" ") : String(c ?? "");
  const m = s.match(/^\S+\s+-l?c\s+(['"])([\s\S]*)\1$/);
  return (m ? m[2] : s).split("\n")[0];
};

function buildPrompt({ tarea, contexto, modo, cwd }) {
  return [
    `Te escribe ${NAME[ME]}, otro agente de código que trabaja con el mismo usuario. Te delega una tarea.`,
    `Carpeta del proyecto: ${cwd}`,
    modo === "editar"
      ? "Permiso: podés crear y modificar archivos dentro de esa carpeta."
      : "Permiso: SOLO LECTURA. No modifiques ningún archivo; investigá y respondé.",
    "",
    "## Tarea",
    tarea.trim(),
    ...(contexto?.trim() ? ["", "## Contexto que te comparte", contexto.trim()] : []),
    "",
    "## Al terminar",
    `Respondé con un resumen claro para ${NAME[ME]}: qué hiciste o encontraste, archivos que tocaste, ` +
      "decisiones tomadas y lo que quede pendiente. Tu respuesta final se le entrega tal cual.",
  ].join("\n");
}

// ---- Ejecutar al otro agente ----------------------------------------------

/**
 * Lanza al ayudante sin interfaz, le pasa la tarea por stdin (sin problemas de
 * comillas ni de largo) y va leyendo su salida JSON para mostrarla en la oficina.
 */
function runHelper({ helper, prompt, modo, cwd, sesion, agentId }) {
  const env = { ...process.env, AGENT_OFFICE_DEPTH: String(DEPTH + 1) };
  let args;
  let tmp = null;
  let outFile = null;

  if (helper === "codex") {
    tmp = mkdtempSync(join(tmpdir(), "agent-office-"));
    outFile = join(tmp, "respuesta.txt");
    const common = [
      "--json",
      "--skip-git-repo-check",
      "-o", outFile,
      "-c", `sandbox_mode="${modo === "editar" ? "workspace-write" : "read-only"}"`,
      // El ayudante no carga este servidor: no puede volver a delegar.
      "-c", "mcp_servers.agent-office.enabled=false",
    ];
    args = sesion ? ["exec", "resume", ...common, sesion, "-"] : ["exec", ...common, "-"];
  } else {
    args = [
      "-p",
      "--output-format", "stream-json",
      "--verbose",
      "--permission-mode", modo === "editar" ? "acceptEdits" : "default",
      ...(modo === "editar" ? [] : ["--disallowedTools", "Edit", "Write", "NotebookEdit"]),
      // Sin hooks (la oficina ya lo muestra desde acá) y sin servidores MCP (sin bucles).
      "--settings", JSON.stringify({ disableAllHooks: true }),
      "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: {} }),
      ...(sesion ? ["--resume", sesion] : []),
    ];
  }

  return new Promise((resolve) => {
    const child = spawn(BIN[helper], args, {
      cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      shell: process.platform === "win32", // claude.cmd / codex.cmd en Windows
    });
    const result = { text: "", sesion: sesion || null, error: null, acciones: [] };
    let stderr = "";

    const timer = setTimeout(() => {
      result.error = `Se cortó después de ${TIMEOUT_MS / 60000} minutos.`;
      child.kill();
    }, TIMEOUT_MS);

    const action = (label) => {
      result.acciones.push(label);
      office(agentId, "tool", label, cwd, helper);
    };

    createInterface({ input: child.stdout }).on("line", (line) => {
      let ev;
      try {
        ev = JSON.parse(line);
      } catch {
        return;
      }
      if (helper === "codex") readCodex(ev, result, action);
      else readClaude(ev, result, action);
    });
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));

    child.on("error", (err) => {
      result.error =
        err.code === "ENOENT"
          ? `No encontré el comando de ${NAME[helper]} ("${BIN[helper]}"). Corré "npm run agents:install" en Agent Office.`
          : String(err.message || err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (outFile) {
        try {
          result.text = readFileSync(outFile, "utf8").trim() || result.text;
        } catch {}
        rmSync(tmp, { recursive: true, force: true });
      }
      if (code !== 0 && !result.error) {
        result.error = short(stderr.trim().split("\n").slice(-3).join(" "), 400) || `Salió con código ${code}.`;
      }
      resolve(result);
    });

    child.stdin.end(prompt);
  });
}

function readCodex(ev, result, action) {
  if (ev.type === "thread.started") result.sesion = ev.thread_id;
  if (ev.type === "error") result.error = ev.message;
  if (ev.type === "turn.failed") result.error = ev.error?.message || "Codex no pudo terminar.";
  const item = ev.item;
  if (!item) return;
  if (ev.type === "item.started" && item.type === "command_execution") {
    action(short(`Bash ${cleanCommand(item.command)}`));
  } else if (ev.type === "item.completed" && item.type === "file_change") {
    for (const c of item.changes ?? []) action(short(`Edit ${fileName(c.path)}`));
  } else if (ev.type === "item.started" && item.type === "mcp_tool_call") {
    action(short(`MCP ${item.tool ?? ""}`));
  } else if (ev.type === "item.started" && item.type === "web_search") {
    action(short(`Web ${item.query ?? ""}`));
  } else if (ev.type === "item.completed" && item.type === "agent_message") {
    result.text = item.text ?? result.text;
  }
}

function readClaude(ev, result, action) {
  if (ev.session_id) result.sesion = ev.session_id;
  if (ev.type === "assistant") {
    for (const c of ev.message?.content ?? []) {
      if (c.type !== "tool_use") continue;
      const i = c.input ?? {};
      const target = fileName(i.file_path || i.notebook_path || i.path) || cleanCommand(i.command || "") || i.pattern || i.query || "";
      action(short(`${c.name} ${target}`));
    }
  }
  if (ev.type === "result") {
    result.text = ev.result ?? result.text;
    if (ev.is_error) result.error = ev.result || "Claude no pudo terminar.";
  }
}

// ---- La herramienta --------------------------------------------------------

const TOOL = {
  name: "delegar_tarea",
  title: `Delegar a ${NAME[PEER]}`,
  description:
    `Le pasa una tarea a ${NAME[PEER]}, otro agente de código del mismo usuario que usa su propia suscripción. ` +
    `Úsala para repartir trabajo y ahorrar tokens: por ejemplo, pedir una segunda opinión o revisión de código, ` +
    `escribir tests, investigar una parte del proyecto o implementar algo bien delimitado mientras seguís con otra cosa. ` +
    `${NAME[PEER]} NO ve esta conversación: incluí en "tarea" y "contexto" todo lo que necesite (archivos, decisiones, criterios). ` +
    `Devuelve su respuesta final y un "sesion" para seguir la misma conversación con él. ` +
    `Antes de usarla, contale al usuario qué vas a delegar y por qué.`,
  inputSchema: {
    type: "object",
    properties: {
      tarea: { type: "string", description: "Qué tiene que hacer, concreto y autocontenido." },
      contexto: {
        type: "string",
        description: "Lo que ya sabés y le sirve: archivos relevantes, decisiones, errores, restricciones.",
      },
      modo: {
        type: "string",
        enum: ["solo_lectura", "editar"],
        default: "solo_lectura",
        description: "solo_lectura: investiga y responde. editar: puede modificar archivos del proyecto.",
      },
      carpeta: {
        type: "string",
        description: "Ruta absoluta del proyecto. Si falta, se usa la carpeta actual.",
      },
      sesion: {
        type: "string",
        description: `Opcional: el "sesion" de una delegación anterior para seguir la misma conversación con ${NAME[PEER]}.`,
      },
    },
    required: ["tarea"],
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
};

let running = 0;

async function delegate(input) {
  const tarea = String(input?.tarea ?? "").trim();
  if (!tarea) return fail("Falta la tarea.");
  const modo = input.modo === "editar" ? "editar" : "solo_lectura";
  const cwd = input.carpeta && isAbsolute(input.carpeta) ? input.carpeta : process.cwd();
  const sesion = input.sesion && /^[\w-]{6,80}$/.test(input.sesion) ? input.sesion : null;
  if (running >= MAX_PARALLEL) return fail(`Ya hay ${MAX_PARALLEL} tareas delegadas en curso. Esperá a que terminen.`);

  running++;
  const agentId = `dl:${randomUUID().slice(0, 8)}`;
  const intro = short(`De ${ME === "claude" ? "Claude" : "Codex"}: ${tarea}`);
  await office(agentId, "start", intro, cwd, PEER);
  await delegation("sent", agentId, cwd, short(tarea, 120));

  const started = Date.now();
  let r;
  try {
    r = await runHelper({ helper: PEER, prompt: buildPrompt({ tarea, contexto: input.contexto, modo, cwd }), modo, cwd, sesion, agentId });
  } finally {
    running--;
  }
  const secs = Math.round((Date.now() - started) / 1000);

  await office(agentId, r.error ? "error" : "done", r.error ? short(r.error) : "Listo", cwd, PEER);
  await delegation("returned", agentId, cwd, short(tarea, 120));
  setTimeout(() => office(agentId, "ended", null, cwd, PEER), LINGER_MS).unref?.();

  const lines = [
    `## Respuesta de ${NAME[PEER]}`,
    r.text || "(sin respuesta)",
    "",
    "---",
    `modo: ${modo} · carpeta: ${cwd} · tardó ${secs}s` + (r.sesion ? ` · sesion: ${r.sesion}` : ""),
  ];
  if (r.acciones.length) lines.push(`acciones: ${r.acciones.slice(-15).join(" | ")}`);
  if (r.error) lines.unshift(`⚠️ Error: ${r.error}`, "");
  return { content: [{ type: "text", text: lines.join("\n") }], isError: Boolean(r.error && !r.text) };
}

const fail = (text) => ({ content: [{ type: "text", text }], isError: true });

// ---- Protocolo MCP ---------------------------------------------------------

const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");

async function handle(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "agent-office", version: "0.2.0" },
        instructions: DEPTH
          ? undefined
          : `Podés delegar tareas a ${NAME[PEER]} con delegar_tarea para repartir el trabajo entre las dos suscripciones del usuario.`,
      };
    case "ping":
      return {};
    case "tools/list":
      // Un ayudante no puede delegar otra vez.
      return { tools: DEPTH ? [] : [TOOL] };
    case "tools/call":
      if (params?.name !== TOOL.name || DEPTH) return fail(`Herramienta desconocida: ${params?.name}`);
      return delegate(params.arguments ?? {});
    default:
      if (id === undefined) return undefined; // notificación: no se responde
      throw Object.assign(new Error(`Método no soportado: ${method}`), { code: -32601 });
  }
}

createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: "JSON inválido" } });
  }
  try {
    const result = await handle(msg);
    if (msg.id !== undefined && result !== undefined) send({ id: msg.id, result });
  } catch (err) {
    if (msg.id !== undefined) send({ id: msg.id, error: { code: err.code || -32603, message: String(err.message) } });
  }
});

process.stdin.on("end", () => process.exit(0));
log(`listo como ${ME}, delega a ${PEER}${DEPTH ? " (ayudante: sin delegación)" : ""}`);
