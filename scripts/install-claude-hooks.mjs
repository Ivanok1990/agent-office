// Agrega los hooks de Agent Office a ~/.claude/settings.json.
// - Hace un respaldo antes de escribir.
// - Conserva todo lo que ya tengas (otros hooks, permisos, etc.).
// - Si lo corrés dos veces no duplica nada.
// Uso: npm run hooks:install        (o npm run hooks:uninstall para quitarlos)
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const uninstall = process.argv.includes("--uninstall");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const exe = platform() === "win32" ? "agent-office-hook.exe" : "agent-office-hook";
const hookPath = join(root, "hook", "target", "release", exe);
const MARK = "agent-office-hook";

if (!uninstall && !existsSync(hookPath)) {
  console.error(`No encontré el helper en:\n  ${hookPath}\nCorré primero: npm run build:hook`);
  process.exit(1);
}

const dir = join(homedir(), ".claude");
const file = join(dir, "settings.json");
mkdirSync(dir, { recursive: true });

let settings = {};
if (existsSync(file)) {
  const text = readFileSync(file, "utf8");
  try {
    settings = text.trim() ? JSON.parse(text) : {};
  } catch (err) {
    console.error(`${file} no es JSON válido, no lo toco.\n${err.message}`);
    process.exit(1);
  }
  const backup = `${file}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  copyFileSync(file, backup);
  console.log(`Respaldo: ${backup}`);
}

// Comillas por si la ruta tiene espacios.
const command = `"${hookPath}" claude-code`;
const EVENTS = {
  SessionStart: null,
  UserPromptSubmit: null,
  PreToolUse: "*",
  PostToolUse: "*",
  Notification: null,
  Stop: null,
  SessionEnd: null,
};

const isOurs = (h) => typeof h?.command === "string" && h.command.includes(MARK);

settings.hooks ??= {};
for (const [event, matcher] of Object.entries(EVENTS)) {
  // Quitamos cualquier versión anterior nuestra (por si cambió la ruta).
  const groups = (settings.hooks[event] ?? [])
    .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length > 0);

  if (!uninstall) {
    const group = { hooks: [{ type: "command", command }] };
    if (matcher) group.matcher = matcher;
    groups.push(group);
  }

  if (groups.length) settings.hooks[event] = groups;
  else delete settings.hooks[event];
}
if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
console.log(
  uninstall
    ? `Hooks de Agent Office quitados de ${file}`
    : `Hooks de Agent Office instalados en ${file}\nAbrí una sesión nueva de Claude Code para que los cargue.`,
);
