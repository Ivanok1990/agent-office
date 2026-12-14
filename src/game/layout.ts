/**
 * Distribución de la oficina según el tamaño de la ventana.
 *
 * El juego siempre se escala por números enteros (x1, x2, x3...) para que los
 * píxeles sean nítidos. Para no dejar franjas negras, el mundo crece hasta
 * llenar la ventana y los escritorios se reparten en 4, 3 o 2 columnas: la que
 * deje verlos más grandes. Lo que sobra lo cubren el piso y la pared.
 */

export type Point = [number, number];

export interface Decor {
  key: string;
  x: number;
  y: number;
  depth: "decor" | "label";
}

export interface Layout {
  zoom: number;
  width: number;
  height: number;
  cols: number;
  /** Centro x de cada columna de escritorios. */
  colX: number[];
  /** y de referencia de cada fila de escritorios. */
  rowY: number[];
  /** Pasillos verticales entre escritorios por donde caminan. */
  corridors: number[];
  rug: { x: number; w: number };
  doorX: number;
  clock: Point;
  whiteboardX: number;
  windows: number[];
  decor: Decor[];
  /** Lugares de descanso frente a la pared (x sobre la franja). */
  breakSpots: number[];
  /** Lugares del piso donde el gato se echa. */
  catFloor: Point[];
}

export const WALL_H = 44;
export const STRIP_Y = 47;
const COL_W = 80;
const ROW_H = 62;
const FIRST_ROW = 50;
/** Escritorios necesarios: uno por agente (MAX_AGENTS en state.rs). */
const DESKS = 8;

const minWidth = (cols: number) => cols * COL_W;
const minHeight = (rows: number) => FIRST_ROW + rows * ROW_H + 6;

export function computeLayout(viewW: number, viewH: number): Layout {
  // Elegimos la cantidad de columnas que permita el zoom más grande.
  // Con empate gana la que tenga más columnas (la oficina clásica).
  let best = { cols: 4, zoom: 0, fit: 0 };
  for (const cols of [4, 3, 2]) {
    const rows = Math.ceil(DESKS / cols);
    const fit = Math.min(viewW / minWidth(cols), viewH / minHeight(rows));
    const zoom = Math.floor(fit);
    if (zoom > best.zoom || (zoom === best.zoom && zoom < 2 && fit > best.fit)) best = { cols, zoom, fit };
  }
  const { cols } = best;
  // Escala entera siempre que dé x2 o más. Si solo da x1 (celulares chicos,
  // demos incrustadas) usamos la escala exacta que llena el espacio: algún
  // píxel sale un poco más ancho, pero se ve mucho mejor que diminuto o recortado.
  const zoom = best.zoom >= 2 ? best.zoom : best.fit;
  const rows = Math.ceil(DESKS / cols);
  const width = Math.max(minWidth(cols), Math.floor(viewW / zoom));
  const height = Math.max(minHeight(rows), Math.floor(viewH / zoom));

  // Escritorios centrados. Si sobra alto, las filas se separan un poco
  // y el resto queda repartido arriba y abajo.
  const ox = Math.floor((width - minWidth(cols)) / 2);
  const extraH = height - minHeight(rows);
  const grow = Math.min(Math.floor(extraH / rows), 16);
  const top = FIRST_ROW + Math.floor((extraH - grow * rows) / 2);
  const colX = Array.from({ length: cols }, (_, i) => ox + COL_W / 2 + i * COL_W);
  const rowY = Array.from({ length: rows }, (_, i) => top + i * (ROW_H + grow));
  const corridors = Array.from({ length: cols - 1 }, (_, i) => ox + (i + 1) * COL_W);

  const wall = width >= 320 ? wideWall(width) : narrowWall(width);

  // El gato se echa entre filas, en los pasillos y en los bordes.
  const catFloor: Point[] = [];
  for (const ty of rowY) {
    for (const x of [ox + 20, ...corridors, ox + minWidth(cols) - 20]) catFloor.push([x, ty + 54]);
  }

  return {
    zoom, width, height, cols, colX, rowY, corridors,
    rug: { x: ox + 8, w: minWidth(cols) - 16 },
    ...wall,
    decor: [
      ...wall.decor,
      { key: "plant", x: 2, y: height - 14, depth: "label" },
      { key: "plant", x: width - 14, y: height - 14, depth: "label" },
    ],
    catFloor,
  };
}

type Wall = Pick<Layout, "doorX" | "clock" | "whiteboardX" | "windows" | "decor" | "breakSpots">;

/** Pared clásica (320 px o más): ventana, puerta, reloj, pizarra, librero, ventana, dispensador. */
function wideWall(width: number): Wall {
  const o = Math.floor((width - 320) / 2);
  const windows = [o + 40, o + 250];
  // Si sobra mucha pared, una ventana más de cada lado.
  if (o >= 52) windows.push(o - 36, o + 326);
  return {
    doorX: o + 80,
    clock: [o + 96, 10],
    whiteboardX: o + 129,
    windows,
    decor: [
      { key: "bookshelf", x: o + 206, y: 12, depth: "decor" },
      { key: "cooler", x: o + 286, y: 28, depth: "decor" },
      ...plants(width),
    ],
    breakSpots: [o + 55, o + 160, o + 218, o + 278],
  };
}

/**
 * Pared angosta (menos de 320 px). En 160 px entran, sin pisarse:
 * maceta 2-14 · puerta 16-32 · pizarra 35-97 · librero 100-124 · dispensador 128-138 · maceta 146-158.
 */
function narrowWall(width: number): Wall {
  const o = Math.floor((width - 160) / 2);
  // Con 48 px libres de cada lado entra una ventana (30 px) sin tocar las macetas.
  const windows = o >= 48 ? [o - 32, o + 162] : [];
  return {
    doorX: o + 24,
    clock: [o + 4, 8],
    whiteboardX: o + 35,
    windows,
    decor: [
      { key: "bookshelf", x: o + 100, y: 12, depth: "decor" },
      { key: "cooler", x: o + 128, y: 28, depth: "decor" },
      ...plants(width),
    ],
    breakSpots: [o + 66, o + 112, o + 124],
  };
}

/** Macetas en las cuatro esquinas, pegadas al borde de la ventana. */
function plants(width: number): Decor[] {
  return [
    { key: "plant", x: 2, y: 32, depth: "decor" },
    { key: "plant", x: width - 14, y: 32, depth: "decor" },
  ];
}

// La escena lee la distribución actual al crearse; main.ts la cambia al redimensionar.
let current: Layout = computeLayout(innerWidth, innerHeight);
export const getLayout = () => current;
export const setLayout = (l: Layout) => (current = l);

/** ¿Cambia algo que obligue a redibujar la escena? (el zoom solo no). */
export const sameWorld = (a: Layout, b: Layout) => a.width === b.width && a.height === b.height && a.cols === b.cols;
