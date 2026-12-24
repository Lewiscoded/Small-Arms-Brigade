/**
 * Keyboard and mouse -> the local player's cmd.
 *
 * The mouse is locked to the game while playing. If the browser refuses to lock it, the game still works:
 * move the mouse to look, and hold it near an edge of the screen to keep turning.
 */
import { clamp, emit } from '../core/util.js';
import { game, save } from '../core/state.js';
import { WEAPONS } from '../game/weapons.js';
import { buy } from '../game/modes.js';
import { rc, useStreak } from '../game/streaks.js';
import { renderer } from '../render/renderer.js';

const canvas = renderer.domElement;
const held = new Set();
// keys pressed since the last frame: a quick tap counts even if it's let go before the frame comes round
const tapped = new Set();
let buttons = 0,
  mouseX = 0, mouseY = 0,
  lastShift = -9,
  tac = false,
  sprintOn = false, // toggle sprint: on until you stop running forward
  runFor = 0, // auto sprint: how long you've been running forward
  everLocked = false;
export let loose = false; // playing without mouse lock

export function lockMouse() {
  if (loose) return;
  const clicked = navigator.userActivation?.isActive ?? true;
  const refused = () => {
    if (!clicked) return; // an online match began by itself: the HUD asks for a click
    if (everLocked) return emit('lockLost'); // pressed Esc a moment ago; browsers make you wait a second
    loose = true;
    document.body.classList.add('loose');
  };
  try {
    const p = canvas.requestPointerLock();
    p?.catch?.(refused);
  } catch {
    refused();
  }
}
export function freeMouse() {
  held.clear();
  sprintOn = false;
  tapped.clear();
  buttons = 0;
  if (document.pointerLockElement) document.exitPointerLock();
}
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas) everLocked = true;
  else if (game.screen === 'playing' && !game.spectating) emit('lockLost');
});

const playing = () => game.screen === 'playing' && game.me;

addEventListener('keydown', (e) => {
  if (e.target.matches?.('input, select')) return;
  if (e.code === 'Escape' && (loose || game.spectating) && game.screen === 'playing') emit('lockLost');
  if (game.screen !== 'playing') return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  held.add(e.code);
  tapped.add(e.code);
  if (!playing()) return;
  const me = game.me, c = me.cmd;
  switch (e.code) {
    case 'ShiftLeft': // tap to sprint (or hold, in Settings); double tap for a tactical sprint
    case 'ShiftRight':
    case 'CapsLock':
      if ((e.code === 'CapsLock') !== (save.sprintKey === 'caps')) break; // only the key chosen in Settings
      tac = game.time - lastShift < 0.32;
      lastShift = game.time;
      sprintOn = true;
      break;
    case 'KeyC': c.crouchPressed = true; break;
    case 'KeyR': c.reload = true; break;
    case 'KeyG': c.grenade = true; break;
    case 'KeyV': // melee, or while aiming: mount on the cover in front
      if (buttons & 4 || me.mount) c.mount = true;
      else c.melee = true;
      break;
    case 'KeyF': buy(me, 'gun'); break;
    case 'KeyB': buy(me, 'ammo'); break;
    case 'Digit1': if (me.slot !== 0) c.swap = true; break;
    case 'Digit2': if (me.slot !== 1) c.swap = true; break;
    case 'Digit3': useStreak(me, 'rc'); break;
    case 'Digit4': useStreak(me, 'uav'); break;
    case 'Digit5': useStreak(me, 'marbles'); break;
  }
});
addEventListener('keyup', (e) => held.delete(e.code));

/* Settings → Show keys: what the game is receiving, in the corner, during a match. */
const SHOWN = { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', ShiftLeft: 'Shift', ShiftRight: 'Shift', CapsLock: 'Caps', Space: 'Space', KeyC: 'C' };
let keysEl = null;
export function showKeys() {
  if (!save.showKeys || game.screen !== 'playing') return keysEl && (keysEl.remove(), (keysEl = null));
  if (!keysEl) {
    keysEl = document.createElement('div');
    keysEl.style.cssText = 'position:fixed;left:12px;bottom:150px;z-index:30;display:flex;gap:4px;font:600 13px/1 system-ui,sans-serif;pointer-events:none';
    keysEl.innerHTML = ['W', 'A', 'S', 'D', 'Shift', 'Caps', 'Space', 'C'].map((k) => `<span data-k="${k}" style="padding:5px 7px;border-radius:5px;background:rgba(0,0,0,.45);color:#fff6df">${k}</span>`).join('') +
      '<span data-k="jump" style="padding:5px 7px;border-radius:5px;background:rgba(0,0,0,.45);color:#fff6df">jump</span>';
    document.body.append(keysEl);
  }
  const on = new Set([...held].map((c) => SHOWN[c]));
  if (game.me && game.time - (game.me.jumpAt ?? -9) < 0.3) on.add('jump');
  for (const el of keysEl.children) el.style.background = on.has(el.dataset.k) ? '#5cbf3a' : 'rgba(0,0,0,.45)';
}
addEventListener('blur', () => { held.clear(); buttons = 0; });
addEventListener('contextmenu', (e) => game.screen === 'playing' && e.preventDefault());

addEventListener('mousedown', (e) => {
  if (!playing()) return;
  if (!loose && document.pointerLockElement !== canvas) return lockMouse();
  buttons |= 1 << e.button;
  if (e.button === 0) {
    game.me.cmd.firePressed = true;
    if (rc) rc.input.boom = true;
  }
});
addEventListener('mouseup', (e) => (buttons &= ~(1 << e.button)));
addEventListener('wheel', () => { if (playing() && game.me.swapping <= 0) game.me.cmd.swap = true; }, { passive: true });

addEventListener('mousemove', (e) => {
  mouseX = e.clientX / innerWidth;
  mouseY = e.clientY / innerHeight;
  if (!playing() || !game.me.alive || (!loose && document.pointerLockElement !== canvas)) return;
  if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // browser glitch
  const me = game.me, w = WEAPONS[me.weapons[me.slot].id];
  const zoom = 1 - me.ads * (1 - (w.adsFov / save.fov) * 0.95);
  const k = 0.0022 * save.sens * zoom;
  me.cmd.yaw -= e.movementX * k;
  me.cmd.pitch = clamp(me.cmd.pitch - e.movementY * k, -1.5, 1.5);
});

/** Waiting for a click before the mouse can be locked. */
export const needsClick = () => playing() && !loose && document.pointerLockElement !== canvas;
export const scoreboardHeld = () => held.has('Tab');

/** Called once per frame, before the simulation runs. */
export function readInput(dt) {
  const me = game.me;
  if (!me) return;
  const c = me.cmd;
  const k = (...codes) => codes.some((code) => held.has(code) || tapped.has(code));
  const fwd = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0),
    side = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);

  if (loose) {
    const edge = (v) => (v < 0.12 ? (v - 0.12) / 0.12 : v > 0.88 ? (v - 0.88) / 0.12 : 0);
    c.yaw -= edge(mouseX) * dt * 2.6 * save.sens;
    c.pitch = clamp(c.pitch - edge(mouseY) * dt * 1.4 * save.sens, -1.5, 1.5);
  }
  if (rc) {
    rc.input.gas = fwd;
    rc.input.steer = side;
    rc.input.jump = k('Space');
  }
  const len = Math.hypot(fwd, side) || 1,
    s = Math.sin(c.yaw), q = Math.cos(c.yaw);
  c.x = (-s * fwd + q * side) / len;
  c.z = (-q * fwd - s * side) / len;
  c.jump = k('Space');
  c.crouch = k('KeyC');
  // toggle sprint ends when you stop running forward, aim or shoot. Then only W has to be held when you
  // press Space, which matters on keyboards that can't take W, Shift and Space at once
  if (fwd <= 0 || buttons & 5) sprintOn = false;
  // auto sprint: run forward for a moment and you're sprinting, no Shift needed. Some keyboards can't
  // send W, Shift and Space at once, so this keeps every jump to two keys
  runFor = fwd > 0 && !(buttons & 5) && !k('KeyC', 'ControlLeft') ? runFor + (dt || 1 / 60) : 0;
  const mode = save.sprintMode ?? 'auto';
  const shift = save.sprintKey === 'caps' ? k('CapsLock') : k('ShiftLeft', 'ShiftRight');
  c.sprint = mode === 'hold' ? shift : sprintOn || shift || (mode === 'auto' && runFor > 0.3);
  if (!c.sprint) tac = false;
  c.tac = tac;
  c.shield = k('KeyX');
  // peek: hold Q to lean left, E to lean right
  c.peek = (held.has('KeyE') ? 1 : 0) - (held.has('KeyQ') ? 1 : 0);
  c.fire = !!(buttons & 1);
  c.ads = !!(buttons & 4);
  tapped.clear();
}
