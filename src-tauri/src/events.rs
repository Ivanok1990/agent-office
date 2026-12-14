//! Formato común de eventos. Cada conector (Claude Code, OpenCode, ...)
//! se traduce a `AgentEvent`; el resto de la app solo conoce este tipo.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum EventKind {
    /// El agente recibió una tarea y está pensando.
    Start,
    /// El agente está usando una herramienta (detail = herramienta y objetivo).
    Tool,
    /// Necesita algo del usuario (permiso, respuesta).
    Waiting,
    /// Sin actividad.
    Idle,
    /// Terminó su turno.
    Done,
    Error,
    /// La sesión se cerró: el agente sale de la oficina.
    Ended,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentEvent {
    pub agent_id: String,
    pub source: String,
    pub label: String,
    pub kind: EventKind,
    pub detail: Option<String>,
    #[serde(skip)]
    pub cwd: Option<String>,
    pub ts: u64,
}

/// Evento ya normalizado, como lo envía el plugin de OpenCode
/// (o cualquier conector futuro escrito en TS).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct NormalizedIn {
    agent_id: String,
    kind: EventKind,
    detail: Option<String>,
    cwd: Option<String>,
    label: Option<String>,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Último componente de una ruta, sirva con / o con \.
fn basename(path: &str) -> String {
    path.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .to_string()
}

/// Nombre corto para mostrar: la última carpeta del proyecto.
fn label_from_cwd(cwd: Option<&str>) -> String {
    cwd.map(basename)
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "agente".to_string())
}

fn short(s: &str, max: usize) -> String {
    let s = s.trim();
    if s.chars().count() <= max {
        s.to_string()
    } else {
        let cut: String = s.chars().take(max.saturating_sub(1)).collect();
        format!("{cut}…")
    }
}

fn host(url: &str) -> String {
    url.split("://")
        .nth(1)
        .unwrap_or(url)
        .split(['/', '?', '#'])
        .next()
        .unwrap_or(url)
        .to_string()
}

/// "Edit main.ts", "Bash npm test", "Grep TODO"... a partir de tool_input.
fn describe_tool(tool: &str, input: Option<&Value>) -> String {
    let s = |k: &str| input.and_then(|i| i.get(k)).and_then(Value::as_str);
    // Delegación a Codex desde el servidor MCP de Agent Office.
    if tool.starts_with("mcp__agent-office__delegar") {
        return short(&format!("Delega a Codex: {}", s("tarea").unwrap_or("")), 80);
    }
    let target = s("file_path")
        .or_else(|| s("notebook_path"))
        .or_else(|| s("path"))
        .map(basename)
        .or_else(|| s("command").map(|c| c.lines().next().unwrap_or("").to_string()))
        .or_else(|| s("pattern").map(str::to_string))
        .or_else(|| s("url").map(host))
        .or_else(|| s("query").map(str::to_string))
        .or_else(|| s("description").map(str::to_string));
    match target {
        Some(t) if !t.trim().is_empty() => short(&format!("{tool} {t}"), 80),
        _ => tool.to_string(),
    }
}

/// Traduce el JSON que Claude Code le pasa a un hook por stdin.
/// Docs: https://docs.claude.com/en/docs/claude-code/hooks
pub fn from_claude_code(v: &Value) -> Option<AgentEvent> {
    let session = v.get("session_id")?.as_str()?;
    let hook = v.get("hook_event_name")?.as_str()?;
    let cwd = v.get("cwd").and_then(Value::as_str);
    let tool = v.get("tool_name").and_then(Value::as_str).unwrap_or("Tool");
    let text = |k: &str| v.get(k).and_then(Value::as_str).map(|m| short(m, 80));

    let (kind, detail) = match hook {
        "SessionStart" => (EventKind::Idle, None),
        "UserPromptSubmit" => (EventKind::Start, text("prompt")),
        "PreToolUse" => (EventKind::Tool, Some(describe_tool(tool, v.get("tool_input")))),
        "PostToolUse" => (EventKind::Start, None),
        "Notification" => (EventKind::Waiting, text("message")),
        "Stop" | "SubagentStop" => (EventKind::Done, None),
        "SessionEnd" => (EventKind::Ended, None),
        _ => return None,
    };

    Some(AgentEvent {
        agent_id: format!("cc:{session}"),
        source: "claude-code".into(),
        label: label_from_cwd(cwd),
        kind,
        detail,
        cwd: cwd.map(str::to_string),
        ts: now_ms(),
    })
}

/// Eventos que ya vienen en el formato común.
pub fn from_normalized(source: &str, v: Value) -> Option<AgentEvent> {
    let n: NormalizedIn = serde_json::from_value(v).ok()?;
    Some(AgentEvent {
        agent_id: n.agent_id,
        source: source.to_string(),
        label: n.label.unwrap_or_else(|| label_from_cwd(n.cwd.as_deref())),
        kind: n.kind,
        detail: n.detail.map(|d| short(&d, 80)),
        cwd: n.cwd,
        ts: now_ms(),
    })
}

/// Un agente le pasa una tarea a otro ("sent") o recibe la respuesta ("returned").
/// Solo sirve para animar el sobre en la oficina.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Delegation {
    pub phase: String,
    /// Fuente de quien delega (p. ej. "claude-code").
    pub from: String,
    /// Id del agente ayudante.
    pub to: String,
    #[serde(default)]
    pub cwd: Option<String>,
    #[serde(default)]
    pub task: String,
}

pub fn parse_delegation(body: &str) -> Option<Delegation> {
    let mut d: Delegation = serde_json::from_str(body).ok()?;
    if d.phase != "sent" && d.phase != "returned" {
        return None;
    }
    d.from = short(&d.from, 40);
    d.to = short(&d.to, 80);
    d.task = short(&d.task, 120);
    Some(d)
}

pub fn parse(source: &str, body: &str) -> Option<AgentEvent> {
    let v: Value = serde_json::from_str(body).ok()?;
    match source {
        "claude-code" => from_claude_code(&v),
        _ => from_normalized(source, v),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn claude_pre_tool_use_with_file() {
        let body = r#"{"session_id":"abc","hook_event_name":"PreToolUse",
            "cwd":"/Users/omar/Documents/colibrisearcher","tool_name":"Edit",
            "tool_input":{"file_path":"/Users/omar/Documents/colibrisearcher/src/main.ts"}}"#;
        let ev = parse("claude-code", body).unwrap();
        assert_eq!(ev.agent_id, "cc:abc");
        assert_eq!(ev.kind, EventKind::Tool);
        assert_eq!(ev.detail.as_deref(), Some("Edit main.ts"));
        assert_eq!(ev.label, "colibrisearcher");
        assert_eq!(ev.cwd.as_deref(), Some("/Users/omar/Documents/colibrisearcher"));
    }

    #[test]
    fn claude_bash_uses_first_line() {
        let body = r#"{"session_id":"a","hook_event_name":"PreToolUse","tool_name":"Bash",
            "tool_input":{"command":"npm test\necho listo"}}"#;
        assert_eq!(parse("claude-code", body).unwrap().detail.as_deref(), Some("Bash npm test"));
    }

    #[test]
    fn tool_without_input() {
        let body = r#"{"session_id":"a","hook_event_name":"PreToolUse","tool_name":"TodoWrite"}"#;
        assert_eq!(parse("claude-code", body).unwrap().detail.as_deref(), Some("TodoWrite"));
    }

    #[test]
    fn long_detail_is_cut() {
        let long = "x".repeat(200);
        let body = format!(
            r#"{{"session_id":"a","hook_event_name":"Notification","message":"{long}"}}"#
        );
        let d = parse("claude-code", &body).unwrap().detail.unwrap();
        assert_eq!(d.chars().count(), 80);
        assert!(d.ends_with('…'));
    }

    #[test]
    fn windows_cwd() {
        assert_eq!(label_from_cwd(Some(r"C:\Users\omar\proyecto\")), "proyecto");
    }

    #[test]
    fn opencode_normalized() {
        let body = r#"{"agentId":"oc:1","kind":"tool","detail":"edit","cwd":"/x/mi-ruta"}"#;
        let ev = parse("opencode", body).unwrap();
        assert_eq!(ev.kind, EventKind::Tool);
        assert_eq!(ev.label, "mi-ruta");
    }

    #[test]
    fn unknown_hook_is_ignored() {
        let body = r#"{"session_id":"abc","hook_event_name":"PreCompact"}"#;
        assert!(parse("claude-code", body).is_none());
    }

    #[test]
    fn delegation_tool_is_described() {
        let body = r#"{"session_id":"a","hook_event_name":"PreToolUse",
            "tool_name":"mcp__agent-office__delegar_tarea","tool_input":{"tarea":"Escribí tests para state.rs"}}"#;
        assert_eq!(
            parse("claude-code", body).unwrap().detail.as_deref(),
            Some("Delega a Codex: Escribí tests para state.rs")
        );
    }

    #[test]
    fn delegation_parses_and_cuts_task() {
        let task = "y".repeat(300);
        let body = format!(r#"{{"phase":"sent","from":"claude-code","to":"dl:1","cwd":"/p","task":"{task}"}}"#);
        let d = parse_delegation(&body).unwrap();
        assert_eq!(d.phase, "sent");
        assert_eq!(d.task.chars().count(), 120);
        assert!(parse_delegation(r#"{"phase":"otra","from":"a","to":"b"}"#).is_none());
    }

    #[test]
    fn url_host() {
        assert_eq!(host("https://docs.claude.com/en/hooks?x=1"), "docs.claude.com");
    }
}
