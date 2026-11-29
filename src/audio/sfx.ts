// Petits bruitages synthétisés en direct (Web Audio) : aucun fichier à télécharger.
// Le son démarre au premier toucher (règle des navigateurs) et se coupe dans le menu ☰.
export type Sfx =
  | 'ui'
  | 'tap'
  | 'coin'
  | 'bell'
  | 'sparkle'
  | 'swish'
  | 'click'
  | 'tweet'
  | 'boing'
  | 'rustle'
  | 'sweep'
  | 'drop'
  | 'happy'
  | 'meh'
  | 'grumble'
  | 'fanfare'
  | 'hammer'
  | 'build'
  // Ouverture des boosters
  | 'rip'
  | 'tear'
  | 'thud'
  | 'cards'
  | 'riser'
  | 'flip'
  | 'reveal'
  | 'epic'
  | 'legend'
  | 'newcard';

const KEY = 'pd-sound';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let on = readPref();
const last = new Map<Sfx, number>();
/** Écart minimal entre deux fois le même son (s) : dix ventes d'un coup ne font pas un vacarme */
const GAP: Partial<Record<Sfx, number>> = { coin: 0.14, drop: 0.5, ui: 0.05, rip: 0.045, hammer: 0.3 };

function readPref() {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function soundOn() {
  return on;
}

/** La sortie son, quand elle tourne (pour la musique). */
export function audioOut() {
  return on && ctx && master && ctx.state === 'running' ? { ctx, master } : null;
}

export function setSound(v: boolean) {
  on = v;
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* navigation privée : tant pis, le réglage dure la session */
  }
  if (v) unlock();
  else void ctx?.suspend();
}

function unlock() {
  if (!on) return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.3;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended' && !document.hidden) void ctx.resume();
}

if (typeof window !== 'undefined') {
  addEventListener('pointerdown', unlock, { capture: true });
  addEventListener('keydown', unlock, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else if (on) void ctx.resume();
  });
  // Un tout petit clic sur chaque bouton de l'interface
  addEventListener('click', (e) => (e.target as Element | null)?.closest?.('button') && sfx('ui'), { capture: true });
}

type ToneOpt = { type?: OscillatorType; vol?: number; to?: number; attack?: number };
function tone(freq: number, t0: number, dur: number, { type = 'sine', vol = 0.3, to, attack = 0.005 }: ToneOpt = {}) {
  const c = ctx!;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master!);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

type NoiseOpt = { freq?: number; to?: number; q?: number; vol?: number; kind?: BiquadFilterType; attack?: number };
function noise(t0: number, dur: number, { freq = 2000, to, q = 1, vol = 0.25, kind = 'bandpass', attack = 0.01 }: NoiseOpt = {}) {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = kind;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t0);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(master!);
  s.start(t0, Math.random() * 0.5, dur + 0.05);
}

/** Petite vibration du téléphone (Android ; suit le réglage du son). */
export function buzz(pattern: number | number[]) {
  if (!on) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* pas de vibreur */
  }
}

/**
 * Joue un bruitage (rien si le son est coupé ou pas encore autorisé).
 * `k` module certains sons : avancée de la déchirure (0..1), rareté (0..4), durée de la montée (s).
 */
export function sfx(name: Sfx, delay = 0, k = 1) {
  if (!on || !ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (now - (last.get(name) ?? -9) < (GAP[name] ?? 0.06)) return;
  last.set(name, now);
  const t = now + delay;
  switch (name) {
    case 'hammer':
      // Petit coup de marteau, discret (il revient souvent)
      noise(t, 0.05, { freq: 2400, q: 1.5, vol: 0.07 });
      tone(330, t, 0.07, { type: 'triangle', to: 220, vol: 0.06 });
      break;
    case 'build':
      // Les travaux commencent : trois coups puis une petite montée
      [0, 0.16, 0.32].forEach((d) => {
        noise(t + d, 0.06, { freq: 2200, q: 1.4, vol: 0.14 });
        tone(300, t + d, 0.09, { type: 'triangle', to: 200, vol: 0.12 });
      });
      [523, 659, 784].forEach((f, i) => tone(f, t + 0.5 + i * 0.08, 0.22, { type: 'triangle', vol: 0.12 }));
      break;
    case 'ui':
      tone(1400, t, 0.04, { type: 'triangle', vol: 0.08 });
      break;
    case 'tap':
      tone(520, t, 0.08, { to: 820, vol: 0.2 });
      break;
    case 'coin':
      // Deux notes de pièce (si, mi)
      tone(988, t, 0.09, { type: 'triangle', vol: 0.22 });
      tone(1319, t + 0.07, 0.3, { type: 'triangle', vol: 0.22 });
      tone(2638, t + 0.07, 0.12, { vol: 0.04 });
      break;
    case 'bell':
      // Clochette de porte : fondamentale, partiel inharmonique, seconde frappe
      tone(1568, t, 1.1, { vol: 0.25 });
      tone(1568 * 2.76, t, 0.4, { vol: 0.05 });
      tone(2093, t + 0.13, 0.9, { vol: 0.18 });
      break;
    case 'sparkle':
      [1319, 1568, 1976, 2637].forEach((f, i) => tone(f, t + i * 0.06, 0.28, { type: 'triangle', vol: 0.12 }));
      break;
    case 'swish':
      noise(t, 0.28, { freq: 700, to: 3200, q: 0.8, vol: 0.22, attack: 0.08 });
      break;
    case 'click':
      tone(2200, t, 0.02, { type: 'square', vol: 0.06 });
      tone(800, t + 0.015, 0.04, { type: 'triangle', vol: 0.12 });
      break;
    case 'tweet':
      tone(2600, t, 0.07, { to: 3900, vol: 0.1 });
      tone(2700, t + 0.1, 0.07, { to: 4000, vol: 0.1 });
      tone(3400, t + 0.22, 0.14, { to: 2300, vol: 0.09 });
      break;
    case 'boing':
      tone(200, t, 0.3, { to: 640, vol: 0.28 });
      tone(400, t, 0.22, { type: 'triangle', to: 1280, vol: 0.06 });
      break;
    case 'rustle':
      for (let i = 0; i < 4; i++) noise(t + i * 0.055, 0.07, { freq: 4200, q: 0.7, vol: 0.12, kind: 'highpass' });
      break;
    case 'sweep':
      // Deux coups de balai, puis une petite note de réussite
      noise(t, 0.18, { freq: 1800, to: 600, q: 0.9, vol: 0.22, attack: 0.04 });
      noise(t + 0.2, 0.18, { freq: 1800, to: 600, q: 0.9, vol: 0.22, attack: 0.04 });
      tone(880, t + 0.42, 0.12, { type: 'triangle', vol: 0.14 });
      tone(1320, t + 0.5, 0.25, { type: 'triangle', vol: 0.14 });
      break;
    case 'drop':
      // Papier froissé qui tombe (discret : ça arrive souvent)
      noise(t, 0.09, { freq: 2500, q: 2, vol: 0.08 });
      noise(t + 0.05, 0.06, { freq: 3500, q: 2, vol: 0.06 });
      break;
    case 'happy':
      tone(660, t, 0.12, { type: 'triangle', to: 990, vol: 0.18 });
      tone(1320, t + 0.1, 0.18, { type: 'triangle', vol: 0.14 });
      break;
    case 'meh':
      tone(520, t, 0.16, { type: 'triangle', vol: 0.14 });
      break;
    case 'grumble':
      tone(220, t, 0.32, { type: 'triangle', to: 140, vol: 0.22 });
      break;
    case 'rip':
      // Le papier qui se déchire sous le doigt : plus aigu à mesure qu'on avance
      noise(t, 0.06, { freq: 1800 + k * 2600, q: 1.4, vol: 0.16, attack: 0.004 });
      break;
    case 'tear':
      noise(t, 0.22, { freq: 2600, to: 5200, q: 0.9, vol: 0.3, attack: 0.005 });
      noise(t + 0.08, 0.5, { freq: 900, to: 2600, q: 0.7, vol: 0.14, attack: 0.1 });
      break;
    case 'thud':
      tone(150, t, 0.16, { to: 70, vol: 0.32 });
      noise(t, 0.08, { freq: 600, q: 0.8, vol: 0.1 });
      break;
    case 'cards':
      for (let i = 0; i < 5; i++) noise(t + i * 0.035, 0.07, { freq: 3000 + i * 300, q: 1.2, vol: 0.09 });
      break;
    case 'riser': {
      // Suspense avant une carte rare : une note qui monte et qui tremble
      const c = ctx!;
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(300, t);
      o.frequency.exponentialRampToValueAtTime(900, t + k);
      const lfo = c.createOscillator();
      lfo.frequency.value = 9;
      const depth = c.createGain();
      depth.gain.value = 18;
      lfo.connect(depth).connect(o.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + k * 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + k + 0.05);
      o.connect(g).connect(master!);
      o.start(t);
      lfo.start(t);
      o.stop(t + k + 0.1);
      lfo.stop(t + k + 0.1);
      noise(t, k, { freq: 1500, to: 6000, q: 0.6, vol: 0.06, attack: k * 0.9 });
      break;
    }
    case 'flip':
      noise(t, 0.1, { freq: 1400, to: 4200, q: 0.8, vol: 0.18, attack: 0.03 });
      tone(700, t + 0.08, 0.05, { type: 'triangle', vol: 0.1 });
      break;
    case 'reveal': {
      // Commune → rare : une note de plus en plus haute
      const base = [523, 587, 659][Math.min(2, Math.max(0, Math.round(k)))];
      tone(base, t, 0.18, { type: 'triangle', vol: 0.14 });
      if (k >= 2) {
        tone(base * 1.5, t + 0.08, 0.3, { type: 'triangle', vol: 0.13 });
        [1976, 2637].forEach((f, i) => tone(f, t + 0.16 + i * 0.05, 0.22, { vol: 0.05 }));
      }
      break;
    }
    case 'epic':
      // Accord brillant (épique)
      [659, 831, 988, 1319].forEach((f, i) => tone(f, t + i * 0.035, 0.9, { type: 'triangle', vol: 0.11 }));
      noise(t, 0.6, { freq: 6000, q: 0.5, vol: 0.06, kind: 'highpass', attack: 0.01 });
      break;
    case 'legend':
      // Légendaire : coup sourd, fanfare montante, scintillement
      tone(110, t, 0.5, { to: 55, vol: 0.35 });
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + 0.05 + i * 0.08, 0.25, { type: 'triangle', vol: 0.14 }));
      [1047, 1319, 1568, 2093].forEach((f) => tone(f, t + 0.4, 1.4, { type: 'triangle', vol: 0.08 }));
      for (let i = 0; i < 8; i++) tone(2093 + ((i * 523) % 1600), t + 0.45 + i * 0.07, 0.25, { vol: 0.04 });
      break;
    case 'newcard':
      tone(988, t, 0.12, { type: 'triangle', vol: 0.13 });
      tone(1319, t + 0.09, 0.12, { type: 'triangle', vol: 0.13 });
      tone(1976, t + 0.18, 0.35, { type: 'triangle', vol: 0.12 });
      break;
    case 'fanfare':
      [784, 988, 1175].forEach((f, i) => tone(f, t + i * 0.09, 0.14, { type: 'triangle', vol: 0.16 }));
      tone(1568, t + 0.27, 0.5, { type: 'triangle', vol: 0.18 });
      tone(1175, t + 0.27, 0.5, { type: 'triangle', vol: 0.1 });
      break;
  }
}
