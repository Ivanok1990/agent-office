import Phaser from "phaser";
import { store } from "../store";
import type { Agent, Delegation, Status } from "../types";
import { PixelLabel, registerPixelFont } from "./pixelFont";
import {
  bodyTexture,
  drawFloor,
  drawRug,
  drawWall,
  drawWhiteboard,
  drawWindow,
  handTexture,
  lookFor,
  makeStaticSprites,
  standingTexture,
  type Look,
} from "./sprites";

// Resolución base. main.ts la escala por números enteros (x2, x3, x4...)
// para que todos los píxeles tengan el mismo tamaño.
export const BASE_WIDTH = 320;
export const BASE_HEIGHT = 180;

const WALL_H = 44;
const COLS = [40, 120, 200, 280];
const ROWS = [50, 112];
const TICK_MS = 120;

// Caminos: los personajes van por pasillos entre escritorios (CORRIDORS)
// y por la franja frente a la pared (STRIP_Y), así nunca atraviesan muebles.
const STRIP_Y = 47;
const CORRIDORS = [80, 160, 240];
const DOOR_X = 80;
const BREAK_SPOTS = [55, 160, 218, 278]; // ventana, pizarra, librero, dispensador
const WALK_SPEED = 40; // px por segundo
const STAND_H = 21;

const LOGO_COLOR: Record<Status, number> = {
  idle: 0x6b7080,
  thinking: 0x60a5fa,
  working: 0xfacc15,
  waiting: 0xc084fc,
  done: 0x4ade80,
  error: 0xf87171,
};
const ACTIVE: Status[] = ["thinking", "working", "waiting", "error"];
const CONFETTI = [0xf87171, 0xfacc15, 0x4ade80, 0x60a5fa, 0xc084fc, 0xf2efe6];

// Capas de dibujo.
const D = {
  floor: 0, rug: 1, decor: 2, shadow: 3, chair: 4, body: 5, walker: 5.5,
  desk: 6, onDesk: 7, cat: 7.5, fx: 8, bubble: 8.5, label: 9, arrow: 10,
};

type Mode = "seated" | "walking" | "away";
type Want = "seat" | "break" | "leave";
type Point = [number, number];

interface Pod {
  cx: number;
  ty: number;
  agent: Agent | null;
  look: Look | null;
  mode: Mode;
  want: Want;
  /** Dónde está cuando no camina: en su silla o en la franja de la pared. */
  node: "seat" | "strip";
  leaving: boolean;
  breakTimer?: Phaser.Time.TimerEvent;
  chair: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  walker: Phaser.GameObjects.Image;
  laptop: Phaser.GameObjects.Image;
  logo: Phaser.GameObjects.Image;
  handL: Phaser.GameObjects.Image;
  handR: Phaser.GameObjects.Image;
  mug: Phaser.GameObjects.Image;
  bubble: Phaser.GameObjects.Image;
  name: PixelLabel;
  detail: PixelLabel;
  nextBlink: number;
  blinkUntil: number;
}

interface CatSpot {
  x: number;
  y: number;
  desk: Pod | null;
}

interface Cat {
  img: Phaser.GameObjects.Image;
  mode: "sit" | "walk" | "sleep";
  until: number;
  onDesk: Pod | null;
}

export class OfficeScene extends Phaser.Scene {
  private pods: Pod[] = [];
  private tickCount = 0;
  private clockHands!: Phaser.GameObjects.Graphics;
  private lastHour = -1;
  private arrow!: Phaser.GameObjects.Image;
  private cat!: Cat;

  constructor() {
    super("office");
  }

  create() {
    registerPixelFont(this);
    makeStaticSprites(this);
    this.buildRoom();
    this.buildPods();
    this.buildCat();
    this.arrow = this.add.image(0, 0, "arrow").setOrigin(0.5, 0).setDepth(D.arrow).setVisible(false);

    // Clic en el piso vacío cierra el panel.
    this.input.on("pointerdown", (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length === 0) store.select(null);
    });

    store.all().forEach((a) => this.showAgent(a, true));
    const unsubscribe = store.subscribe((change) => {
      if (change.type === "update") this.showAgent(change.agent, change.initial);
      else if (change.type === "remove") this.removeAgent(change.id);
      else if (change.type === "delegation") this.flyEnvelope(change.delegation);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);

    // Un solo temporizador para todas las animaciones: barato y predecible.
    this.time.addEvent({ delay: TICK_MS, loop: true, callback: () => this.tick() });
    this.time.addEvent({ delay: 30_000, loop: true, callback: () => this.updateClockAndSky() });
    this.updateClockAndSky();
  }

  // ---- Habitación ---------------------------------------------------------------

  private buildRoom() {
    drawWall(this, BASE_WIDTH, WALL_H);
    drawFloor(this, BASE_WIDTH, BASE_HEIGHT - WALL_H);
    this.add.image(0, 0, "wall").setOrigin(0).setDepth(D.floor);
    this.add.image(0, WALL_H, "floor").setOrigin(0).setDepth(D.floor);

    // Una alfombra por fila de escritorios.
    drawRug(this, "rug", 304, 34);
    for (const ty of ROWS) this.add.image(8, ty + 18, "rug").setOrigin(0).setDepth(D.rug);

    // Pared: ventanas, puerta, reloj, pizarra.
    this.lastHour = new Date().getHours();
    drawWindow(this, "window-0", this.lastHour, 1);
    drawWindow(this, "window-1", this.lastHour, 2);
    this.add.image(40, 7, "window-0").setOrigin(0).setDepth(D.decor);
    this.add.image(250, 7, "window-1").setOrigin(0).setDepth(D.decor);
    this.add.image(DOOR_X - 8, 18, "door").setOrigin(0).setDepth(D.decor);
    this.add.image(96, 10, "clock").setOrigin(0).setDepth(D.decor);
    this.clockHands = this.add.graphics().setDepth(D.decor);

    drawWhiteboard(this);
    this.add.image(129, 4, "whiteboard").setOrigin(0).setDepth(D.decor);
    new PixelLabel(this, 160, 7, 0x2a2540, 0xd6dbe2).set("AGENT OFFICE").setDepth(D.decor);

    // Muebles contra la pared.
    this.add.image(206, 12, "bookshelf").setOrigin(0).setDepth(D.decor);
    this.add.image(286, 28, "cooler").setOrigin(0).setDepth(D.decor);
    this.add.image(4, 32, "plant").setOrigin(0).setDepth(D.decor);
    this.add.image(304, 32, "plant").setOrigin(0).setDepth(D.decor);
    this.add.image(2, 166, "plant").setOrigin(0).setDepth(D.label);
    this.add.image(306, 166, "plant").setOrigin(0).setDepth(D.label);
  }

  private updateClockAndSky() {
    const now = new Date();
    const hour = now.getHours();
    if (hour !== this.lastHour) {
      this.lastHour = hour;
      drawWindow(this, "window-0", hour, 1);
      drawWindow(this, "window-1", hour, 2);
    }

    // Manecillas pixel a pixel desde el centro del reloj.
    const cx = 100;
    const cy = 14;
    const g = this.clockHands.clear();
    const hand = (angle: number, length: number, color: number) => {
      g.fillStyle(color);
      for (let r = 1; r <= length; r++) {
        g.fillRect(Math.round(cx + Math.sin(angle) * r), Math.round(cy - Math.cos(angle) * r), 1, 1);
      }
    };
    const min = now.getMinutes();
    hand(((hour % 12) + min / 60) * (Math.PI / 6), 2, 0x2a2540);
    hand(min * (Math.PI / 30), 3, 0xd64545);
    g.fillStyle(0x2a2540).fillRect(cx, cy, 1, 1);
  }

  // ---- Escritorios ----------------------------------------------------------------

  private buildPods() {
    for (const ty of ROWS) {
      for (const cx of COLS) {
        this.add.rectangle(cx - 17, ty + 36, 36, 3, 0x000000, 0.25).setOrigin(0).setDepth(D.shadow);
        const chair = this.add.image(cx - 8, ty + 4, "chair").setOrigin(0).setDepth(D.chair);
        const body = this.add.image(cx - 7, ty + 6, "chair").setOrigin(0).setDepth(D.body).setVisible(false);
        const walker = this.add.image(cx, ty + 21, "chair").setOrigin(0.5, 1).setDepth(D.walker).setVisible(false);
        this.add.image(cx - 18, ty + 22, "desk").setOrigin(0).setDepth(D.desk);
        const laptop = this.add.image(cx - 6, ty + 23, "laptop-closed").setOrigin(0).setDepth(D.onDesk);
        const logo = this.add.image(cx - 1, ty + 20, "px2").setOrigin(0).setDepth(D.onDesk).setVisible(false);
        const handL = this.add.image(cx - 9, ty + 21, "px2").setOrigin(0).setDepth(D.onDesk).setVisible(false);
        const handR = this.add.image(cx + 7, ty + 21, "px2").setOrigin(0).setDepth(D.onDesk).setVisible(false);
        const mug = this.add.image(cx + 10, ty + 19, "mug").setOrigin(0).setDepth(D.onDesk).setVisible(false);
        const bubble = this.add.image(cx + 5, ty - 5, "bubble-dots-1").setOrigin(0).setDepth(D.bubble).setVisible(false);
        const name = new PixelLabel(this, cx, ty + 40, 0xf2efe6).setDepth(D.label);
        const detail = new PixelLabel(this, cx, ty + 47, 0xfacc15).setDepth(D.label);
        const pod: Pod = {
          cx, ty, agent: null, look: null, mode: "seated", want: "seat", node: "seat", leaving: false,
          chair, body, walker, laptop, logo, handL, handR, mug, bubble, name, detail, nextBlink: 0, blinkUntil: 0,
        };

        // Clic en el escritorio o en la persona: abre su panel.
        const select = () => {
          if (pod.agent) store.select(pod.agent.id);
        };
        this.add
          .zone(cx - 18, ty - 2, 36, 52)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", select);
        walker.setInteractive({ useHandCursor: true }).on("pointerdown", select);
        this.pods.push(pod);
      }
    }
  }

  private podFor(agentId: string): Pod | undefined {
    return (
      this.pods.find((p) => p.agent?.id === agentId) ??
      this.pods.find((p) => p.agent === null && !p.leaving)
    );
  }

  private showAgent(agent: Agent, initial: boolean) {
    const pod = this.podFor(agent.id);
    if (!pod) return;
    const isNew = pod.agent?.id !== agent.id;
    const prev = isNew ? null : pod.agent!.status;
    pod.agent = agent;
    pod.leaving = false;

    if (isNew) {
      pod.look = lookFor(agent.id, agent.source);
      const hand = handTexture(this, pod.look);
      pod.handL.setTexture(hand);
      pod.handR.setTexture(hand);
      pod.mug.setVisible(((pod.look.hair + pod.look.skin) & 1) === 0);
      pod.nextBlink = this.time.now + 1000 + Math.random() * 3000;
      pod.want = "seat";
      this.shooCat(pod);
      if (initial) {
        this.sitDown(pod);
      } else {
        // Llega por la puerta.
        pod.node = "strip";
        pod.mode = "walking";
        pod.walker
          .setTexture(standingTexture(this, pod.look, "stand"))
          .setPosition(DOOR_X, STRIP_Y)
          .setAlpha(0)
          .setVisible(true);
        this.tweens.add({ targets: pod.walker, alpha: 1, duration: 300, onComplete: () => this.decide(pod) });
      }
    } else if (pod.want === "leave") {
      // Volvió antes de salir por la puerta.
      pod.want = "seat";
    }

    pod.name.set(agent.label, 12);
    pod.logo.setTint(LOGO_COLOR[agent.status]).setAlpha(1);
    if (agent.status !== "error") pod.laptop.clearTint();

    // Qué quiere hacer según su estado.
    if (ACTIVE.includes(agent.status)) {
      pod.breakTimer?.remove();
      if (pod.want !== "seat") {
        pod.want = "seat";
        if (pod.mode !== "walking") this.decide(pod);
      }
    } else if (agent.status === "done" && prev !== null && prev !== "done") {
      this.confetti(pod);
      // Después de terminar se va un rato a la ventana, al dispensador...
      pod.breakTimer?.remove();
      pod.breakTimer = this.time.delayedCall(2500 + Math.random() * 2500, () => {
        const status = pod.agent?.status;
        if (status === "done" || status === "idle") {
          pod.want = "break";
          if (pod.mode !== "walking") this.decide(pod);
        }
      });
    }

    this.renderPod(pod);
    this.updateDetail(pod);
  }

  private removeAgent(id: string) {
    const pod = this.pods.find((p) => p.agent?.id === id);
    if (!pod) return;
    pod.breakTimer?.remove();
    pod.leaving = true;
    pod.want = "leave";
    pod.bubble.setVisible(false);
    if (pod.mode !== "walking") this.decide(pod);
  }

  // ---- Comportamiento ---------------------------------------------------------------

  /** Decide el siguiente movimiento según dónde está y qué quiere. */
  private decide(pod: Pod) {
    if (!pod.look) return;

    if (pod.want === "leave") {
      const fromSeat = pod.node === "seat";
      if (fromSeat) {
        this.standUp(pod);
        pod.laptop.setTexture("laptop-closed").setPosition(pod.cx - 6, pod.ty + 23).clearTint();
        pod.logo.setVisible(false);
      }
      const path: Point[] = fromSeat ? this.seatToStrip(pod, DOOR_X) : [[DOOR_X, STRIP_Y]];
      this.walk(pod, path, () => {
        pod.node = "strip";
        if (pod.want !== "leave") return this.decide(pod);
        this.tweens.add({ targets: pod.walker, alpha: 0, duration: 300, onComplete: () => this.vacate(pod) });
      });
      return;
    }

    if (pod.want === "seat") {
      if (pod.node === "seat") return this.sitDown(pod);
      this.walk(pod, this.stripToSeat(pod), () => {
        pod.node = "seat";
        this.decide(pod);
      });
      return;
    }

    // want === "break"
    if (pod.node === "seat") {
      this.standUp(pod);
      const spot = Phaser.Utils.Array.GetRandom(BREAK_SPOTS) as number;
      this.walk(pod, this.seatToStrip(pod, spot), () => {
        pod.node = "strip";
        pod.mode = "away";
        if (pod.want !== "break") this.decide(pod);
      });
    } else {
      pod.mode = "away";
    }
  }

  private nearestCorridor(fromX: number, toX: number) {
    const cost = (c: number) => Math.abs(fromX - c) + Math.abs(c - toX);
    return CORRIDORS.reduce((best, c) => (cost(c) < cost(best) ? c : best));
  }

  private seatToStrip(pod: Pod, x: number): Point[] {
    const corr = this.nearestCorridor(pod.cx, x);
    const y = pod.ty + 21;
    return [[corr, y], [corr, STRIP_Y], [x, STRIP_Y]];
  }

  private stripToSeat(pod: Pod): Point[] {
    const corr = this.nearestCorridor(pod.walker.x, pod.cx);
    const y = pod.ty + 21;
    return [[corr, STRIP_Y], [corr, y], [pod.cx, y]];
  }

  private walk(pod: Pod, path: Point[], onDone: () => void) {
    pod.mode = "walking";
    const w = pod.walker;
    let { x, y } = w;
    const tweens: Phaser.Types.Tweens.TweenBuilderConfig[] = [];
    for (const [px, py] of path) {
      const dist = Math.abs(px - x) + Math.abs(py - y);
      if (dist > 0) tweens.push({ targets: w, x: px, y: py, duration: (dist / WALK_SPEED) * 1000, ease: "Linear" });
      x = px;
      y = py;
    }
    if (!tweens.length) return onDone();
    this.tweens.chain({ targets: w, tweens, onComplete: onDone });
  }

  private standUp(pod: Pod) {
    if (!pod.look) return;
    pod.body.setVisible(false);
    pod.handL.setVisible(false);
    pod.handR.setVisible(false);
    pod.walker
      .setTexture(standingTexture(this, pod.look, "stand"))
      .setPosition(pod.cx, pod.ty + 21)
      .setAlpha(1)
      .setVisible(true);
  }

  private sitDown(pod: Pod) {
    if (!pod.look) return;
    pod.mode = "seated";
    pod.node = "seat";
    pod.walker.setVisible(false);
    pod.body.setTexture(bodyTexture(this, pod.look, false)).setVisible(true);
    pod.handL.setVisible(true);
    pod.handR.setVisible(true);
    pod.laptop.setTexture("laptop-open").setPosition(pod.cx - 6, pod.ty + 18);
    pod.logo.setVisible(true);
    this.renderPod(pod);
  }

  /** Deja el escritorio libre después de que la persona salió por la puerta. */
  private vacate(pod: Pod) {
    pod.agent = null;
    pod.look = null;
    pod.leaving = false;
    pod.mode = "seated";
    pod.node = "seat";
    pod.want = "seat";
    for (const o of [pod.body, pod.walker, pod.handL, pod.handR, pod.logo, pod.mug, pod.bubble]) o.setVisible(false);
    pod.walker.setAlpha(1);
    pod.laptop.setTexture("laptop-closed").setPosition(pod.cx - 6, pod.ty + 23).clearTint();
    pod.name.set("");
    pod.detail.set("");
  }

  private updateDetail(pod: Pod) {
    const a = pod.agent;
    pod.detail.set(a && a.status === "working" && a.detail && pod.mode === "seated" ? a.detail : "", 12);
  }

  // ---- Efectos ----------------------------------------------------------------------

  private headPosition(pod: Pod): Point {
    if (pod.mode === "seated") return [pod.cx, pod.ty + 6];
    return [pod.walker.x, pod.walker.y - STAND_H];
  }

  private confetti(pod: Pod) {
    const [hx, hy] = this.headPosition(pod);
    for (let i = 0; i < 16; i++) {
      const p = this.add
        .image(hx, hy, "px")
        .setTint(Phaser.Utils.Array.GetRandom(CONFETTI) as number)
        .setDepth(D.fx);
      const dx = (Math.random() - 0.5) * 30;
      this.tweens.chain({
        targets: p,
        tweens: [
          { x: hx + dx * 0.6, y: hy - 8 - Math.random() * 10, duration: 260, ease: "Quad.easeOut" },
          { x: hx + dx, y: hy + 14 + Math.random() * 10, alpha: 0, duration: 700, ease: "Quad.easeIn" },
        ],
        onComplete: () => p.destroy(),
      });
    }
  }

  /**
   * Un sobre vuela de quien delega al ayudante ("sent") o de vuelta ("returned").
   * Quien delega se busca por fuente y carpeta: el servidor MCP no conoce su id.
   */
  private flyEnvelope(d: Delegation) {
    const helper = this.pods.find((p) => p.agent?.id === d.to);
    const candidates = this.pods.filter((p) => p.agent && p.agent.source === d.from && p !== helper);
    const requester =
      candidates.find((p) => p.agent!.cwd === d.cwd && ACTIVE.includes(p.agent!.status)) ??
      candidates.find((p) => p.agent!.cwd === d.cwd) ??
      candidates.sort((a, b) => b.agent!.updatedAt - a.agent!.updatedAt)[0];
    if (!helper || !requester) return;

    const [from, to] = d.phase === "sent" ? [requester, helper] : [helper, requester];
    const env = this.add.image(0, 0, "envelope").setDepth(D.fx).setOrigin(0.5);
    // Seguimos la posición en cada cuadro: el ayudante puede estar entrando por la puerta.
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1100,
      ease: "Sine.easeInOut",
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        const [x0, y0] = this.headPosition(from);
        const [x1, y1] = this.headPosition(to);
        const arc = Math.sin(t * Math.PI) * 18;
        env.setPosition(Math.round(x0 + (x1 - x0) * t), Math.round(y0 - 6 + (y1 - y0) * t - arc));
      },
      onComplete: () => {
        env.destroy();
        if (d.phase === "returned") this.confetti(requester);
      },
    });
  }

  private smoke(pod: Pod) {
    const x = pod.cx - 4 + Math.floor(Math.random() * 8);
    const y = pod.ty + 18;
    const shade = Phaser.Utils.Array.GetRandom([0x9ca3af, 0x6b7280, 0xd1d5db]) as number;
    const p = this.add.image(x, y, "px2").setTint(shade).setDepth(D.fx).setAlpha(0.9);
    this.tweens.add({
      targets: p,
      y: y - 10 - Math.random() * 6,
      x: x + (Math.random() - 0.5) * 6,
      alpha: 0,
      duration: 1100,
      onComplete: () => p.destroy(),
    });
  }

  // ---- Gato ---------------------------------------------------------------------------

  private buildCat() {
    const img = this.add.image(300, 104, "cat-sleep").setOrigin(0.5, 1).setDepth(D.cat);
    this.cat = { img, mode: "sleep", until: this.time.now + 8000, onDesk: null };
  }

  private catSpots(): CatSpot[] {
    const floor: CatSpot[] = [
      [20, 104], [100, 104], [180, 104], [300, 104], [60, 174], [160, 174], [250, 174],
    ].map(([x, y]) => ({ x, y, desk: null }));
    // A los gatos les encanta dormir en escritorios vacíos (cuentan doble).
    const desks: CatSpot[] = this.pods
      .filter((p) => !p.agent && !p.leaving)
      .map((p) => ({ x: p.cx + 2, y: p.ty + 25, desk: p }));
    return [...floor, ...desks, ...desks];
  }

  private moveCat() {
    const cat = this.cat;
    const target = Phaser.Utils.Array.GetRandom(this.catSpots()) as CatSpot;
    const dist = Phaser.Math.Distance.Between(cat.img.x, cat.img.y, target.x, target.y);
    cat.mode = "walk";
    cat.onDesk = null;
    cat.img.setFlipX(target.x < cat.img.x);
    this.tweens.add({
      targets: cat.img,
      x: target.x,
      y: target.y,
      duration: Math.max(200, (dist / 22) * 1000),
      onComplete: () => {
        // Si mientras caminaba alguien ocupó ese escritorio, sigue de largo.
        if (target.desk?.agent) return this.moveCat();
        cat.onDesk = target.desk;
        const sleepy = target.desk !== null || Math.random() < 0.4;
        cat.mode = sleepy ? "sleep" : "sit";
        cat.img.setTexture(sleepy ? "cat-sleep" : "cat-sit");
        cat.until = this.time.now + (sleepy ? 15_000 + Math.random() * 20_000 : 4_000 + Math.random() * 5_000);
      },
    });
  }

  /** Si el gato duerme en un escritorio que alguien va a usar, se baja. */
  private shooCat(pod: Pod) {
    if (this.cat?.onDesk === pod && this.cat.mode !== "walk") this.moveCat();
  }

  // ---- Animación --------------------------------------------------------------------

  private tick() {
    this.tickCount++;
    const now = this.time.now;

    for (const pod of this.pods) {
      if (!pod.agent || !pod.look) continue;
      if (pod.mode === "seated") {
        if (now >= pod.nextBlink) {
          pod.blinkUntil = now + 140;
          pod.nextBlink = now + 2500 + Math.random() * 3500;
        }
        pod.body.setTexture(bodyTexture(this, pod.look, now < pod.blinkUntil));
      } else {
        const walking = pod.mode === "walking";
        const pose = walking ? (this.tickCount % 2 ? "stepA" : "stepB") : "stand";
        pod.walker.setTexture(standingTexture(this, pod.look, pose));
      }
      this.renderPod(pod);
      this.updateDetail(pod);
    }

    // Gato.
    const cat = this.cat;
    if (cat.mode === "walk") {
      cat.img.setTexture(this.tickCount % 2 ? "cat-walk-a" : "cat-walk-b");
    } else if (now >= cat.until || cat.onDesk?.agent) {
      this.moveCat();
    }

    // Flecha sobre el agente seleccionado.
    const sel = this.pods.find((p) => p.agent && p.agent.id === store.selected);
    if (sel) {
      const [hx, hy] = this.headPosition(sel);
      this.arrow.setPosition(hx, hy - 7 - (Math.floor(this.tickCount / 3) % 2)).setVisible(true);
    } else {
      this.arrow.setVisible(false);
    }
  }

  private renderPod(pod: Pod) {
    const agent = pod.agent;
    if (!agent || pod.leaving) return;
    const t = this.tickCount;
    const seated = pod.mode === "seated";
    const handY = pod.ty + 21;

    if (seated) {
      if (agent.status === "working") {
        // Tecleando.
        const alt = Math.random() < 0.5;
        pod.handL.y = handY - (alt ? 1 : 0);
        pod.handR.y = handY - (alt ? 0 : 1);
        pod.logo.setAlpha(t % 2 ? 1 : 0.6);
        pod.body.y = pod.ty + 6;
      } else {
        pod.handL.y = handY;
        pod.handR.y = handY;
        // Respiración lenta.
        pod.body.y = pod.ty + 6 + (Math.floor(t / 12) % 2);
      }
      // Error: la laptop parpadea en rojo y echa humo.
      if (agent.status === "error") {
        pod.laptop.setTint(t % 4 < 2 ? 0xff7070 : 0xffffff);
        if (t % 3 === 0) this.smoke(pod);
      }
    }

    // Burbuja según el estado.
    let bubble: string | null = null;
    switch (agent.status) {
      case "thinking":
        bubble = `bubble-dots-${(Math.floor(t / 3) % 3) + 1}`;
        break;
      case "waiting":
        bubble = "bubble-alert";
        break;
      case "done":
        bubble = seated ? "bubble-check" : null;
        break;
      case "error":
        bubble = "bubble-error";
        break;
      case "idle":
        // Si lleva más de un minuto sentado sin hacer nada, se duerme.
        bubble = seated && Date.now() - agent.updatedAt > 60_000 ? "bubble-zz" : null;
        break;
      default:
        bubble = null;
    }
    if (bubble) {
      const [hx, hy] = this.headPosition(pod);
      const bob = agent.status === "waiting" ? Math.floor(t / 3) % 2 : 0;
      pod.bubble.setTexture(bubble).setPosition(hx + 5, hy - 11 - bob).setVisible(true);
    } else {
      pod.bubble.setVisible(false);
    }
  }
}
