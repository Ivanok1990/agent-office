/**
 * Plugin de OpenCode para Agent Office.
 *
 * Instalación: copiá este archivo a ~/.config/opencode/plugin/ (global)
 * o a .opencode/plugin/ dentro de un proyecto. Funciona igual en macOS y Windows.
 *
 * Traduce los eventos de OpenCode al formato común de la app y los manda
 * al servidor local. Si la app está cerrada, no hace nada.
 *
 * Revisá los nombres de eventos contra la versión de OpenCode que tengas:
 * https://opencode.ai/docs/plugins/
 */
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

type Kind = "start" | "tool" | "waiting" | "idle" | "done" | "error" | "ended";

interface OfficeEvent {
  agentId: string;
  kind: Kind;
  detail?: string;
  cwd?: string;
}

async function readEndpoint(): Promise<{ port: number; token: string } | null> {
  try {
    const text = await readFile(join(homedir(), ".agent-office", "endpoint"), "utf8");
    const values = Object.fromEntries(
      text
        .split(/\r?\n/)
        .map((l) => l.split("="))
        .filter((p) => p.length === 2)
        .map(([k, v]) => [k.trim(), v.trim()]),
    );
    const port = Number(values.port);
    return port && values.token ? { port, token: values.token } : null;
  } catch {
    return null; // la app no está abierta
  }
}

async function send(ev: OfficeEvent): Promise<void> {
  const ep = await readEndpoint();
  if (!ep) return;
  try {
    await fetch(`http://127.0.0.1:${ep.port}/event`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ep.token}`,
        "X-Agent-Source": "opencode",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(ev),
      signal: AbortSignal.timeout(300),
    });
  } catch {
    // Nunca interrumpimos a OpenCode por un fallo de la oficina.
  }
}

const id = (sessionID: string) => `oc:${sessionID}`;

/** "edit main.ts", "bash npm test"... igual que con Claude Code. */
function describe(tool: string, args?: Record<string, unknown>): string {
  const str = (k: string) => (typeof args?.[k] === "string" ? (args[k] as string) : undefined);
  const path = str("filePath") ?? str("path");
  const target =
    (path && path.split(/[\\/]/).filter(Boolean).pop()) ??
    str("command")?.split("\n")[0] ??
    str("pattern") ??
    str("url") ??
    str("description");
  return target ? `${tool} ${target}` : tool;
}

// Mapeo de eventos de OpenCode -> tipo común.
const EVENT_MAP: Record<string, Kind> = {
  "session.created": "idle",
  "session.idle": "done",
  "session.error": "error",
  "session.deleted": "ended",
  "permission.updated": "waiting",
  "message.updated": "start",
};

export const AgentOffice = async ({ directory }: { directory: string }) => {
  return {
    event: async ({ event }: { event: { type: string; properties?: any } }) => {
      const kind = EVENT_MAP[event.type];
      if (!kind) return;
      const props = event.properties ?? {};
      const sessionID: string | undefined =
        props.sessionID ?? props.info?.sessionID ?? props.info?.id;
      if (!sessionID) return;
      // message.updated se dispara también para mensajes del asistente;
      // solo nos interesa cuando el usuario manda algo nuevo.
      if (event.type === "message.updated" && props.info?.role !== "user") return;
      await send({ agentId: id(sessionID), kind, cwd: directory });
    },

    "tool.execute.before": async (
      input: { tool: string; sessionID: string },
      output?: { args?: Record<string, unknown> },
    ) => {
      await send({
        agentId: id(input.sessionID),
        kind: "tool",
        detail: describe(input.tool, output?.args),
        cwd: directory,
      });
    },

    "tool.execute.after": async (input: { tool: string; sessionID: string }) => {
      await send({ agentId: id(input.sessionID), kind: "start", cwd: directory });
    },
  };
};
