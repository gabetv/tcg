// Petite musique de fond, composée en direct : boîte à musique sur des accords doux (fa majeur),
// une basse ronde et une nappe. Elle ne se répète jamais tout à fait (mélodie tirée au hasard dans l'accord).
// Coupée avec le son, ou seule dans le menu ☰.
import { audioOut } from './sfx';

const KEY = 'pd-music';
const BPM = 76;
const EIGHTH = 60 / BPM / 2;
/** Accords (fréquences) : Fa maj7, Ré m7, Si♭ maj7, Do sus4 → Do */
const CHORDS = [
  [174.6, 220, 261.6, 329.6],
  [146.8, 174.6, 220, 261.6],
  [116.5, 146.8, 174.6, 220],
  [130.8, 174.6, 196, 261.6],
];
const BASS = [87.3, 73.4, 58.3, 65.4];

let on = (() => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
})();
let bus: GainNode | null = null;
let busCtx: AudioContext | null = null;
let next = 0;
let step = 0;

export const musicOn = () => on;

export function setMusic(v: boolean) {
  on = v;
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* réglage pour cette visite seulement */
  }
  if (bus && busCtx) bus.gain.setTargetAtTime(v ? 0.32 : 0, busCtx.currentTime, 0.4);
}

function note(c: AudioContext, out: AudioNode, f: number, t: number, dur: number, vol: number, type: OscillatorType, attack = 0.01) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = f;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Programme les croches à venir (on garde 0,4 s d'avance). */
function tick() {
  const a = audioOut();
  if (!a || !on) {
    next = 0;
    return;
  }
  const { ctx: c, master } = a;
  if (!bus || busCtx !== c) {
    busCtx = c;
    bus = c.createGain();
    bus.gain.value = 0;
    bus.gain.setTargetAtTime(0.32, c.currentTime, 1.5); // entre en douceur
    // Un peu de douceur : on coupe les aigus
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    bus.connect(lp).connect(master);
  }
  if (next < c.currentTime) next = c.currentTime + 0.1;
  while (next < c.currentTime + 0.4) {
    const bar = Math.floor(step / 8) % CHORDS.length;
    const beat = step % 8;
    const ch = CHORDS[bar];
    if (beat === 0) {
      // Nappe : l'accord entier, lent à venir
      for (const f of ch) note(c, bus!, f, next, EIGHTH * 8.5, 0.035, 'triangle', 0.6);
      note(c, bus!, BASS[bar], next, EIGHTH * 3.5, 0.16, 'sine', 0.02);
    }
    if (beat === 4) note(c, bus!, BASS[bar] * 1.5, next, EIGHTH * 3, 0.1, 'sine', 0.02);
    // Boîte à musique : une note de l'accord une octave ou deux plus haut, parfois un silence
    const phrase = Math.floor(step / 32) % 2;
    if (Math.random() < (beat % 2 ? 0.45 : 0.8)) {
      const f = ch[Math.floor(Math.random() * ch.length)] * (phrase || Math.random() < 0.6 ? 4 : 2);
      note(c, bus!, f, next, 0.9, 0.06, 'sine', 0.004);
      note(c, bus!, f * 3, next, 0.25, 0.012, 'sine', 0.004);
    }
    next += EIGHTH;
    step++;
  }
}

if (typeof window !== 'undefined') setInterval(tick, 120);
