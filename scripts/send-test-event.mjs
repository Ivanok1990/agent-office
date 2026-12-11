// Manda eventos falsos de Claude Code a la app que está corriendo.
// Uso: npm run test:event
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const text = readFileSync(join(homedir(), ".agent-office", "endpoint"), "utf8");
const ep = Object.fromEntries(text.trim().split(/\r?\n/).map((l) => l.split("=")));

const session = "prueba-" + Math.floor(Math.random() * 1000);
const steps = [
  { hook_event_name: "UserPromptSubmit" },
  { hook_event_name: "PreToolUse", tool_name: "Read" },
  { hook_event_name: "PreToolUse", tool_name: "Bash" },
  { hook_event_name: "Notification", message: "Necesita permiso" },
  { hook_event_name: "PreToolUse", tool_name: "Edit" },
  { hook_event_name: "Stop" },
];

for (const step of steps) {
  const body = { session_id: session, cwd: process.cwd(), ...step };
  const res = await fetch(`http://127.0.0.1:${ep.port}/event`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ep.token}`,
      "X-Agent-Source": "claude-code",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  console.log(step.hook_event_name, step.tool_name ?? "", "->", res.status);
  await new Promise((r) => setTimeout(r, 1500));
}
