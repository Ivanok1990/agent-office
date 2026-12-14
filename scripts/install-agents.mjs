// Conecta Claude Code y Codex (ChatGPT) para que se deleguen tareas.
// Registra el servidor MCP de Agent Office en los dos:
//   - Claude Code: `claude mcp add -s user agent-office ...` (le da la herramienta "delegar a Codex")
//   - Codex: bloque [mcp_servers.agent-office] en ~/.codex/config.toml (le da "delegar a Claude")
// Hace un respaldo de config.toml antes de tocarlo y se puede correr varias veces.
//
// Uso: npm run agents:install      (o npm run agents:uninstall)
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const uninstall = process.argv.includes("--uninstall");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const server = join(root, "mcp", "agent-office-mcp.mjs");
// Ruta absoluta: Codex no siempre hereda el PATH de tu terminal. Con fnm usamos el
// alias "default", que sigue funcionando cuando actualizás Node.
const fnmDefault = join(homedir(), ".local", "share", "fnm", "aliases", "default", "bin", "node");
const node = process.execPath.includes("fnm") && existsSync(fnmDefault) ? fnmDefault : process.execPath;
const NAME = "agent-office";
const win = platform() === "win32";

/** Busca un comando en el PATH y luego en lugares conocidos. */
function find(cmd, extra = []) {
  const r = spawnSync(win ? "where" : "which", [cmd], { encoding: "utf8" });
  const hit = r.status === 0 ? r.stdout.split(/\r?\n/).find(Boolean)?.trim() : null;
  return hit || extra.find((p) => existsSync(p)) || null;
}

const claudeBin = find("claude", [join(homedir(), ".local", "bin", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"]);
const codexBin = find("codex", [
  "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex", // viene con la app de ChatGPT
  "/Applications/Codex.app/Contents/Resources/codex",
  "/opt/homebrew/bin/codex",
  "/usr/local/bin/codex",
]);

const ok = (m) => console.log(`✓ ${m}`);
const warn = (m) => console.log(`! ${m}`);

// ---- Claude Code ------------------------------------------------------------

function claude() {
  if (!claudeBin) return warn("No encontré Claude Code (comando `claude`). Instalalo y volvé a correr esto.");
  const run = (args) => spawnSync(claudeBin, args, { encoding: "utf8", shell: win });
  run(["mcp", "remove", "-s", "user", NAME]); // por si ya estaba
  if (uninstall) return ok("Claude Code: servidor quitado.");
  if (!codexBin) warn("Claude Code: no encontré Codex; la herramienta va a avisar hasta que lo instales.");
  const env = codexBin ? ["-e", `AGENT_OFFICE_CODEX_BIN=${codexBin}`] : [];
  // El nombre va antes de -e: -e acepta varios valores y se "comería" el nombre.
  const r = run(["mcp", "add", NAME, "-s", "user", ...env, "--", node, server, "--as", "claude"]);
  if (r.status !== 0) return warn(`Claude Code: no se pudo agregar.\n${r.stderr || r.stdout}`);
  ok("Claude Code: ahora puede delegar tareas a Codex (herramienta delegar_tarea).");
}

// ---- Codex ------------------------------------------------------------------

const codexDir = process.env.CODEX_HOME || join(homedir(), ".codex");
const codexConfig = join(codexDir, "config.toml");

const COMMENT = "# Agent Office: deja que Codex le delegue tareas a Claude Code.";

/** Quita [mcp_servers.agent-office] y sus subtablas (p. ej. .env) del TOML. */
function stripBlock(text) {
  const out = [];
  let skipping = false;
  for (const line of text.split(/\r?\n/)) {
    const header = line.match(/^\s*\[\s*([^\]]+?)\s*\]\s*(#.*)?$/);
    if (header) {
      const key = header[1].replace(/["']/g, "");
      skipping = key === `mcp_servers.${NAME}` || key.startsWith(`mcp_servers.${NAME}.`);
    }
    if (!skipping && !line.startsWith(COMMENT)) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}$/, "\n\n");
}

function codex() {
  if (!codexBin && !existsSync(codexConfig)) {
    return warn("No encontré Codex. Instalá la app de ChatGPT o `npm i -g @openai/codex`, iniciá sesión y volvé a correr esto.");
  }
  mkdirSync(codexDir, { recursive: true });
  const before = existsSync(codexConfig) ? readFileSync(codexConfig, "utf8") : "";
  let text = stripBlock(before).trimEnd();

  if (!uninstall) {
    const s = (v) => JSON.stringify(v); // un string JSON es un string TOML válido
    text += `

${COMMENT}
[mcp_servers.${NAME}]
command = ${s(node)}
args = [${s(server)}, "--as", "codex"]
# Una tarea delegada puede tardar varios minutos.
tool_timeout_sec = 1800
# Codex te pide permiso cada vez que quiere delegar.
default_tools_approval_mode = "prompt"
`;
    if (claudeBin) text += `\n[mcp_servers.${NAME}.env]\nAGENT_OFFICE_CLAUDE_BIN = ${s(claudeBin)}\n`;
  }
  text = text.trimEnd() + "\n";
  if (text === before) return ok(`Codex: ${uninstall ? "no había nada que quitar" : "ya estaba configurado"}.`);

  // El respaldo guarda tu configuración original: no lo pisamos en corridas siguientes.
  const backup = `${codexConfig}.agent-office.bak`;
  if (before && !existsSync(backup)) copyFileSync(codexConfig, backup);
  writeFileSync(codexConfig, text);

  // Comprobamos que Codex sigue leyendo su configuración.
  if (codexBin) {
    try {
      execFileSync(codexBin, ["mcp", "list"], { stdio: "pipe", shell: win });
    } catch (e) {
      if (before) writeFileSync(codexConfig, before);
      return warn(`Codex rechazó la configuración y la dejé como estaba:\n${e.stderr || e.message}`);
    }
  }
  ok(uninstall ? "Codex: servidor quitado." : "Codex: ahora puede delegar tareas a Claude Code (herramienta delegar_tarea).");
  if (existsSync(backup)) console.log(`  Respaldo de tu configuración original: ${backup}`);
}

claude();
codex();
if (!uninstall) {
  console.log(`
Listo. Abrí una sesión nueva de cada uno y pedile, por ejemplo:
  En Claude Code: "pedile a Codex que revise este cambio"
  En Codex:       "delegale a Claude que escriba los tests"
Cada agente te pide permiso antes de delegar. Con Agent Office abierta vas a ver el sobre viajar.`);
}
