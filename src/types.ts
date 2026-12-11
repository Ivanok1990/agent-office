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

export interface Attention {
  agentId: string;
  label: string;
  kind: "waiting" | "error" | "done";
}
