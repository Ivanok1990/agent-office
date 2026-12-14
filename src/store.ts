import type { Agent, Delegation } from "./types";

export type Change =
  | { type: "update"; agent: Agent; initial: boolean }
  | { type: "remove"; id: string }
  | { type: "select"; id: string | null }
  | { type: "delegation"; delegation: Delegation };

type Listener = (change: Change) => void;

/**
 * Estado de los agentes del lado del frontend.
 * Desacopla Tauri de Phaser y del panel: los eventos pueden llegar antes
 * de que la escena exista, y cada vista dibuja lo que haya cuando se crea.
 */
class AgentStore {
  private agents = new Map<string, Agent>();
  private listeners = new Set<Listener>();
  selected: string | null = null;

  all(): Agent[] {
    return [...this.agents.values()];
  }

  get(id: string | null): Agent | undefined {
    return id ? this.agents.get(id) : undefined;
  }

  /** initial = viene del estado inicial (ya estaba en la oficina al abrir la app). */
  upsert(agent: Agent, initial = false) {
    this.agents.set(agent.id, agent);
    this.emit({ type: "update", agent, initial });
  }

  remove(id: string) {
    if (!this.agents.delete(id)) return;
    this.emit({ type: "remove", id });
    if (this.selected === id) this.select(null);
  }

  select(id: string | null) {
    if (this.selected === id) return;
    this.selected = id;
    this.emit({ type: "select", id });
  }

  /** Un agente le pasó una tarea a otro, o le devolvió la respuesta. */
  delegate(delegation: Delegation) {
    this.emit({ type: "delegation", delegation });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: Change) {
    this.listeners.forEach((l) => l(change));
  }
}

export const store = new AgentStore();
