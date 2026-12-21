/** Small synthesized sounds, so there is nothing to download. */
let ctx: AudioContext | null = null;
let on = true;
try { on = localStorage.getItem('outlaw-sound') !== 'off'; } catch { /* storage blocked */ }

export const soundOn = () => on;
export function toggleSound(): boolean {
  on = !on;
  try { localStorage.setItem('outlaw-sound', on ? 'on' : 'off'); } catch { /* storage blocked */ }
  return on;
}
/** Browsers only allow audio after a tap. */
export function wake(): void {
  if (!on) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, len: number, delay = 0, type: OscillatorType = 'triangle', vol = 0.12, slide = 1): void {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * slide, t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}
function noise(len: number, cutoff: number, vol: number, swell = false): void {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (swell ? Math.sin((i / n) * Math.PI) : (1 - i / n) ** 2);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b;
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start();
}

export function sound(name: string): void {
  if (!on || !ctx) return;
  switch (name) {
    case 'tap': tone(520, 0.06, 0, 'sine', 0.07); break;
    case 'step': tone(190, 0.07, 0, 'sine', 0.12, 0.6); noise(0.05, 900, 0.05); break;
    case 'pop': tone(300, 0.12, 0, 'triangle', 0.13, 2); break;
    case 'coin': tone(880, 0.08); tone(1320, 0.16, 0.06); break;
    case 'hit': noise(0.13, 1500, 0.3); tone(130, 0.14, 0, 'square', 0.07, 0.5); break;
    case 'shot': noise(0.1, 4200, 0.18); tone(700, 0.13, 0, 'triangle', 0.06, 0.4); break;
    case 'die': tone(260, 0.28, 0, 'triangle', 0.12, 0.35); break;
    case 'level': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, i * 0.075)); break;
    case 'capture': [392, 392, 587, 784].forEach((f, i) => tone(f, 0.24, i * 0.1, 'triangle', 0.13)); break;
    case 'tech': [440, 660, 880].forEach((f, i) => tone(f, 0.25, i * 0.09, 'sine')); break;
    case 'tide': noise(1.5, 700, 0.3, true); break;
    case 'turn': tone(330, 0.12, 0, 'triangle', 0.1); tone(494, 0.2, 0.09, 'triangle', 0.1); break;
    case 'win': [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.32, i * 0.13)); break;
    case 'lose': [392, 349, 311, 262].forEach((f, i) => tone(f, 0.4, i * 0.2)); break;
    case 'no': tone(180, 0.12, 0, 'sine', 0.1, 0.8); break;
  }
}
