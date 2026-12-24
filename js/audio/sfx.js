/**
 * Sound effects, synthesized live (no audio files). Sounds get quieter and duller with distance, and pan
 * left or right of where you're looking.
 */
import { V3, clamp, on } from '../core/util.js';
import { game, save } from '../core/state.js';
import { WEAPONS } from '../game/weapons.js';
import { cuesFor } from '../render/reload.js';
import { camera } from '../render/renderer.js';

let ctx = null, master = null, noiseBuf = null;

/** Browsers only allow sound after a click, so this runs on the first one. */
export function unlockAudio() {
  if (ctx) return void ctx.resume();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  const squash = ctx.createDynamicsCompressor();
  master.connect(squash).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setVolume();
}
export const setVolume = () => master && (master.gain.value = save.volume);

const rel = new V3();
function place(pos) {
  if (!pos) return { vol: 1, pan: 0, dull: 1 };
  rel.copy(pos).applyMatrix4(camera.matrixWorldInverse);
  const d = rel.length();
  return { vol: 1 / (1 + (d / 9) ** 1.5), pan: clamp(rel.x / (d + 2), -0.8, 0.8), dull: clamp(1.15 - d / 70, 0.25, 1) };
}

function out(at, vol, dur) {
  const t = ctx.currentTime, g = ctx.createGain(), p = ctx.createStereoPanner();
  g.gain.setValueAtTime(Math.max(0.0001, vol * at.vol), t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  p.pan.value = at.pan;
  g.connect(p).connect(master);
  return g;
}
function tone(f0, f1, dur, vol, { type = 'triangle', pos, delay = 0 } = {}) {
  if (!ctx) return;
  if (delay) return void setTimeout(() => tone(f0, f1, dur, vol, { type, pos }), delay * 1000);
  const at = place(pos);
  if (vol * at.vol < 0.003) return;
  const o = ctx.createOscillator(), t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  o.connect(out(at, vol, dur));
  o.start(t);
  o.stop(t + dur);
}
function hiss(freq, dur, vol, { type = 'lowpass', pos, delay = 0, q = 0.7 } = {}) {
  if (!ctx) return;
  if (delay) return void setTimeout(() => hiss(freq, dur, vol, { type, pos, q }), delay * 1000);
  const at = place(pos);
  if (vol * at.vol < 0.003) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime;
  s.buffer = noiseBuf;
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq * at.dull, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * at.dull * 0.25), t + dur);
  s.connect(f).connect(out(at, vol, dur));
  s.start(t, Math.random() * 1.5, dur + 0.05);
}

const GUN = {
  ar: [2600, 0.17, 0.5, 170], smg: [3400, 0.11, 0.38, 230], shotgun: [1700, 0.34, 0.85, 95],
  lmg: [2000, 0.2, 0.55, 125], sniper: [2900, 0.5, 0.9, 85], pistol: [3000, 0.13, 0.42, 210],
  burst: [2800, 0.15, 0.45, 180], dmr: [2400, 0.36, 0.8, 110], dbl: [1500, 0.4, 0.95, 85], revolver: [2100, 0.32, 0.8, 120],
};
/** Guns that don't go bang. */
const ODD = {
  rocket: (o) => { hiss(900, 0.7, 0.8, { type: 'bandpass', q: 1, ...o }); tone(220, 900, 0.5, 0.25, { type: 'sawtooth', ...o }); hiss(4000, 0.05, 0.5, { type: 'highpass', ...o }); },
  cork: (o) => { tone(900, 300, 0.08, 0.7, { type: 'sine', ...o }); hiss(2600, 0.06, 0.5, { type: 'bandpass', q: 3, ...o }); },
  crossbow: (o) => { tone(190, 120, 0.25, 0.55, { type: 'triangle', ...o }); tone(380, 240, 0.18, 0.25, { type: 'triangle', ...o }); hiss(3000, 0.04, 0.35, { type: 'highpass', ...o }); },
  foam: (o) => { hiss(1800, 0.07, 0.42, { type: 'bandpass', q: 1.5, ...o }); tone(480, 260, 0.05, 0.2, { type: 'square', ...o }); },
  soaker: (o) => hiss(1300 + Math.random() * 400, 0.11, 0.28, { type: 'bandpass', q: 0.8, ...o }),
  slingshot: (o) => { tone(260, 140, 0.14, 0.5, { type: 'triangle', ...o }); hiss(2200, 0.05, 0.4, { type: 'bandpass', q: 2, ...o }); },
};
on('shot', ({ f, id }) => {
  const pos = f === game.me ? null : f.pos;
  if (ODD[id]) return ODD[id]({ pos });
  const [freq, dur, vol, thump] = GUN[id] ?? GUN.ar;
  hiss(freq * (0.94 + Math.random() * 0.12), dur, vol, { pos });
  tone(thump * 1.6, thump * 0.4, dur * 0.8, vol * 0.8, { pos });
  hiss(5200, 0.025, vol * 0.4, { type: 'highpass', pos }); // plastic click
});
on('hurt', ({ target, by, head, killed }) => {
  if (by === game.me && target !== by) {
    if (killed) {
      tone(880, 1320, 0.09, 0.3, { type: 'square' });
      tone(1320, 1760, 0.12, 0.22, { type: 'square', delay: 0.06 });
    } else tone(head ? 2100 : 1500, head ? 1900 : 1200, 0.05, 0.28, { type: 'square' });
  }
  if (target === game.me) hiss(700, 0.12, 0.5);
});
on('kill', ({ target }) => {
  // snap! clatter
  hiss(3800, 0.04, 0.7, { type: 'bandpass', pos: target.pos, q: 3 });
  for (let i = 0; i < 4; i++) tone(700 + Math.random() * 900, 400, 0.04, 0.16, { type: 'square', pos: target.pos, delay: 0.25 + i * 0.09 });
});
on('projHit', ({ look, point, fighter }) => {
  const o = { pos: point };
  if (look === 'dart') tone(fighter ? 700 : 500, 300, 0.05, 0.3, { type: 'square', ...o });
  else if (look === 'bolt' || look === 'pebble') { hiss(2400, 0.05, 0.6, { type: 'bandpass', q: 3, ...o }); tone(fighter ? 400 : 260, 160, 0.06, 0.4, { type: 'square', ...o }); }
});
on('smoke', ({ pos }) => hiss(700, 1.6, 0.8, { type: 'lowpass', pos }));
on('mineSnap', () => {});
on('mount', (f) => f === game.me && (tone(420, 300, 0.05, 0.35, { type: 'square' }), hiss(2600, 0.04, 0.3, { type: 'bandpass', q: 3 })));
on('boom', ({ point }) => {
  hiss(1100, 0.9, 1.3, { pos: point });
  tone(120, 32, 0.6, 1.1, { pos: point, type: 'sine' });
});
const CLACK = {
  out: (o) => { hiss(2300, 0.07, 0.5, { type: 'bandpass', q: 3, ...o }); tone(330, 210, 0.07, 0.25, { type: 'square', ...o }); },
  in: (o) => { hiss(1500, 0.09, 0.9, { type: 'bandpass', q: 2, ...o }); tone(190, 80, 0.1, 0.6, { type: 'square', ...o }); },
  pull: (o) => hiss(3200, 0.11, 0.55, { type: 'bandpass', q: 4, ...o }),
  snap: (o) => { hiss(4200, 0.05, 0.8, { type: 'bandpass', q: 3, ...o }); tone(520, 260, 0.05, 0.35, { type: 'square', ...o }); },
  shell: (o) => { hiss(2000, 0.06, 0.6, { type: 'bandpass', q: 3, ...o }); tone(300, 420, 0.06, 0.3, { type: 'square', ...o }); },
};
on('reload', (f) => {
  // each sound lands on the moment it happens in the animation
  const id = f.weapons[f.slot].id, life = f.spawns;
  for (const [t, name] of cuesFor(id))
    setTimeout(() => {
      if (f.reloading > 0 && f.spawns === life && f.weapons[f.slot].id === id) CLACK[name](f === game.me ? {} : { pos: f.pos });
    }, t * WEAPONS[id].reload * 1000);
});
on('swap', (f) => f === game.me && hiss(2200, 0.07, 0.15, { type: 'bandpass', q: 3 }));
on('reloaded', (f) => f === game.me && [1320, 1760].forEach((n, i) => tone(n, n, 0.06, 0.18, { type: 'square', delay: i * 0.05 })));
on('reloadCancel', (f) => f === game.me && hiss(1200, 0.06, 0.25, { type: 'bandpass', q: 2 }));
on('dodge', (f) => hiss(1100, 0.3, 0.45, { pos: f === game.me ? null : f.pos }));
on('shield', (f) => { hiss(2600, 0.06, 0.4, { type: 'bandpass', q: 3, pos: f === game.me ? null : f.pos }); tone(240, 180, 0.08, 0.3, { type: 'square', pos: f === game.me ? null : f.pos }); });
on('blocked', ({ target, by }) => {
  // the thock of a bullet off a plastic lid
  const o = target === game.me ? {} : { pos: target.pos };
  if (target === game.me || by === game.me) { tone(700, 300, 0.06, 0.45, { type: 'square', ...o }); hiss(3000, 0.05, 0.5, { type: 'bandpass', q: 4, ...o }); }
});
on('shot', ({ ends }) => {
  const me = game.me;
  if (me?.shieldUp && ends.some((e) => e.fighter === me)) tone(650, 280, 0.06, 0.5, { type: 'square' });
});
on('pickup', ({ f }) => f === game.me && [660, 880, 1100].forEach((n, i) => tone(n, n, 0.07, 0.2, { type: 'square', delay: i * 0.05 })));
on('dry', (f) => f === game.me && hiss(4000, 0.03, 0.25, { type: 'bandpass', q: 5 }));
on('melee', ({ f, hit }) => {
  const o = { pos: f === game.me ? null : f.pos };
  hiss(2400, 0.14, 0.55, { type: 'bandpass', q: 1.2, ...o }); // swish
  if (hit) {
    tone(320, 90, 0.12, 0.8, { type: 'square', delay: 0.07, ...o }); // thwack
    hiss(700, 0.08, 0.7, { type: 'lowpass', delay: 0.07, ...o });
  }
});
on('bounce', (p) => tone(520, 380, 0.05, 0.25, { type: 'square', pos: p.pos }));
on('throw', (f) => hiss(1500, 0.15, 0.2, { type: 'bandpass', pos: f === game.me ? null : f.pos }));
on('slide', (f) => hiss(900, 0.5, 0.35, { pos: f === game.me ? null : f.pos }));
on('jump', (f) => hiss(700, 0.07, 0.15, { pos: f === game.me ? null : f.pos }));
on('land', (f) => hiss(380, 0.12, 0.35, { pos: f === game.me ? null : f.pos }));
on('mantle', (f) => hiss(600, 0.2, 0.2, { pos: f === game.me ? null : f.pos }));
on('streakReady', ({ f }) => f === game.me && [523, 659, 784].forEach((n, i) => tone(n, n, 0.14, 0.22, { type: 'square', delay: i * 0.08 })));
on('streakUsed', ({ f }) => {
  const good = game.me && f.team === game.me.team;
  (good ? [392, 523] : [330, 247]).forEach((n, i) => tone(n, n, 0.2, 0.25, { type: 'sawtooth', delay: i * 0.14 }));
});
on('matchOver', (r) => (r.won === false ? [392, 330, 262] : [523, 659, 784, 1047]).forEach((n, i) => tone(n, n, 0.32, 0.3, { type: 'square', delay: i * 0.16 })));

on('flagTaken', ({ team }) => (!game.me || team === game.me.team ? [523, 784] : [370, 262]).forEach((n, i) => tone(n, n, 0.22, 0.28, { type: 'square', delay: i * 0.12 })));
on('waveStart', () => [110, 104, 98].forEach((n, i) => tone(n, n * 0.96, 0.7, 0.45, { type: 'sawtooth', delay: i * 0.45 })));
on('waveDone', () => [392, 494, 587].forEach((n, i) => tone(n, n, 0.25, 0.25, { type: 'square', delay: i * 0.12 })));
on('bought', () => [880, 1175].forEach((n, i) => tone(n, n, 0.1, 0.25, { type: 'square', delay: i * 0.07 })));

const strideOf = new WeakMap();
/** Footsteps, for anyone close enough to hear. */
export function footsteps(fighters) {
  if (!ctx) return;
  for (const f of fighters) {
    const n = Math.floor(f.stride / 2.2);
    if (strideOf.get(f) === n) continue;
    strideOf.set(f, n);
    if (!f.alive || f.crouched) continue;
    hiss(f.pos.y > 0.2 ? 900 : 520, 0.06, f === game.me ? 0.1 : f.sprinting ? 0.3 : 0.18, { pos: f === game.me ? null : f.pos });
  }
}
export const uiHover = () => tone(700, 760, 0.03, 0.06, { type: 'square' });
export const uiClick = () => { hiss(3000, 0.04, 0.3, { type: 'bandpass', q: 3 }); tone(420, 620, 0.06, 0.14, { type: 'square' }); };
export const uiCount = (last) => tone(last ? 880 : 440, last ? 880 : 440, last ? 0.35 : 0.12, 0.25, { type: 'square' });
