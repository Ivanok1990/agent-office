<div align="center">

<img src="docs/logo.svg" alt="Agent Office" width="120" />

# Agent Office

**Tu equipo de agentes de código, trabajando en una oficina pixel art.**<br/>
Cada sesión de Claude Code u OpenCode es un personaje en su escritorio: ves de un vistazo quién piensa, quién usa una herramienta, quién espera tu permiso y quién ya terminó.<br/>
Y si tenés Claude y ChatGPT, **se pueden pasar tareas entre ellos** para repartir el trabajo entre las dos suscripciones.

![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white&style=flat-square)
![Rust](https://img.shields.io/badge/Rust-stable-B7410E?logo=rust&logoColor=white&style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white&style=flat-square)
![Phaser](https://img.shields.io/badge/Phaser-3.90-8A2BE2?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white&style=flat-square)
![Node](https://img.shields.io/badge/Node-20+-339933?logo=nodedotjs&logoColor=white&style=flat-square)
<br/>
![macOS](https://img.shields.io/badge/macOS-soportado-000000?logo=apple&logoColor=white&style=flat-square)
![Windows](https://img.shields.io/badge/Windows-soportado-0078D4?logo=windows&logoColor=white&style=flat-square)
![Claude Code](https://img.shields.io/badge/Claude_Code-hooks-D97757?logo=anthropic&logoColor=white&style=flat-square)
![Codex](https://img.shields.io/badge/Codex_(ChatGPT)-MCP-14B8A6?logo=openai&logoColor=white&style=flat-square)
![OpenCode](https://img.shields.io/badge/OpenCode-plugin-1E90FF?style=flat-square)
![MCP](https://img.shields.io/badge/MCP-servidor-6E56CF?style=flat-square)

[Probar la demo](#-probala-sin-instalar) ·
[Características](#-características) ·
[Claude + ChatGPT](#-claude--chatgpt-trabajando-juntos) ·
[Inicio rápido](#-inicio-rápido) ·
[Conectar agentes](#-conectar-tus-agentes) ·
[Arquitectura](#-arquitectura) ·
[Desarrollo](#-desarrollo) ·
[Roadmap](#-roadmap)

<br/>

<img src="docs/screenshot.png" alt="La oficina con seis agentes trabajando" width="860" />

<sub>Seis sesiones al mismo tiempo: una corriendo <code>npm test</code>, una esperando permiso (<b>!</b>), una que terminó (<b>✓</b>) y otra con error (<b>✗</b>).</sub>

</div>

---

## ▶️ Probala sin instalar

Descargá [`docs/demo.html`](docs/demo.html) (botón *Download raw file* en GitHub) y abrilo con doble clic en cualquier navegador, también en el celular. Es la oficina completa en **un solo archivo**: agentes de ejemplo que trabajan, piden permiso, fallan, terminan y se pasan tareas entre Claude y Codex. No se conecta a nada ni necesita internet.

## ✨ Por qué existe

Cuando tenés varias sesiones de agentes abiertas en distintas terminales, es fácil perder de vista cuál se quedó esperando tu permiso hace diez minutos. **Agent Office** junta todas en una sola ventana liviana y te avisa justo cuando alguien te necesita, sin que tengas que revisar terminal por terminal.

## 🎮 Características

<table>
<tr>
<td width="50%" valign="top">

### 🔔 Te avisa cuando te necesita
- Notificación del sistema cuando un agente **espera permiso**, **falla** o **termina** (solo si no estás mirando la oficina).
- Sonidos retro sintetizados en vivo con WebAudio, sin archivos de audio. Se silencian con 🔊.
- Contador en el ícono del **Dock** (macOS) con los agentes que te esperan.
- Ícono de color en la **barra de menú / bandeja**.
- Cerrar la ventana la esconde: sigue avisándote desde la bandeja.

</td>
<td width="50%" valign="top">

### 🏢 Una oficina viva
- Los agentes **entran por la puerta** al iniciar sesión y salen al cerrarla.
- Al terminar hay **confeti**, y luego se levantan a la ventana, la pizarra, el librero o el dispensador.
- Con error, la laptop **parpadea en rojo y echa humo**.
- Tras un minuto sin actividad se **duermen** (`zz`).
- Un **gato naranja** pasea y duerme en los escritorios libres.
- Ventanas y reloj siguen la **hora real**.

</td>
</tr>
<tr>
<td valign="top">

### 🖱️ Clic en un personaje
- Panel con su estado, la carpeta del proyecto y el historial (`Edit main.ts`, `Bash npm test`…).
- Botones para **abrir la carpeta** o **una terminal** ahí mismo.
- `Esc` o clic en el piso para cerrar.

</td>
<td valign="top">

### ⚡ Liviana por diseño
- **Se adapta a cualquier pantalla:** la oficina se reacomoda en 4, 3 o 2 columnas y llena la ventana sin franjas negras, con píxeles siempre nítidos (escala entera). En el celular el panel sube desde abajo.
- Phaser a **24 FPS** y el bucle **se duerme** al minimizar.
- Todo el arte se genera en código desde mapas de píxeles, **sin imágenes**.
- Máximo 8 agentes y 30 eventos de historial por agente.

</td>
</tr>
</table>

### Estados de un agente

| Estado | Cómo se ve | Ícono de bandeja |
| --- | --- | --- |
| Sin agentes | Oficina vacía, el gato manda | ⚪ gris |
| Tranquilo / terminó | Burbuja ✓, confeti y descanso | 🟢 verde |
| Pensando o usando una herramienta | Teclea; el nombre de la herramienta aparece bajo el escritorio | 🟡 amarillo |
| Esperando tu permiso | Burbuja **!** y notificación | 🟣 morado |
| Error | Laptop roja con humo | 🔴 rojo |
| Inactivo > 1 min | Se duerme (`zz`) | — |

## 🤝 Claude + ChatGPT trabajando juntos

¿Pagás Claude **y** ChatGPT y te la pasás copiando información de uno al otro? Agent Office trae un **servidor MCP** que conecta **Claude Code** con **Codex** (el agente de código de ChatGPT) para que se deleguen tareas directamente. Cada uno trabaja con **su propia suscripción**, así repartís el consumo de tokens.

```bash
npm run agents:install   # registra el servidor en Claude Code y en Codex
```

Después, en una sesión nueva, pedilo con tus palabras:

> **En Claude Code:** *"Pedile a Codex que escriba los tests de `state.rs` mientras yo sigo con el panel."*<br/>
> **En Codex:** *"Delegale a Claude una revisión de seguridad de `server.rs`."*

```mermaid
sequenceDiagram
    actor Vos
    participant C as Claude Code<br/>(suscripción Claude)
    participant M as MCP agent-office
    participant X as Codex<br/>(suscripción ChatGPT)
    Vos->>C: "Pedile a Codex que escriba los tests"
    C->>Vos: ¿Permitir delegar_tarea?
    Vos->>C: Sí
    C->>M: delegar_tarea(tarea, contexto, modo)
    M->>X: codex exec (sin interfaz)
    X-->>M: respuesta final + sesion
    M-->>C: resultado
    C->>Vos: Codex escribió 6 tests, todos pasan ✓
```

**Cómo funciona**

- Los dos agentes reciben la herramienta `delegar_tarea`. Claude se la pasa a Codex y Codex a Claude.
- **Siempre te piden permiso** antes de delegar: Claude Code con su aviso de permisos y Codex con `default_tools_approval_mode = "prompt"`. No se gastan tokens sin que lo sepas.
- **Dos modos:** `solo_lectura` (investiga y responde, sin tocar archivos) y `editar` (puede modificar el proyecto, dentro de su sandbox).
- **Conversaciones que siguen:** cada respuesta trae un `sesion`; pasándolo de nuevo, el otro agente recuerda lo que ya hizo.
- **Sin bucles:** el ayudante no puede volver a delegar, y hay como máximo 2 tareas delegadas a la vez.
- **Se ve en la oficina:** el ayudante entra por la puerta con su camisa (verde azulado para Codex), un sobre ✉️ vuela hasta su escritorio con la tarea y vuelve con la respuesta.

> [!TIP]
> Codex ya viene dentro de la app de escritorio de ChatGPT, y el instalador lo encuentra solo. Si no la tenés, instalá el CLI con `npm i -g @openai/codex` y corré `codex login` con tu cuenta de ChatGPT.

<details>
<summary>Detalles técnicos y desinstalación</summary>

- Servidor: [`mcp/agent-office-mcp.mjs`](mcp/agent-office-mcp.mjs), Node sin dependencias.
- Claude Code lo registra con `claude mcp add -s user agent-office ...`. En Codex se agrega un bloque `[mcp_servers.agent-office]` a `~/.codex/config.toml` (con respaldo en `config.toml.agent-office.bak`).
- Para llamar a Codex usa `codex exec --json`, y para llamar a Claude, `claude -p --output-format stream-json`. La tarea se pasa por stdin.
- Cada tarea tiene un límite de 25 minutos (`AGENT_OFFICE_TIMEOUT_MIN`).
- Para quitarlo de los dos: `npm run agents:uninstall`.

</details>

## 🚀 Inicio rápido

**Requisitos:** Node 20+, Rust estable ([rustup](https://rustup.rs)) y, según tu sistema:

- **macOS:** Xcode Command Line Tools (`xcode-select --install`).
- **Windows:** Microsoft C++ Build Tools y WebView2 (ya viene con Windows 10/11).

```bash
git clone https://github.com/Ivanok1990/agent-office.git
cd agent-office
npm install
npm run tauri dev        # abre la app
```

Con la app abierta, en otra terminal:

```bash
npm run test:event       # simula una sesión de Claude Code
```

Para generar el instalador (`.app` / `.dmg` en macOS, `.msi` / `.exe` en Windows):

```bash
npm run tauri build
```

## 🔌 Conectar tus agentes

### Claude Code

```bash
npm run build:hook       # compila el helper en Rust
npm run hooks:install    # agrega los hooks a ~/.claude/settings.json
```

El instalador hace un respaldo de tu `settings.json`, conserva lo que ya tenías y no duplica nada si lo corrés dos veces. Para quitarlos: `npm run hooks:uninstall`.

Abrí una sesión nueva de Claude Code y aparece un personaje naranja en un escritorio.

<details>
<summary>Instalación manual de los hooks</summary>

1. Compilá el helper con `npm run build:hook`. Queda en `hook/target/release/agent-office-hook` (`.exe` en Windows).
2. Copiá los hooks de [`docs/claude-settings.example.json`](docs/claude-settings.example.json) a `~/.claude/settings.json` (si ya tenés un bloque `hooks`, combinalos).
3. Reemplazá `RUTA_AL_HOOK` por la ruta completa del helper, por ejemplo:
   - macOS: `/Users/<tu-usuario>/agent-office/hook/target/release/agent-office-hook`
   - Windows: `C:\\Users\\<tu-usuario>\\agent-office\\hook\\target\\release\\agent-office-hook.exe`

</details>

> [!NOTE]
> El helper no imprime nada y siempre sale con código 0: nunca bloquea ni cambia lo que hace Claude Code. Si la app está cerrada, sale al instante.

### OpenCode

Copiá [`plugins/opencode/agent-office.ts`](plugins/opencode/agent-office.ts) a `~/.config/opencode/plugin/` y reiniciá OpenCode. Sus agentes aparecen en azul.

> [!TIP]
> Los nombres de eventos de OpenCode cambian entre versiones. Si algo no se mueve, revisá `EVENT_MAP` en el plugin contra la [documentación de plugins](https://opencode.ai/docs/plugins/).

## 🧭 Arquitectura

```mermaid
flowchart LR
    CC["Claude Code"] -- hook --> H["agent-office-hook<br/>(Rust, sin dependencias)"]
    OC["OpenCode"] -- "plugin (fetch)" --> S
    H -- "HTTP 127.0.0.1 + token" --> S["Servidor local<br/>server.rs"]
    S --> E["events.rs<br/>formato común"]
    E --> ST["state.rs<br/>estado + historial"]
    ST -- "evento Tauri" --> P["Phaser<br/>OfficeScene"]
    ST --> A["attention.rs<br/>notificaciones · Dock · bandeja"]
```

1. Al abrir la app, Rust levanta un servidor **solo en `127.0.0.1`** (puerto `47821`, o uno libre) y escribe `~/.agent-office/endpoint` con el puerto y un **token nuevo**.
2. Los conectores leen ese archivo y mandan cada evento a `POST /event`.
3. Rust traduce todo a un formato común, guarda el estado de cada agente con historial limitado y avisa al frontend.
4. Phaser solo dibuja: no sabe de dónde viene cada evento, así que agregar otro agente es solo escribir otro conector.

## 🛠️ Desarrollo

Podés diseñar la oficina en el navegador, sin Tauri:

```bash
npm run dev              # http://localhost:1420
```

| Parámetro | Qué hace |
| --- | --- |
| `?static` | Agentes con estados fijos, ideal para capturas |
| `?select=2` | Abre el panel del agente 2 |
| `?scenario` | Guion de prueba: termina, descansa, otro sale por la puerta, vuelve a trabajar |
| `?delegation` | Claude le pasa una tarea a Codex: el sobre va y vuelve |

La demo pública vive en [`demo.html`](demo.html) (abrila con `npm run dev` en http://localhost:1420/demo.html). Para regenerar el archivo único después de cambiar la oficina:

```bash
npm run build:demo       # escribe docs/demo.html (JS, CSS y arte incrustados)
```

Tests de Rust (traducción de eventos y estado):

```bash
cargo test --manifest-path src-tauri/Cargo.toml
```

<details>
<summary><b>📁 Estructura del proyecto</b></summary>

```
src/                    Frontend (Phaser + TypeScript)
├─ main.ts              Arranque de Phaser, puente con Rust, pausa al minimizar
├─ store.ts             Estado de agentes y selección
├─ panel.ts             Panel lateral al hacer clic en un agente
├─ sound.ts             Sonidos retro con WebAudio
├─ demo.ts              Agentes falsos para el navegador (npm run dev)
├─ showcase.ts          Guion de la demo pública (demo.html)
├─ styles.css           Estilos compartidos por la app y la demo
└─ game/
   ├─ OfficeScene.ts    La oficina: estados y animaciones
   ├─ layout.ts         Distribución según el tamaño de la ventana
   ├─ sprites.ts        Arte pixel (personajes, muebles, ventanas)
   └─ pixelFont.ts      Fuente pixel 3×5 propia
src-tauri/src/          Backend (Rust + Tauri 2)
├─ lib.rs               Arranque, bandeja, cerrar = esconder
├─ server.rs            Servidor local con token
├─ attention.rs         Notificaciones, badge del Dock, ícono de bandeja
├─ commands.rs          Abrir carpeta y terminal desde el panel
├─ events.rs            Formato común + traducción de Claude Code (con tests)
└─ state.rs             Estado con historial limitado (con tests)
hook/                   Helper para los hooks de Claude Code
mcp/                    Servidor MCP: Claude Code y Codex se delegan tareas
plugins/opencode/       Plugin de OpenCode
scripts/                Instaladores (hooks y agentes) y eventos de prueba
docs/                   Capturas, logo y ejemplo de configuración
```

</details>

<details>
<summary><b>🎨 Editar el arte</b></summary>

Todo el arte vive en [`src/game/sprites.ts`](src/game/sprites.ts) como mapas de texto: cada letra es un píxel y la paleta define su color. Se puede editar a mano sin ninguna herramienta extra.

Para regenerar los íconos de la app: `npx tauri icon app-icon.png`.

</details>

<details>
<summary><b>📊 Medir memoria</b></summary>

Con la app abierta y sin agentes, anotá la RAM total como línea base:

- **macOS:** Monitor de Actividad → `agent-office` y los procesos `WebKit` (WebContent, Networking, GPU).
- **Windows:** Administrador de tareas → expandí la app e incluí `msedgewebview2.exe`.

Volvé a medir al agregar sprites o funciones. Si el motor web es la mayor parte del consumo, es el momento de evaluar macroquad.

</details>

## 🔒 Seguridad y privacidad

- El servidor escucha **solo en `127.0.0.1`** y exige un token que cambia en cada arranque.
- Agent Office no tiene telemetría ni hace conexiones externas. Al delegar, la tarea solo va al CLI oficial del otro agente (`claude` o `codex`), con tu propia cuenta.
- Los botones del panel reciben el **id del agente**, no una ruta, así que solo abren la carpeta que ese agente reportó.

> [!IMPORTANT]
> **Notificaciones en macOS:** la primera vez el sistema pide permiso. Si no aparecen, revisá *Ajustes del Sistema → Notificaciones*. En `tauri dev` pueden salir con otro nombre; con la app instalada aparecen como *Agent Office*.

## 🗺️ Roadmap

- [x] Oficina pixel art con estados en vivo
- [x] Hooks de Claude Code e instalador automático
- [x] Plugin de OpenCode
- [x] Notificaciones, badge del Dock e ícono de bandeja
- [x] Panel con historial por agente
- [x] Claude Code y Codex (ChatGPT) se delegan tareas por MCP
- [ ] Ver las sesiones interactivas de Codex en la oficina
- [ ] Ícono definitivo de la app
- [ ] Atlas de Aseprite para el arte
- [ ] Más agentes (Gemini CLI, Aider)
- [ ] Releases con instaladores listos para descargar
- [ ] Soporte para Linux

## 🤝 Contribuir

¡Las ideas y PRs son bienvenidos! Si querés agregar soporte para otro agente, solo hace falta un conector que mande eventos a `POST /event`; mirá [`events.rs`](src-tauri/src/events.rs) para el formato.

1. Hacé un fork y creá una rama: `git checkout -b mi-mejora`
2. Probá en el navegador con `npm run dev` y en la app con `npm run tauri dev`
3. Abrí un pull request contando qué cambia y, si es visual, con una captura

---

<div align="center">
<sub>Hecho con 🦀 Rust, ☕ y muchos píxeles · Si te sirve, dejale una ⭐</sub>
</div>
