# Agent Office

Una oficina en pixel art donde cada agente de código (Claude Code, OpenCode) es un personaje en su escritorio. Se ve cuándo está pensando, usando una herramienta, esperando tu permiso o cuando ya terminó.

![Agent Office](docs/screenshot.png)

**Stack:** Rust + Tauri 2 (app y estado) · Phaser 3 + TypeScript (dibujo) · helper en Rust para los hooks de Claude Code · plugin TS para OpenCode.

## Qué hace

**Te avisa cuando te necesita**
- Notificación del sistema cuando un agente espera tu permiso, tiene un error o termina (solo si no estás mirando la oficina).
- Sonidos retro generados en el momento, sin archivos de audio. El botón 🔊 de la esquina los silencia.
- Número en el ícono del Dock (macOS) con los agentes que te esperan o tienen error.
- Ícono en la barra de menú o la bandeja: gris (vacía), verde (todos tranquilos), amarillo (trabajando), morado (alguien te espera), rojo (error). El texto de ayuda dice cuántos hay en cada estado.
- Cerrar la ventana la esconde: la app sigue en la bandeja avisándote. Para salir del todo: clic derecho en el ícono → *Salir de Agent Office*.

**Clic en un personaje**
- Panel con su estado, la carpeta del proyecto y el historial de lo que hizo (`Edit main.ts`, `Bash npm test`...).
- Botones para abrir la carpeta o una terminal ahí mismo.
- `Esc` o clic en el piso cierra el panel.

**Una oficina viva**
- Los agentes entran por la puerta al iniciar sesión y salen por ella al cerrarla.
- Al terminar hay confeti, y después de un rato se levantan a la ventana, la pizarra, el librero o el dispensador. Cuando les llega trabajo nuevo vuelven a su escritorio.
- Con error, la laptop parpadea en rojo y echa humo.
- Si llevan más de un minuto sin hacer nada, se duermen (`zz`).
- Un gato naranja pasea por la oficina y duerme en los escritorios libres.
- Las ventanas cambian según la hora y el reloj marca la hora real.

## Cómo funciona

```
Claude Code ──hook──▶ agent-office-hook ──┐
                                          ├─HTTP 127.0.0.1 + token──▶ Rust (estado) ──evento──▶ Phaser
OpenCode ────plugin (fetch) ──────────────┘
```

- Al abrir la app, Rust levanta un servidor solo en `127.0.0.1` (puerto 47821, o uno libre si está ocupado) y escribe `~/.agent-office/endpoint` con el puerto y un token nuevo.
- Los conectores leen ese archivo y mandan cada evento a `POST /event`. Si la app está cerrada, no hacen nada y salen al instante.
- Rust traduce todo a un formato común (`src-tauri/src/events.rs`), guarda el estado de cada agente con historial limitado (`state.rs`) y avisa al frontend.
- Phaser solo dibuja. No sabe de dónde viene cada evento.

## Requisitos

- Node 20+ y Rust estable (`rustup`).
- macOS: Xcode Command Line Tools (`xcode-select --install`).
- Windows: Microsoft C++ Build Tools y WebView2 (viene con Windows 10/11).

## Primeros pasos

```bash
npm install
npm run tauri dev        # abre la app
```

En otra terminal, con la app abierta:

```bash
npm run test:event       # simula una sesión de Claude Code
```

También podés diseñar la oficina en el navegador con `npm run dev` y abrir http://localhost:1420. Sin Tauri, carga agentes de prueba:

- `?static`: estados fijos, útil para capturas.
- `?select=2`: abre el panel del agente 2.
- `?scenario`: guion de prueba (termina, se va de descanso, otro sale por la puerta, vuelve a trabajar).

## Conectar Claude Code

1. Compilá el helper:
   ```bash
   npm run build:hook
   ```
   Queda en `hook/target/release/agent-office-hook` (en Windows, `agent-office-hook.exe`).
2. Copiá los hooks de `docs/claude-settings.example.json` a `~/.claude/settings.json` (si ya tenés un bloque `hooks`, combinalos). Reemplazá `RUTA_AL_HOOK` por la ruta completa del helper. Por ejemplo:
   - macOS: `/Users/OmarQuintanilla/Documents/agent-office/hook/target/release/agent-office-hook`
   - Windows: `C:\\Users\\Omar\\Documents\\agent-office\\hook\\target\\release\\agent-office-hook.exe`
3. Abrí una sesión nueva de Claude Code. Aparece un personaje naranja en un escritorio.

El helper no imprime nada y siempre sale con código 0, así que nunca bloquea ni cambia lo que hace Claude Code.

## Conectar OpenCode

Copiá `plugins/opencode/agent-office.ts` a `~/.config/opencode/plugin/` y reiniciá OpenCode. Sus agentes aparecen en azul.

Los nombres de eventos de OpenCode cambian entre versiones. Si algo no se mueve, revisá `EVENT_MAP` en el plugin contra https://opencode.ai/docs/plugins/.

## Memoria y rendimiento

Lo que ya está aplicado:

- Una sola ventana y una sola escena, a 320×180, escalada por números enteros (x2, x3, x4) para píxeles nítidos.
- Phaser limitado a 24 FPS y todas las animaciones en un solo temporizador.
- El bucle de Phaser se duerme (`game.loop.sleep()`) al minimizar u ocultar la ventana.
- Máximo 8 agentes (uno por escritorio) y 30 eventos de historial por agente (`state.rs`).
- Todo el arte se genera en código desde mapas de píxeles (`src/game/sprites.ts`), sin archivos de imagen.

**Medí antes de optimizar más.** Con la app abierta y sin agentes, anotá la RAM total:

- macOS: Monitor de Actividad → buscá `agent-office` y los procesos `WebKit` (WebContent/Networking/GPU) que se abren con la app.
- Windows: Administrador de tareas → expandí la app; incluí los procesos `msedgewebview2.exe`.

Guardá ese número como línea base y volvé a medir cuando agregues sprites o funciones. Si el motor web es la mayor parte del consumo, ese es el momento de evaluar macroquad.

## Estructura

```
src/                 Frontend (Phaser + TS)
  main.ts            Arranque de Phaser, puente con Rust, pausa al minimizar
  store.ts           Estado de agentes y selección en el frontend
  panel.ts           Panel lateral al hacer clic en un agente
  sound.ts           Sonidos retro con WebAudio
  game/OfficeScene.ts  La oficina: distribución, estados y animaciones
  game/sprites.ts    Arte pixel (personajes, muebles, ventanas)
  game/pixelFont.ts  Fuente pixel 3x5 propia
  demo.ts            Agentes falsos para el navegador
src-tauri/src/
  lib.rs             Arranque de Tauri, bandeja, cerrar = esconder
  server.rs          Servidor local con token
  attention.rs       Notificaciones, badge del Dock e ícono de la bandeja
  commands.rs        Comandos del panel (abrir carpeta y terminal)
  events.rs          Formato común + traducción de Claude Code (con tests)
  state.rs           Estado de agentes con historial limitado (con tests)
hook/                Helper para los hooks de Claude Code (sin dependencias)
plugins/opencode/    Plugin de OpenCode
docs/                Ejemplo de configuración de hooks
scripts/             Script para mandar eventos de prueba
```

## Notas

- **Notificaciones en macOS:** la primera vez macOS pide permiso. Si no aparecen, revisá *Ajustes del Sistema → Notificaciones*. En modo `tauri dev` pueden salir con otro nombre o no salir; con la app instalada (`npm run tauri build`) aparecen como *Agent Office*.
- **Seguridad:** el servidor solo escucha en `127.0.0.1` y pide un token nuevo en cada arranque. Los botones del panel reciben el id del agente, no una ruta, así que solo abren la carpeta que ese agente reportó.

## Siguientes pasos

- El arte vive en `src/game/sprites.ts` como mapas de texto: cada letra es un píxel y la paleta dice su color. Se puede editar a mano o pasar a un atlas de Aseprite más adelante.
- Panel con el historial de un agente al hacer clic en su escritorio.
- Icono definitivo: `npx tauri icon app-icon.png` genera todos los tamaños, incluido `.icns` para macOS.
