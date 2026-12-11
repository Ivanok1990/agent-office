/**
 * Sonidos retro generados con WebAudio: sin archivos de audio.
 * El estado de silencio se guarda en localStorage.
 */

type Kind = "waiting" | "error" | "done";

const KEY = "agent-office:muted";
let ctx: AudioContext | null = null;

function readMuted(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

let muted = readMuted();

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(KEY, value ? "1" : "0");
  } catch {
    /* sin almacenamiento: solo dura esta sesión */
  }
}

function audio(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return null;
    }
  }
  // Algunos motores web arrancan el audio suspendido hasta el primer clic.
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// Desbloquea el audio con la primera interacción.
window.addEventListener("pointerdown", () => audio(), { once: true });

function tone(freq: number, start: number, dur: number, type: OscillatorType = "square", vol = 0.05) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function play(kind: Kind) {
  if (muted) return;
  switch (kind) {
    case "waiting": // "¡ding-ding!" para llamarte
      tone(988, 0, 0.09);
      tone(1319, 0.11, 0.16);
      break;
    case "error": // zumbido grave
      tone(196, 0, 0.14, "sawtooth", 0.04);
      tone(147, 0.16, 0.26, "sawtooth", 0.04);
      break;
    case "done": // arpegio alegre
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.12, "square", 0.035));
      break;
  }
}
