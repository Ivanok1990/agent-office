//! Servidor HTTP local. Solo escucha en 127.0.0.1 y exige un token
//! que se regenera en cada arranque y se guarda en ~/.agent-office/endpoint.

use std::path::PathBuf;
use std::thread;

use tauri::{AppHandle, Emitter, Manager};
use tiny_http::{Header, Method, Response, Server};

use crate::attention;
use crate::events;
use crate::state::{Change, Office};

/// Puerto preferido; si está ocupado usamos uno libre cualquiera.
const PREFERRED_PORT: u16 = 47821;
/// Los eventos de hooks son pequeños; rechazamos cuerpos grandes.
const MAX_BODY: usize = 64 * 1024;

pub struct Endpoint {
    pub port: u16,
    pub file: PathBuf,
}

/// Carpeta compartida con los conectores (mismo cálculo en el hook).
pub fn endpoint_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(|h| PathBuf::from(h).join(".agent-office"))
}

pub fn start(app: AppHandle) -> Result<Endpoint, Box<dyn std::error::Error>> {
    let server = Server::http(("127.0.0.1", PREFERRED_PORT))
        .or_else(|_| Server::http(("127.0.0.1", 0)))
        .map_err(|e| format!("no se pudo abrir el servidor local: {e}"))?;
    let port = server
        .server_addr()
        .to_ip()
        .map(|a| a.port())
        .ok_or("dirección inesperada")?;
    let token = uuid::Uuid::new_v4().simple().to_string();

    let dir = endpoint_dir().ok_or("no encontré la carpeta de usuario")?;
    std::fs::create_dir_all(&dir)?;
    let file = dir.join("endpoint");
    // Formato simple de leer desde Rust, TS o un script: clave=valor.
    std::fs::write(&file, format!("port={port}\ntoken={token}\n"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600));
    }

    let expected = format!("Bearer {token}");
    thread::Builder::new()
        .name("agent-office-server".into())
        .spawn(move || {
            for mut req in server.incoming_requests() {
                let status = handle(&app, &mut req, &expected);
                let _ = req.respond(Response::empty(status));
            }
        })?;

    Ok(Endpoint { port, file })
}

fn header<'a>(req: &'a tiny_http::Request, name: &str) -> Option<&'a str> {
    req.headers()
        .iter()
        .find(|h: &&Header| h.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str())
}

fn handle(app: &AppHandle, req: &mut tiny_http::Request, expected: &str) -> u16 {
    if req.method() == &Method::Get && req.url() == "/health" {
        return 200;
    }
    let url = req.url().to_string();
    if req.method() != &Method::Post || (url != "/event" && url != "/delegation") {
        return 404;
    }
    if header(req, "Authorization") != Some(expected) {
        return 401;
    }
    let source = header(req, "X-Agent-Source").unwrap_or("unknown").to_string();

    let mut body = String::new();
    use std::io::Read;
    if req
        .as_reader()
        .take(MAX_BODY as u64 + 1)
        .read_to_string(&mut body)
        .is_err()
        || body.len() > MAX_BODY
    {
        return 413;
    }

    if url == "/delegation" {
        if let Some(d) = events::parse_delegation(&body) {
            let _ = app.emit("agent-delegation", &d);
        }
        return 204;
    }

    let Some(ev) = events::parse(&source, &body) else {
        // Evento que no nos interesa: respondemos OK para no molestar al agente.
        return 204;
    };

    let change = app.state::<Office>().apply(ev);
    match change {
        Change::Updated { agent, prev } => {
            let _ = app.emit("agent-update", &agent);
            attention::on_change(app, &agent, prev);
        }
        Change::Removed(agent) => {
            let _ = app.emit("agent-removed", &agent.id);
            attention::refresh(app);
        }
        Change::Ignored => {}
    }
    204
}
