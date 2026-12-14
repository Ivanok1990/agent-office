import Phaser from "phaser";

/**
 * Arte pixel definido como mapas de texto: cada carácter es un píxel y
 * la paleta dice su color ("." = transparente). Así el arte vive en el
 * código, pesa casi nada y se puede editar sin abrir Aseprite.
 */

type Palette = Record<string, string>;

export function paint(scene: Phaser.Scene, key: string, rows: string[], pal: Palette): string {
  if (scene.textures.exists(key)) return key;
  const w = Math.max(...rows.map((r) => r.length));
  const tex = scene.textures.createCanvas(key, w, rows.length)!;
  const ctx = tex.getContext();
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      const color = pal[c];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }),
  );
  tex.refresh();
  return key;
}

/** Textura dibujada a mano con el contexto 2D (para piezas grandes o repetitivas). */
export function canvas(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Phaser.Textures.CanvasTexture {
  let existing = scene.textures.exists(key) ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture) : null;
  // Pared, piso y alfombra cambian de tamaño con la ventana: si no coincide, se rehace.
  if (existing && (existing.width !== w || existing.height !== h)) {
    scene.textures.remove(key);
    existing = null;
  }
  existing ??= scene.textures.createCanvas(key, w, h)!;
  const ctx = existing.getContext();
  ctx.clearRect(0, 0, w, h);
  draw(ctx);
  existing.refresh();
  return existing;
}

export function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Generador pseudoaleatorio con semilla: la oficina siempre se ve igual. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---- Personajes ---------------------------------------------------------------

// 14x16. Ojos de 2 px de alto, cachetes y boca.
const BODY_SHORT = [
  "....hhhhhh....",
  "...hhhhhhhh...",
  "..hhhhhhhhhh..",
  "..hhhhhhhhhh..",
  "..hssssssssh..",
  "..hssessessh..",
  "..hssessessh..",
  "..hsbsmmsbsh..",
  "...ssssssss...",
  ".....ssss.....",
  "...DSSccSSD...",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
];

const BODY_LONG = [
  "....hhhhhh....",
  "...hhhhhhhh...",
  "..hhhhhhhhhh..",
  "..hhhhhhhhhh..",
  "..hssssssssh..",
  "..hssessessh..",
  "..hssessessh..",
  "..hsbsmmsbsh..",
  "..hssssssssh..",
  "..hh.ssss.hh..",
  "..hDSSccSSDh..",
  ".DhSSSSSSSShD.",
  ".DhSSSSSSSShD.",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
  ".DSSSSSSSSSSD.",
];

// Parpadeo: la fila de arriba de los ojos se vuelve piel y la de abajo una línea.
const blink = (rows: string[]) =>
  rows.map((r, y) => (y === 5 ? r.replace(/e/g, "s") : r.replace(/e/g, "k")));

export const HAIR = ["#2b1d16", "#5a3825", "#8a5a2b", "#d9a441", "#3a3a4a", "#b5493a"];
export const SKIN: [string, string][] = [
  ["#f5d0b0", "#d9a888"],
  ["#e0ac85", "#c28d68"],
  ["#b97b52", "#99613e"],
  ["#8a5638", "#6e4029"],
];
export const SHIRT: Record<string, [string, string]> = {
  "claude-code": ["#d97757", "#a9563c"],
  opencode: ["#5b8def", "#3f66b5"],
  codex: ["#14b8a6", "#0f8378"],
  other: ["#5fb37a", "#3e8456"],
};

export interface Look {
  hair: number;
  skin: number;
  long: boolean;
  shirt: string;
}

export function lookFor(agentId: string, source: string): Look {
  const h = hash(agentId);
  return {
    hair: h % HAIR.length,
    skin: (h >>> 8) % SKIN.length,
    long: ((h >>> 16) & 1) === 1,
    shirt: SHIRT[source] ? source : "other",
  };
}

export function bodyTexture(scene: Phaser.Scene, look: Look, closedEyes: boolean): string {
  const key = `body-${look.hair}-${look.skin}-${look.long ? "l" : "s"}-${look.shirt}-${closedEyes ? "b" : "o"}`;
  const [skin, skinShade] = SKIN[look.skin];
  const [shirt, shirtShade] = SHIRT[look.shirt];
  const base = look.long ? BODY_LONG : BODY_SHORT;
  return paint(scene, key, closedEyes ? blink(base) : base, {
    h: HAIR[look.hair],
    s: skin,
    k: skinShade,
    e: "#1d1b2c",
    m: "#b8605a",
    b: "#f0a0a0",
    S: shirt,
    D: shirtShade,
    c: "#f2efe6",
  });
}

// De pie: el mismo torso + manos + piernas. Tres cuadros: quieto y dos pasos.
const LEGS: Record<"stand" | "stepA" | "stepB", string[]> = {
  stand: ["..PPPPPPPPPP..", "..PPPP..PPPP..", "..PPPP..PPPP..", "..oooo..oooo.."],
  stepA: ["..PPPPPPPPPP..", "..PPPP..PPPP..", "..oooo..PPPP..", "........oooo.."],
  stepB: ["..PPPPPPPPPP..", "..PPPP..PPPP..", "..PPPP..oooo..", "..oooo........"],
};
export type Pose = keyof typeof LEGS;

export function standingTexture(scene: Phaser.Scene, look: Look, pose: Pose): string {
  const key = `stand-${look.hair}-${look.skin}-${look.long ? "l" : "s"}-${look.shirt}-${pose}`;
  const [skin, skinShade] = SKIN[look.skin];
  const [shirt, shirtShade] = SHIRT[look.shirt];
  const base = look.long ? BODY_LONG : BODY_SHORT;
  const rows = [...base, ".sSSSSSSSSSSs.", ...LEGS[pose]];
  return paint(scene, key, rows, {
    h: HAIR[look.hair],
    s: skin,
    k: skinShade,
    e: "#1d1b2c",
    m: "#b8605a",
    b: "#f0a0a0",
    S: shirt,
    D: shirtShade,
    c: "#f2efe6",
    P: "#2f3550",
    o: "#1d1b2c",
  });
}

/** Mano con un poco de manga encima. */
export function handTexture(scene: Phaser.Scene, look: Look): string {
  const [skin] = SKIN[look.skin];
  const [, shirtShade] = SHIRT[look.shirt];
  return paint(scene, `hand-${look.skin}-${look.shirt}`, ["DD", "ss"], { D: shirtShade, s: skin });
}

// ---- Muebles y objetos ----------------------------------------------------------

export function makeStaticSprites(scene: Phaser.Scene) {
  paint(
    scene,
    "chair",
    [
      "..cccccccccccc..",
      ".cHHHHHHHHHHHHc.",
      ".cCCCCCCCCCCCCc.",
      ".cCCCCCCCCCCCCc.",
      ".cCCCCCCCCCCCCc.",
      ".cCCCCCCCCCCCCc.",
      ".cCCCCCCCCCCCCc.",
      ".cCCCCCCCCCCCCc.",
      "..cccccccccccc..",
    ],
    { c: "#1e1f30", C: "#34375a", H: "#44487a" },
  );

  paint(
    scene,
    "laptop-open",
    [
      "oooooooooooo",
      "oGGGGGGGGGGo",
      "oggggggggggo",
      "oggggggggggo",
      "oggggggggggo",
      "OOOOOOOOOOOO",
    ],
    { o: "#5d6477", G: "#c9d0dc", g: "#aeb6c6", O: "#3b4050" },
  );
  paint(scene, "laptop-closed", ["GGGGGGGGGGGG", "OOOOOOOOOOOO"], { G: "#aeb6c6", O: "#3b4050" });

  paint(scene, "mug", ["cccc.", "wwwwh", "wwwwh", "wwww."], {
    c: "#5b3a29",
    w: "#e8e4da",
    h: "#bfb9ab",
  });

  paint(scene, "px", ["#"], { "#": "#ffffff" });
  paint(scene, "px2", ["##", "##"], { "#": "#ffffff" });

  // Escritorio: superficie, borde, frente con cajón y patas.
  canvas(scene, "desk", 36, 15, (ctx) => {
    rect(ctx, "#d99a5f", 0, 0, 36, 1);
    rect(ctx, "#c08552", 0, 1, 36, 4);
    rect(ctx, "#7a4a2a", 0, 5, 36, 1);
    rect(ctx, "#9c6238", 0, 6, 36, 6);
    rect(ctx, "#7a4a2a", 23, 7, 11, 4);
    rect(ctx, "#a8703f", 24, 8, 9, 2);
    rect(ctx, "#e8c07a", 28, 8, 1, 1);
    rect(ctx, "#5e3a22", 1, 12, 3, 3);
    rect(ctx, "#5e3a22", 32, 12, 3, 3);
  });

  // Burbujas de estado (11x8).
  const bubble = (key: string, icon: [number, number, string][]) => {
    const rows = [
      ".#########.",
      "#wwwwwwwww#",
      "#wwwwwwwww#",
      "#wwwwwwwww#",
      "#wwwwwwwww#",
      ".###ww####.",
      "...#w#.....",
      "...##......",
    ].map((r) => [...r]);
    icon.forEach(([x, y, c]) => (rows[y][x] = c));
    paint(scene, key, rows.map((r) => r.join("")), {
      "#": "#2a2540",
      w: "#f7f4ec",
      a: "#4a4560", // puntos
      p: "#9b5de5", // alerta
      g: "#2f9e5b", // check
      r: "#d64545", // error
      z: "#6b7fd7", // dormido
    });
  };
  bubble("bubble-dots-1", [[3, 3, "a"]]);
  bubble("bubble-dots-2", [[3, 3, "a"], [5, 3, "a"]]);
  bubble("bubble-dots-3", [[3, 3, "a"], [5, 3, "a"], [7, 3, "a"]]);
  bubble("bubble-alert", [[5, 1, "p"], [5, 2, "p"], [5, 4, "p"]]);
  bubble("bubble-check", [[3, 3, "g"], [4, 4, "g"], [5, 3, "g"], [6, 2, "g"], [7, 1, "g"]]);
  bubble("bubble-error", [[4, 1, "r"], [6, 1, "r"], [5, 2, "r"], [4, 3, "r"], [6, 3, "r"], [3, 4, "r"], [7, 4, "r"]]);
  bubble("bubble-zz", [[3, 1, "z"], [4, 1, "z"], [4, 2, "z"], [3, 3, "z"], [4, 3, "z"], [6, 2, "z"], [7, 2, "z"], [7, 3, "z"], [6, 4, "z"], [7, 4, "z"]]);

  // Sobre de una tarea delegada (7x5).
  paint(scene, "envelope", ["#######", "##www##", "#w###w#", "#wwwww#", "#######"], {
    "#": "#2a2540",
    w: "#f7f4ec",
  });

  // Flecha de selección (5x4).
  paint(scene, "arrow", ["#####", ".###.", "..#..", "....."], { "#": "#facc15" });

  // Puerta de la oficina (16x26).
  paint(
    scene,
    "door",
    [
      "ffffffffffffffff",
      "fddddddddddddddf",
      "fdwwwwwwwwwwwwdf",
      "fdwggggggggggwdf",
      "fdwggggggggggwdf",
      "fdwggggggggggwdf",
      "fdwwwwwwwwwwwwdf",
      "fddddddddddddddf",
      "fdDDDDDDDDDDDDdf",
      "fdDddddddddddDdf",
      "fdDddddddddddDdf",
      "fdDddddddddddDdf",
      "fdDDDDDDDDDDDDdf",
      "fddddddddddddddf",
      "fddddddddddkKddf",
      "fddddddddddddddf",
      "fdDDDDDDDDDDDDdf",
      "fdDddddddddddDdf",
      "fdDddddddddddDdf",
      "fdDddddddddddDdf",
      "fdDddddddddddDdf",
      "fdDDDDDDDDDDDDdf",
      "fddddddddddddddf",
      "fddddddddddddddf",
      "fddddddddddddddf",
      "ffffffffffffffff",
    ],
    { f: "#2a2540", d: "#8f5a34", D: "#7a4a2a", w: "#6b4226", g: "#a9d8ef", k: "#e8c07a", K: "#b38a45" },
  );

  // Gato naranja: sentado, caminando (2 cuadros) y durmiendo.
  const catPal = { o: "#e0913a", d: "#b86f25", e: "#1d1b2c", n: "#f0a0a0", w: "#f6e3c8" };
  paint(scene, "cat-sit", [
    "........o.o.",
    "........ooo.",
    "........oeoe",
    "........ooon",
    "...ddoooooo.",
    "o.ooooooowo.",
    ".dooooooowo.",
    "..o.o..o.o..",
  ], catPal);
  paint(scene, "cat-walk-a", [
    "........o.o.",
    "........ooo.",
    "........oeoe",
    "o.......ooon",
    ".o.ddoooooo.",
    "..oooooooo..",
    "..ooodoooo..",
    "..o..o.o..o.",
  ], catPal);
  paint(scene, "cat-walk-b", [
    "........o.o.",
    "........ooo.",
    "........oeoe",
    ".o......ooon",
    "o..ddoooooo.",
    "..oooooooo..",
    "..ooodoooo..",
    ".o.o....oo..",
  ], catPal);
  paint(scene, "cat-sleep", [
    "............",
    "............",
    "............",
    ".......o.o..",
    "..dddoooooo.",
    ".oooooooeoo.",
    "ooooooooooo.",
    ".ooooooooo..",
  ], { ...catPal, e: "#b86f25" });

  paint(
    scene,
    "plant",
    [
      "....l..l....",
      "..l.lL.l.l..",
      "...lLlL.l...",
      ".l.lLLLll...",
      "..llLlLLll..",
      ".llLllLlLll.",
      "..lLllllLl..",
      "...lllLll...",
      "...PPPPPP...",
      "...pppppp...",
      "...pppppp...",
      "....pppp....",
    ],
    { l: "#3f8a4a", L: "#6cc16f", P: "#d07a5a", p: "#a95a40" },
  );

  paint(
    scene,
    "cooler",
    [
      "...bbbb...",
      "..bBbbbb..",
      "..bBbbbb..",
      "..bbbbbb..",
      "...bbbb...",
      "..wwwwww..",
      "..wwwwww..",
      "..wrwwbw..",
      "..wwwwww..",
      "..gggggg..",
      "..wwwwww..",
      "..wwwwww..",
      "..wwwwww..",
      "..wwwwww..",
      "..gggggg..",
      "..g....g..",
    ],
    { b: "#8fd3f4", B: "#c9ecfb", w: "#e6e8ee", g: "#9aa0b0", r: "#d64545" },
  );

  paint(
    scene,
    "clock",
    [
      "..ooooo..",
      ".owwwwwo.",
      "owwwwwwwo",
      "owwwwwwwo",
      "owwwwwwwo",
      "owwwwwwwo",
      "owwwwwwwo",
      ".owwwwwo.",
      "..ooooo..",
    ],
    { o: "#2a2540", w: "#f2efe6" },
  );

  // Librero con libros de colores (siempre los mismos gracias a la semilla).
  canvas(scene, "bookshelf", 24, 34, (ctx) => {
    const rand = seeded(7);
    const books = ["#c0504d", "#4f81bd", "#9bbb59", "#f2c14e", "#8064a2", "#4bacc6", "#e07b39"];
    rect(ctx, "#6b4226", 0, 0, 24, 34);
    rect(ctx, "#4a2e1b", 2, 2, 20, 30);
    for (const shelfY of [10, 20, 30]) {
      rect(ctx, "#8a5a34", 2, shelfY, 20, 2);
      let x = 3;
      while (x < 21) {
        const w = rand() < 0.3 ? 1 : 2;
        const h = 5 + Math.floor(rand() * 3);
        if (rand() < 0.12) {
          x += 2;
          continue;
        }
        rect(ctx, books[Math.floor(rand() * books.length)], x, shelfY - h, w, h);
        x += w;
      }
    }
    rect(ctx, "#8a5a34", 0, 0, 24, 1);
  });
}

// ---- Ambiente -------------------------------------------------------------------

export function drawWall(scene: Phaser.Scene, w: number, h: number) {
  canvas(scene, "wall", w, h, (ctx) => {
    rect(ctx, "#3d3a5c", 0, 0, w, h);
    rect(ctx, "#33304f", 0, 0, w, 3);
    for (let x = 16; x < w; x += 32) rect(ctx, "#36334f", x, 3, 1, h - 10);
    rect(ctx, "#4a4670", 0, h - 13, w, 1); // moldura
    rect(ctx, "#57537e", 0, h - 5, w, 1);
    rect(ctx, "#2a2740", 0, h - 4, w, 4); // zócalo
  });
}

export function drawFloor(scene: Phaser.Scene, w: number, h: number) {
  canvas(scene, "floor", w, h, (ctx) => {
    const rand = seeded(42);
    const plank = 6;
    for (let y = 0; y < h; y += plank) {
      const row = y / plank;
      rect(ctx, row % 2 ? "#6b4a3a" : "#674636", 0, y, w, plank);
      rect(ctx, "#4f3529", 0, y + plank - 1, w, 1);
      let x = Math.floor(rand() * 40);
      while (x < w) {
        rect(ctx, "#4f3529", x, y, 1, plank - 1);
        if (rand() < 0.5) rect(ctx, "#77523f", x + 6 + Math.floor(rand() * 20), y + 2, 2, 1);
        x += 36 + Math.floor(rand() * 30);
      }
    }
    rect(ctx, "#2e2030", 0, 0, w, 2); // sombra del zócalo
  });
}

export function drawRug(scene: Phaser.Scene, key: string, w: number, h: number) {
  canvas(scene, key, w, h, (ctx) => {
    rect(ctx, "#2c4450", 0, 0, w, h);
    rect(ctx, "#3c5a66", 1, 1, w - 2, h - 2);
    rect(ctx, "#4d7180", 3, 3, w - 6, 1);
    rect(ctx, "#4d7180", 3, h - 4, w - 6, 1);
    rect(ctx, "#4d7180", 3, 3, 1, h - 6);
    rect(ctx, "#4d7180", w - 4, 3, 1, h - 6);
  });
}

/** Ventana con el cielo según la hora local: día, atardecer o noche. */
export function drawWindow(scene: Phaser.Scene, key: string, hour: number, seed: number) {
  const W = 30;
  const H = 21;
  const sky =
    hour >= 6 && hour < 17
      ? ["#6ec6f0", "#8fd3f4", "#b5e3f8"]
      : hour >= 17 && hour < 19
        ? ["#5b4a8a", "#c76b7a", "#f2a65a"]
        : ["#141a38", "#1b2348", "#232d5a"];
  canvas(scene, key, W, H, (ctx) => {
    rect(ctx, "#2a2540", 0, 0, W, H);
    const gh = H - 4;
    sky.forEach((c, i) => rect(ctx, c, 2, 2 + Math.floor((gh * i) / 3), W - 4, Math.ceil(gh / 3)));
    const rand = seeded(seed);
    if (sky[0] === "#141a38") {
      for (let i = 0; i < 6; i++) rect(ctx, "#e8e6ff", 3 + Math.floor(rand() * (W - 6)), 3 + Math.floor(rand() * 9), 1, 1);
      rect(ctx, "#f2efe6", W - 9, 4, 3, 3);
      rect(ctx, "#141a38", W - 8, 4, 2, 2);
    } else if (sky[0] === "#6ec6f0") {
      const cx = 4 + Math.floor(rand() * 10);
      rect(ctx, "#ffffff", cx, 6, 6, 2);
      rect(ctx, "#ffffff", cx + 2, 5, 3, 1);
    }
    rect(ctx, "#2a2540", W / 2 - 1, 2, 2, gh); // parteluz
    rect(ctx, "#2a2540", 2, 2 + Math.floor(gh / 2), W - 4, 1);
    rect(ctx, "#8a86b0", 0, H - 2, W, 2); // repisa
    rect(ctx, "#b5b1d6", 0, H - 2, W, 1);
  });
}

export function drawWhiteboard(scene: Phaser.Scene) {
  canvas(scene, "whiteboard", 62, 28, (ctx) => {
    rect(ctx, "#8a8fa3", 0, 0, 62, 26);
    rect(ctx, "#f4f6f8", 1, 1, 60, 24);
    rect(ctx, "#e3e7ec", 1, 24, 60, 1);
    // Gráfica de barras y una línea, como de reunión de estado.
    const bars = [4, 6, 5, 8, 7, 10];
    bars.forEach((b, i) => rect(ctx, i % 2 ? "#5b8def" : "#d97757", 8 + i * 4, 21 - b, 3, b));
    const line = [16, 15, 13, 14, 11, 9, 8];
    line.forEach((y, i) => i && rect(ctx, "#2f9e5b", 36 + i * 3, Math.min(y, line[i - 1]), 3, 1));
    rect(ctx, "#2a2540", 7, 21, 24, 1);
    rect(ctx, "#6b7080", 18, 26, 26, 2); // repisa de marcadores
    rect(ctx, "#d64545", 22, 25, 4, 1);
    rect(ctx, "#5b8def", 28, 25, 4, 1);
  });
}
