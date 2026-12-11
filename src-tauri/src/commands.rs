//! Comandos que llama el panel del frontend.
//! Por seguridad reciben el id del agente, no una ruta: solo se puede
//! abrir la carpeta que el propio agente reportó.

use std::path::PathBuf;
use std::process::Command;

use crate::state::{Agent, Office};

#[tauri::command]
pub fn get_agents(office: tauri::State<'_, Office>) -> Vec<Agent> {
    office.snapshot()
}

fn agent_dir(office: &Office, agent_id: &str) -> Result<PathBuf, String> {
    let cwd = office
        .get(agent_id)
        .and_then(|a| a.cwd)
        .ok_or("Este agente no reportó su carpeta.")?;
    let path = PathBuf::from(cwd);
    if !path.is_dir() {
        return Err(format!("La carpeta ya no existe: {}", path.display()));
    }
    Ok(path)
}

fn spawn(mut cmd: Command) -> Result<(), String> {
    cmd.spawn().map(|_| ()).map_err(|e| format!("No se pudo abrir: {e}"))
}

#[tauri::command]
pub fn open_folder(office: tauri::State<'_, Office>, agent_id: String) -> Result<(), String> {
    let dir = agent_dir(&office, &agent_id)?;
    #[cfg(target_os = "macos")]
    let cmd = {
        let mut c = Command::new("open");
        c.arg(&dir);
        c
    };
    #[cfg(target_os = "windows")]
    let cmd = {
        let mut c = Command::new("explorer");
        c.arg(&dir);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let cmd = {
        let mut c = Command::new("xdg-open");
        c.arg(&dir);
        c
    };
    spawn(cmd)
}

#[tauri::command]
pub fn open_terminal(office: tauri::State<'_, Office>, agent_id: String) -> Result<(), String> {
    let dir = agent_dir(&office, &agent_id)?;
    #[cfg(target_os = "macos")]
    let cmd = {
        let mut c = Command::new("open");
        c.args(["-a", "Terminal"]).arg(&dir);
        c
    };
    #[cfg(target_os = "windows")]
    let cmd = {
        // Windows Terminal si está instalado; si no, cmd clásico.
        let has_wt = Command::new("where")
            .arg("wt")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        let mut c;
        if has_wt {
            c = Command::new("wt");
            c.arg("-d").arg(&dir);
        } else {
            c = Command::new("cmd");
            c.args(["/C", "start", "", "cmd"]).current_dir(&dir);
        }
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let cmd = {
        let mut c = Command::new("x-terminal-emulator");
        c.current_dir(&dir);
        c
    };
    spawn(cmd)
}
