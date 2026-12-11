//! agent-office-hook
//!
//! Claude Code lo ejecuta en cada hook y le pasa el evento en JSON por stdin.
//! El helper lo reenvía a la app y termina. Reglas:
//! - Nunca imprime nada en stdout (Claude Code podría interpretarlo).
//! - Siempre sale con código 0, aunque la app esté cerrada.
//! - Timeouts cortos para no frenar al agente.
//!
//! Uso: agent-office-hook [fuente]   (por defecto "claude-code")

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_millis(300);
const MAX_BODY: u64 = 64 * 1024;

fn main() {
    let _ = run();
    std::process::exit(0);
}

fn endpoint_file() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"))?;
    Some(PathBuf::from(home).join(".agent-office").join("endpoint"))
}

fn read_endpoint() -> Option<(u16, String)> {
    let text = std::fs::read_to_string(endpoint_file()?).ok()?;
    let mut port = None;
    let mut token = None;
    for line in text.lines() {
        match line.split_once('=') {
            Some(("port", v)) => port = v.trim().parse().ok(),
            Some(("token", v)) => token = Some(v.trim().to_string()),
            _ => {}
        }
    }
    Some((port?, token?))
}

fn run() -> Option<()> {
    let source = std::env::args().nth(1).unwrap_or_else(|| "claude-code".into());

    let mut body = String::new();
    std::io::stdin().take(MAX_BODY).read_to_string(&mut body).ok()?;
    if body.trim().is_empty() {
        return None;
    }

    // Si la app no está abierta no existe el archivo y salimos sin hacer nada.
    let (port, token) = read_endpoint()?;
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, TIMEOUT).ok()?;
    stream.set_write_timeout(Some(TIMEOUT)).ok()?;
    stream.set_read_timeout(Some(TIMEOUT)).ok()?;

    let request = format!(
        "POST /event HTTP/1.1\r\n\
         Host: 127.0.0.1:{port}\r\n\
         Authorization: Bearer {token}\r\n\
         X-Agent-Source: {source}\r\n\
         Content-Type: application/json\r\n\
         Content-Length: {len}\r\n\
         Connection: close\r\n\r\n",
        len = body.len()
    );
    stream.write_all(request.as_bytes()).ok()?;
    stream.write_all(body.as_bytes()).ok()?;

    // Leemos la respuesta solo para que el servidor cierre limpio.
    let mut sink = [0u8; 64];
    let _ = stream.read(&mut sink);
    Some(())
}
