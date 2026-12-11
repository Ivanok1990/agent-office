//! Todo lo que sirve para enterarte sin mirar la oficina:
//! notificaciones del sistema, sonido (lo toca el frontend), badge del
//! Dock / barra de tareas e ícono en la bandeja o barra de menú.

use std::collections::HashMap;
use std::sync::Mutex;

use serde::Serialize;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::events::now_ms;
use crate::state::{Agent, Counts, Office, Status};

const TRAY_ID: &str = "main";
/// No repetimos el mismo aviso del mismo agente antes de este tiempo.
const COOLDOWN_MS: u64 = 15_000;

#[derive(Default)]
pub struct Attention {
    last: Mutex<HashMap<(String, &'static str), u64>>,
    shown: Mutex<Option<Counts>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AttentionEvent<'a> {
    agent_id: &'a str,
    label: &'a str,
    kind: &'static str,
}

/// Se llama cada vez que cambia un agente.
pub fn on_change(app: &AppHandle, agent: &Agent, prev: Option<Status>) {
    if prev != Some(agent.status) {
        let kind = match agent.status {
            Status::Waiting => Some("waiting"),
            Status::Error => Some("error"),
            Status::Done => Some("done"),
            _ => None,
        };
        if let Some(kind) = kind {
            notify(app, agent, kind);
        }
    }
    refresh(app);
}

fn notify(app: &AppHandle, agent: &Agent, kind: &'static str) {
    let attention = app.state::<Attention>();
    {
        let mut last = attention.last.lock().unwrap();
        let key = (agent.id.clone(), kind);
        let now = now_ms();
        if last.get(&key).is_some_and(|t| now - t < COOLDOWN_MS) {
            return;
        }
        last.insert(key, now);
    }

    // Sonido: lo reproduce el frontend (respeta el botón de silencio).
    let _ = app.emit(
        "agent-attention",
        AttentionEvent { agent_id: &agent.id, label: &agent.label, kind },
    );

    // Notificación del sistema solo si no estás mirando la oficina.
    let focused = app
        .get_webview_window("main")
        .and_then(|w| Some(w.is_visible().ok()? && w.is_focused().ok()?))
        .unwrap_or(false);
    if focused {
        return;
    }
    let (title, body) = match kind {
        "waiting" => (
            format!("{} te necesita", agent.label),
            agent.detail.clone().unwrap_or_else(|| "Está esperando tu permiso.".into()),
        ),
        "error" => (format!("{} tuvo un error", agent.label), agent.detail.clone().unwrap_or_default()),
        _ => (format!("{} terminó", agent.label), "Listo para la siguiente tarea.".into()),
    };
    let _ = app.notification().builder().title(title).body(body).show();
}

/// Actualiza bandeja y badge si cambió el resumen.
pub fn refresh(app: &AppHandle) {
    let counts = app.state::<Office>().counts();
    let attention = app.state::<Attention>();
    {
        let mut shown = attention.shown.lock().unwrap();
        if *shown == Some(counts) {
            return;
        }
        *shown = Some(counts);
    }

    let pending = (counts.waiting + counts.error) as i64;
    if let Some(win) = app.get_webview_window("main") {
        // macOS: número rojo en el Dock. En Windows no hace nada.
        let _ = win.set_badge_count(if pending > 0 { Some(pending) } else { None });
    }

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_icon(Some(tray_icon(&counts)));
        let _ = tray.set_tooltip(Some(tooltip(&counts)));
        #[cfg(target_os = "macos")]
        let _ = tray.set_title(if pending > 0 { Some(pending.to_string()) } else { None });
    }
}

fn tooltip(c: &Counts) -> String {
    if c.total == 0 {
        return "Agent Office: oficina vacía".into();
    }
    let mut parts = vec![];
    if c.waiting > 0 {
        parts.push(format!("{} te espera{}", c.waiting, if c.waiting > 1 { "n" } else { "" }));
    }
    if c.error > 0 {
        parts.push(format!("{} con error", c.error));
    }
    if c.busy > 0 {
        parts.push(format!("{} trabajando", c.busy));
    }
    if parts.is_empty() {
        parts.push(format!("{} en la oficina", c.total));
    }
    format!("Agent Office: {}", parts.join(", "))
}

/// Círculo pixel de 16x16 (escalado a 32) con el color del estado general.
fn tray_icon(c: &Counts) -> Image<'static> {
    let color: [u8; 3] = if c.error > 0 {
        [0xf8, 0x71, 0x71]
    } else if c.waiting > 0 {
        [0xc0, 0x84, 0xfc]
    } else if c.busy > 0 {
        [0xfa, 0xcc, 0x15]
    } else if c.total > 0 {
        [0x4a, 0xde, 0x80]
    } else {
        [0x9c, 0xa3, 0xaf]
    };
    const MASK: [&str; 16] = [
        "................",
        ".....######.....",
        "...##########...",
        "..############..",
        "..############..",
        ".##############.",
        ".##############.",
        ".##############.",
        ".##############.",
        ".##############.",
        ".##############.",
        "..############..",
        "..############..",
        "...##########...",
        ".....######.....",
        "................",
    ];
    let size = 32;
    let mut rgba = vec![0u8; size * size * 4];
    for y in 0..size {
        for x in 0..size {
            if MASK[y / 2].as_bytes()[x / 2] == b'#' {
                let i = (y * size + x) * 4;
                // Brillo arriba a la izquierda para que se vea "pixel".
                let shine = x / 2 < 6 && y / 2 < 6 && x / 2 >= 3 && y / 2 >= 3;
                let k = if shine { 40 } else { 0 };
                rgba[i] = color[0].saturating_add(k);
                rgba[i + 1] = color[1].saturating_add(k);
                rgba[i + 2] = color[2].saturating_add(k);
                rgba[i + 3] = 255;
            }
        }
    }
    Image::new_owned(rgba, size as u32, size as u32)
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Mostrar oficina", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Salir de Agent Office", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &PredefinedMenuItem::separator(app)?, &quit])?;

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(tray_icon(&Counts::default()))
        .tooltip("Agent Office")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tooltip_text() {
        let c = Counts { total: 3, busy: 1, waiting: 2, error: 0 };
        assert_eq!(tooltip(&c), "Agent Office: 2 te esperan, 1 trabajando");
        assert_eq!(tooltip(&Counts::default()), "Agent Office: oficina vacía");
    }

    #[test]
    fn icon_is_32px() {
        let img = tray_icon(&Counts::default());
        assert_eq!((img.width(), img.height()), (32, 32));
    }
}
