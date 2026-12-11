use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

use crate::events::{AgentEvent, EventKind};

/// Cuántos eventos guardamos por agente. Mantenerlo bajo cuida la RAM.
const MAX_HISTORY: usize = 30;
/// Cuántos agentes como máximo (uno por escritorio).
const MAX_AGENTS: usize = 8;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Status {
    Idle,
    Thinking,
    Working,
    Waiting,
    Done,
    Error,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub source: String,
    pub label: String,
    pub status: Status,
    pub detail: Option<String>,
    pub cwd: Option<String>,
    pub started_at: u64,
    pub updated_at: u64,
    pub history: VecDeque<AgentEvent>,
}

#[derive(Default)]
pub struct Office {
    agents: Mutex<HashMap<String, Agent>>,
}

pub enum Change {
    Updated { agent: Agent, prev: Option<Status> },
    Removed(Agent),
    Ignored,
}

/// Resumen para la bandeja del sistema y el badge.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Counts {
    pub total: usize,
    pub busy: usize,
    pub waiting: usize,
    pub error: usize,
}

impl Office {
    pub fn snapshot(&self) -> Vec<Agent> {
        let agents = self.agents.lock().unwrap();
        let mut list: Vec<Agent> = agents.values().cloned().collect();
        list.sort_by(|a, b| a.started_at.cmp(&b.started_at));
        list
    }

    pub fn get(&self, id: &str) -> Option<Agent> {
        self.agents.lock().unwrap().get(id).cloned()
    }

    pub fn counts(&self) -> Counts {
        let agents = self.agents.lock().unwrap();
        let mut c = Counts { total: agents.len(), ..Default::default() };
        for a in agents.values() {
            match a.status {
                Status::Thinking | Status::Working => c.busy += 1,
                Status::Waiting => c.waiting += 1,
                Status::Error => c.error += 1,
                _ => {}
            }
        }
        c
    }

    pub fn apply(&self, ev: AgentEvent) -> Change {
        let mut agents = self.agents.lock().unwrap();

        if ev.kind == EventKind::Ended {
            return match agents.remove(&ev.agent_id) {
                Some(a) => Change::Removed(a),
                None => Change::Ignored,
            };
        }

        if !agents.contains_key(&ev.agent_id) && agents.len() >= MAX_AGENTS {
            // Oficina llena: sacamos al agente que lleva más tiempo sin actividad.
            if let Some(oldest) = agents
                .values()
                .min_by_key(|a| a.updated_at)
                .map(|a| a.id.clone())
            {
                agents.remove(&oldest);
            }
        }

        let is_new = !agents.contains_key(&ev.agent_id);
        let agent = agents.entry(ev.agent_id.clone()).or_insert_with(|| Agent {
            id: ev.agent_id.clone(),
            source: ev.source.clone(),
            label: ev.label.clone(),
            status: Status::Idle,
            detail: None,
            cwd: None,
            started_at: ev.ts,
            updated_at: ev.ts,
            history: VecDeque::with_capacity(MAX_HISTORY),
        });
        let prev = if is_new { None } else { Some(agent.status) };

        agent.status = match ev.kind {
            EventKind::Start => Status::Thinking,
            EventKind::Tool => Status::Working,
            EventKind::Waiting => Status::Waiting,
            EventKind::Idle => Status::Idle,
            EventKind::Done => Status::Done,
            EventKind::Error => Status::Error,
            EventKind::Ended => unreachable!(),
        };
        agent.detail = ev.detail.clone();
        if ev.cwd.is_some() {
            agent.cwd = ev.cwd.clone();
        }
        agent.updated_at = ev.ts;
        if agent.history.len() == MAX_HISTORY {
            agent.history.pop_front();
        }
        agent.history.push_back(ev);

        Change::Updated { agent: agent.clone(), prev }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::parse;

    fn ev(session: &str, hook: &str) -> AgentEvent {
        parse(
            "claude-code",
            &format!(r#"{{"session_id":"{session}","hook_event_name":"{hook}","cwd":"/p/x","tool_name":"Bash"}}"#),
        )
        .unwrap()
    }

    #[test]
    fn transitions_and_counts() {
        let office = Office::default();
        match office.apply(ev("a", "UserPromptSubmit")) {
            Change::Updated { prev, agent } => {
                assert_eq!(prev, None);
                assert_eq!(agent.status, Status::Thinking);
                assert_eq!(agent.cwd.as_deref(), Some("/p/x"));
            }
            _ => panic!(),
        }
        office.apply(ev("b", "Notification"));
        let c = office.counts();
        assert_eq!((c.total, c.busy, c.waiting), (2, 1, 1));

        match office.apply(ev("a", "PreToolUse")) {
            Change::Updated { prev, .. } => assert_eq!(prev, Some(Status::Thinking)),
            _ => panic!(),
        }
        assert!(matches!(office.apply(ev("a", "SessionEnd")), Change::Removed(_)));
        assert_eq!(office.counts().total, 1);
    }

    #[test]
    fn history_is_capped() {
        let office = Office::default();
        for _ in 0..100 {
            office.apply(ev("a", "PreToolUse"));
        }
        assert_eq!(office.get("cc:a").unwrap().history.len(), MAX_HISTORY);
    }

    #[test]
    fn office_never_exceeds_desks() {
        let office = Office::default();
        for i in 0..20 {
            office.apply(ev(&format!("s{i}"), "SessionStart"));
        }
        assert_eq!(office.counts().total, MAX_AGENTS);
    }
}
