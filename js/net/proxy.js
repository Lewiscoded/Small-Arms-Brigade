/**
 * Soldiers simulated on somebody else's computer.
 *
 * packPose() squeezes a soldier into a short list of numbers, 20 times a second. pushPose() stores what
 * arrives, and stepProxy() plays it back a tenth of a second late so movement stays smooth.
 */
import { angleDiff, clamp, damp, emit, lerp, on } from '../core/util.js';
import { game } from '../core/state.js';
import { CROUCH, MOUNT, STAND, regen } from '../game/fighter.js';
import { WEAPONS } from '../game/weapons.js';

const GUNS = Object.keys(WEAPONS);
const DELAY = 0.1;
const CROUCHED = 1, SLIDE = 2, AIR = 4, SPRINT = 8, ADS = 16, RELOAD = 32, SHIELD = 64, DODGE = 128;
const r2 = (v) => Math.round(v * 100) / 100,
  r3 = (v) => Math.round(v * 1000) / 1000;

export function packPose(f) {
  const flags =
    (f.crouched ? CROUCHED : 0) | (f.slide > 0 ? SLIDE : 0) | (f.grounded ? 0 : AIR) | (f.sprinting ? SPRINT : 0) |
    (f.ads > 0.5 ? ADS : 0) | (f.reloading > 0 ? RELOAD : 0) | (f.shieldUp ? SHIELD : 0) | (f.dodge > 0 ? DODGE : 0);
  return [f.id, r2(f.pos.x), r2(f.pos.y), r2(f.pos.z), r3(f.yaw), r3(f.pitch), flags, GUNS.indexOf(f.weapons[f.slot].id), Math.ceil(f.hp), f.spawns, r2(f.lean || 0), r2(f.rise || 0)];
}

on('spawn', (f) => { f.poses = []; });

/** time is the sender's clock. Poses from before the soldier's last respawn are ignored. */
export function pushPose(f, time, p) {
  if (p.length < 10 || !p.every(Number.isFinite) || p[9] !== f.spawns) return;
  const lag = game.time - time;
  f.lag = f.lag === undefined || Math.abs(lag - f.lag) > 1 ? lag : lerp(f.lag, lag, lag < f.lag ? 0.3 : 0.03);
  const last = f.poses[f.poses.length - 1];
  if (last && time <= last.time) return;
  f.poses.push({ time, x: p[1], y: p[2], z: p[3], yaw: p[4], pitch: p[5], flags: p[6], gun: GUNS[p[7]], lean: clamp(p[10] || 0, -1, 1), rise: clamp(p[11] || 0, -0.5, 0.8) });
  if (f.poses.length > 20) f.poses.shift();
}

export function stepProxy(f, dt) {
  const list = f.poses;
  f.meleeing = Math.max(0, f.meleeing - dt);
  f.reloading = Math.max(0, f.reloading - dt);
  f.recoilPitch = lerp(f.recoilPitch, 0, damp(8, dt));
  if (game.net !== 'client') regen(f, dt, game.time);
  if (!list?.length) return;

  const at = game.time - f.lag - DELAY;
  while (list.length > 2 && list[1].time <= at) list.shift();
  const a = list[0], b = list[1] ?? a;
  const span = b.time - a.time;
  const t = span > 0 ? clamp((at - a.time) / span, 0, 1.4) : 0; // runs on a little if an update is late
  f.pos.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
  f.yaw = f.cmd.yaw = a.yaw + angleDiff(b.yaw, a.yaw) * Math.min(1, t);
  f.pitch = f.cmd.pitch = lerp(a.pitch, b.pitch, Math.min(1, t));
  f.lean = lerp(a.lean, b.lean, Math.min(1, t));
  f.rise = lerp(a.rise, b.rise, Math.min(1, t));
  f.leanX = Math.cos(f.yaw) * f.lean * MOUNT.lean;
  f.leanZ = -Math.sin(f.yaw) * f.lean * MOUNT.lean;
  f.mount = Math.abs(f.lean) > 0.3 || Math.abs(f.rise) > 0.1 ? f.mount ?? {} : null;
  if (span > 0) f.vel.set((b.x - a.x) / span, (b.y - a.y) / span, (b.z - a.z) / span);
  else f.vel.set(0, 0, 0);

  const flags = b.flags;
  if (flags & SLIDE && f.slide <= 0) emit('slide', f);
  if (flags & AIR && f.grounded && f.vel.y > 2) emit('jump', f);
  f.slide = flags & SLIDE ? 0.5 : 0;
  f.crouched = !!(flags & (CROUCHED | SLIDE));
  f.grounded = !(flags & AIR);
  f.sprinting = !!(flags & SPRINT);
  f.ads = clamp(f.ads + (flags & ADS ? dt : -dt) * 5, 0, 1);
  f.height = f.crouched ? CROUCH : STAND;

  const slot = f.weapons[f.slot];
  if (b.gun && slot.id !== b.gun) {
    f.slot = WEAPONS[b.gun].secondary ? 1 : 0;
    f.weapons[f.slot].id = b.gun;
    emit('swap', f);
  }
  if (flags & RELOAD) {
    if (!f.reloadSeen) {
      f.reloading = WEAPONS[f.weapons[f.slot].id].reload;
      emit('reload', f);
    }
  } else f.reloading = 0;
  f.reloadSeen = !!(flags & RELOAD);
  if (flags & SHIELD && !f.shieldUp) emit('shield', f);
  if (flags & DODGE && f.dodge <= 0) {
    f.dodgeDir.set(f.vel.x, 0, f.vel.z).normalize();
    emit('dodge', f);
  }
  f.shieldUp = !!(flags & SHIELD);
  f.dodge = flags & DODGE ? 0.2 : 0;

  if (f.grounded && f.slide <= 0) f.stride += Math.hypot(f.vel.x, f.vel.z) * dt;
  f.eye = lerp(f.eye, f.slide > 0 ? 0.8 : f.crouched ? 1.02 : 1.62, damp(14, dt));
  f.viewY = Math.abs(f.pos.y - f.viewY) > 1.5 || !f.grounded ? f.pos.y : lerp(f.viewY, f.pos.y, damp(18, dt));
}
