import Phaser from "phaser";

/**
 * Fuente pixel 3x5 propia (solo mayúsculas). Al ser bitmap se ve nítida
 * a cualquier escala, a diferencia del texto del navegador.
 */
const GLYPHS: Record<string, string[]> = {
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: [".##", "#..", "#..", "#..", ".##"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: [".##", "#..", "#.#", "#.#", ".##"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  J: ["..#", "..#", "..#", "#.#", ".#."],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  N: ["##.", "#.#", "#.#", "#.#", "#.#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
  P: ["##.", "#.#", "##.", "#..", "#.."],
  Q: [".#.", "#.#", "#.#", "##.", ".##"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: [".##", "#..", ".#.", "..#", "##."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
  W: ["#.#", "#.#", "###", "###", "#.#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Y: ["#.#", "#.#", ".#.", ".#.", ".#."],
  Z: ["###", "..#", ".#.", "#..", "###"],
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["##.", "..#", ".#.", "#..", "###"],
  "3": ["##.", "..#", ".#.", "..#", "##."],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "##.", "..#", "##."],
  "6": [".##", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", ".#.", ".#.", ".#."],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "##."],
  "-": ["...", "...", "###", "...", "..."],
  _: ["...", "...", "...", "...", "###"],
  ".": ["...", "...", "...", "...", ".#."],
  ",": ["...", "...", "...", ".#.", "#.."],
  ":": ["...", ".#.", "...", ".#.", "..."],
  "!": [".#.", ".#.", ".#.", "...", ".#."],
  "?": ["##.", "..#", ".#.", "...", ".#."],
  "/": ["..#", "..#", ".#.", "#..", "#.."],
  "(": [".#.", "#..", "#..", "#..", ".#."],
  ")": [".#.", "..#", "..#", "..#", ".#."],
  "+": ["...", ".#.", "###", ".#.", "..."],
  "…": ["...", "...", "...", "...", "#.#"],
  " ": ["...", "...", "...", "...", "..."],
};

const CHARS = Object.keys(GLYPHS).join("");
const CELL_W = 4; // 3 px de glifo + 1 de separación
const CELL_H = 5;
export const FONT_KEY = "pixel";

export function registerPixelFont(scene: Phaser.Scene) {
  if (scene.cache.bitmapFont.exists(FONT_KEY)) return;
  const tex = scene.textures.createCanvas(`${FONT_KEY}-img`, CHARS.length * CELL_W, CELL_H)!;
  const ctx = tex.getContext();
  ctx.fillStyle = "#ffffff";
  [...CHARS].forEach((ch, i) => {
    GLYPHS[ch].forEach((row, y) =>
      [...row].forEach((p, x) => p === "#" && ctx.fillRect(i * CELL_W + x, y, 1, 1)),
    );
  });
  tex.refresh();
  scene.cache.bitmapFont.add(
    FONT_KEY,
    Phaser.GameObjects.RetroFont.Parse(scene, {
      image: `${FONT_KEY}-img`,
      width: CELL_W,
      height: CELL_H,
      chars: CHARS,
      charsPerRow: CHARS.length,
      "spacing.x": 0,
      "spacing.y": 0,
      "offset.x": 0,
      "offset.y": 0,
      lineSpacing: 0,
    } as unknown as Phaser.Types.GameObjects.BitmapText.RetroFontConfig),
  );
}

/** Normaliza el texto a lo que la fuente sabe dibujar. */
export function toFontText(s: string, max?: number): string {
  let t = [...s.toUpperCase()].map((c) => (GLYPHS[c] ? c : c === "=" ? "-" : "?")).join("");
  if (max && t.length > max) t = t.slice(0, max - 1) + "…";
  return t;
}

/** Texto con sombra de 1 px, centrado horizontalmente en x. */
export class PixelLabel {
  private shadow: Phaser.GameObjects.BitmapText;
  private text: Phaser.GameObjects.BitmapText;

  constructor(
    scene: Phaser.Scene,
    private x: number,
    private y: number,
    color: number,
    shadowColor = 0x15121f,
  ) {
    this.shadow = scene.add.bitmapText(x, y + 1, FONT_KEY, "").setTint(shadowColor);
    this.text = scene.add.bitmapText(x, y, FONT_KEY, "").setTint(color);
  }

  set(value: string, max?: number) {
    const t = toFontText(value, max);
    this.text.setText(t);
    this.shadow.setText(t);
    // Restamos la separación final y redondeamos para no caer entre píxeles.
    const w = Math.max(0, t.length * CELL_W - 1);
    const left = Math.round(this.x - w / 2);
    this.text.setPosition(left, this.y);
    this.shadow.setPosition(left, this.y + 1);
    return this;
  }

  setColor(color: number) {
    this.text.setTint(color);
    return this;
  }

  setDepth(d: number) {
    this.shadow.setDepth(d);
    this.text.setDepth(d);
    return this;
  }
}
