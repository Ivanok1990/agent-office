// Debe coincidir con `Agent` y `AgentEvent` en src-tauri/src/state.rs y events.rs.

export type Status = "idle" | "thinking" | "working" | "waiting" | "done" | "error";

export type EventKind = "start" | "tool" | "waiting" | "idle" | "done" | "error" | "ended";

export interface AgentEvent {
  agentId: string;
  source: string;
  label: string;
  kind: EventKind;
  detail: string | null;
  ts: number;
}

export interface Agent {
  id: string;
  source: string;
  label: string;
  status: Status;
  detail: string | null;
  cwd: string | null;
  startedAt: number;
  updatedAt: number;
  history: AgentEvent[];
}

/** Debe coincidir con `Delegation` en src-tauri/src/events.rs. */
export interface Delegation {
  /** sent: la tarea va al ayudante. returned: vuelve la respuesta. */
  phase: "sent" | "returned";
  /** Fuente de quien delega, p. ej. "claude-code". */
  from: string;
  /** Id del agente ayudante. */
  to: string;
  cwd: string | null;
  task: string;
}

export interface Attention {
  agentId: string;
  label: string;
  kind: "waiting" | "error" | "done";
}
