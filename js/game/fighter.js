/**
 * One soldier: creating them and moving them.
 *
 * Players and bots are driven the same way, by a `cmd` object saying what they want to do this step. Online
 * play can send the same object over the network, so nothing in here cares where it came from.
 */
import { V3, angleDiff, clamp, damp, dirFrom, emit, lerp } from '../core/util.js';
import { game } from '../core/state.js';
import { findLedge, isClear, moveBody, rayWorld } from '../world/collision.js';
import { WEAPONS } from './weapons.js';
import { updateWeapon } from './combat.js';

export const MOVE = {
  walk: 5.4, sprint: 7.9, tac: 9.6, crouch: 2.9, ads: 3.4,
  slide: 11.5, slideTime: 0.7, jump: 7.3, tacTime: 2.2,
};
/** Dodge roll: a quick burst any direction. You take a lot less damage while rolling. */
export const DODGE = { speed: 13, time: 0.34, cool: 2.2, armor: 0.4 };
/** Lunchbox lid: blocks bullets and knives from the front. Lasts 3 seconds, then needs to recharge. */
export const SHIELD = { time: 3, recharge: 0.45, min: 0.6 };
export const STAND = 1.8,
  CROUCH = 1.15;

export const newCmd = () => ({
  x: 0, z: 0, yaw: 0, pitch: 0, // where to go (world direction, length 0-1) and where to look
  jump: false, crouch: false, crouchPressed: false, sprint: false, tac: false,
  fire: false, firePressed: false, ads: false, reload: false,
  swap: false, grenade: false, melee: false,
  shield: false, mount: false, peek: 0,
});

let nextId = 1;
export function createFighter({ id = nextId, name, team, isBot, owner = null, gun = 'ar', side = 'pistol', melee = 'knife', equip = 'grenade', color, gunColor = 'team', skill = 1, broken = false, maxHp = 100 }) {
  nextId = Math.max(nextId, id) + 1;
  return {
    id, name, team, isBot: !!isBot, color, gun, side, melee, equip, gunColor, skill, soaked: 0, burstLeft: 0,
    owner, // the player this soldier belongs to, or null for bots
    remote: false, // moved by another computer: see net/proxy.js
    broken, pace: 1, // a broken toy, and how fast it shambles
    maxHp, cash: 0, spawns: 0, poses: [],
    pos: new V3(), vel: new V3(), radius: 0.4, height: STAND, grounded: true, landed: 0,
    yaw: 0, pitch: 0, recoilPitch: 0, recoilYaw: 0,
    eye: 1.62, viewY: 0, // eye height, and a smoothed height so stairs don't jolt
    alive: false, hp: 100, hurtAt: -99, respawnAt: 0, spawnedAt: 0,
    dodge: 0, dodgeCool: 0, dodgeDir: new V3(), shieldUp: false, shieldLeft: SHIELD.time, shieldLatch: false,
    mount: null, lean: 0, rise: 0, leanX: 0, leanZ: 0,
    sprinting: false, tacLeft: MOVE.tacTime, tacOn: false, crouched: false, slide: 0, slideDir: new V3(), mantle: null, stride: 0,
    weapons: [], slot: 0, cool: 0, reloading: 0, swapping: 0, meleeing: 0, ads: 0, bloom: 0, sprintOut: 0, semiBuffer: 0, reloadBuffer: 0, grenades: 1,
    kills: 0, deaths: 0, assists: 0, score: 0, life: 0, streaks: {}, damagers: new Map(),
    pingAt: -99, // last time a gunshot gave away their position
    cmd: newCmd(),
  };
}

export const weaponOf = (f) => WEAPONS[f.weapons[f.slot].id];

export function spawnFighter(f, at, yaw, time) {
  f.pos.copy(at);
  f.vel.set(0, 0, 0);
  f.yaw = f.cmd.yaw = yaw;
  f.pitch = f.cmd.pitch = 0;
  Object.assign(f, {
    alive: true, hp: f.maxHp, height: STAND, eye: 1.62, viewY: at.y, spawnedAt: time, hurtAt: -99, grounded: true,
    slot: 0, cool: 0, reloading: 0, swapping: 0.35, meleeing: 0, ads: 0, bloom: 0, slide: 0, mantle: null, crouched: false,
    sprinting: false, tacLeft: MOVE.tacTime, recoilPitch: 0, mount: null, lean: 0, rise: 0, leanX: 0, leanZ: 0, dodge: 0, dodgeCool: 0, shieldUp: false, shieldLeft: SHIELD.time, shieldLatch: false, recoilYaw: 0, grenades: 1, life: 0, soaked: 0, burstLeft: 0,
  });
  f.spawns++;
  f.damagers.clear();
  f.weapons = [f.gun, WEAPONS[f.side]?.secondary ? f.side : 'pistol'].map((id) => ({ id, ammo: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }));
  emit('spawn', f);
}

/** Where your eyes are: leaning out of cover shifts them sideways, mounting on a ledge lifts them. */
export const eyePos = (f, out = new V3()) => out.set(f.pos.x + (f.leanX || 0), f.pos.y + f.eye + (f.rise || 0), f.pos.z + (f.leanZ || 0));

/** Mounting: braced on cover you lean out (or rise over it) and the gun kicks a lot less. */
export const MOUNT = { reach: 1.3, lean: 0.6, recoil: 0.35, spread: 0.5 };
const ray = new V3();
/** What there is to mount on right in front: a ledge to rise over, or a corner to lean around. */
export function findMount(f) {
  const fx = -Math.sin(f.yaw), fz = -Math.cos(f.yaw), rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw);
  const eyeY = f.pos.y + f.eye;
  const fwd = new V3(fx, 0, fz);
  const blocked = (side, dy) => !!rayWorld(ray.set(f.pos.x + rx * side, eyeY + dy, f.pos.z + rz * side), fwd, MOUNT.reach);
  // a corner: the way ahead is blocked at eye height, but open just to one side
  if (blocked(0, 0)) {
    const left = !blocked(-MOUNT.lean, 0), right = !blocked(MOUNT.lean, 0);
    if (left || right) return { lean: right ? 1 : -1, rise: 0 };
    // a ledge above eye height that you could still rise over (crouched behind something)
    for (let dy = 0.1; dy <= 0.7; dy += 0.1) if (!blocked(0, dy)) return { lean: 0, rise: Math.min(0.75, dy + 0.25) };
    return null;
  }
  // a ledge: blocked lower down, clear at eye height. Rise or settle so your eyes sit just over the top
  for (let dy = -0.1; dy >= -0.9; dy -= 0.1) if (blocked(0, dy)) return { lean: 0, rise: Math.max(-0.45, dy + 0.3) };
  return null;
}
export const aimDir = (f, out = new V3()) => dirFrom(f.yaw + f.recoilYaw, f.pitch + f.recoilPitch, out);

export function stepFighter(f, dt, time) {
  const c = f.cmd;
  f.yaw = c.yaw;
  f.pitch = clamp(c.pitch, -1.5, 1.5);
  const want = Math.min(1, Math.hypot(c.x, c.z));

  if (f.mantle) {
    stepMantle(f, dt);
  } else {
    const gun = weaponOf(f);
    const forward = want > 0.1 ? (-Math.sin(f.yaw) * c.x - Math.cos(f.yaw) * c.z) / want : 0;

    // lunchbox lid: hold to raise it. Let go when it runs out before raising it again
    if (!c.shield) f.shieldLatch = false;
    const canShield = !f.broken && f.meleeing <= 0 && f.swapping <= 0 && f.dodge <= 0 && !f.shieldLatch;
    const raise = c.shield && canShield && (f.shieldUp ? f.shieldLeft > 0 : f.shieldLeft > SHIELD.min);
    if (raise && !f.shieldUp) emit('shield', f);
    if (f.shieldUp && f.shieldLeft <= 0) f.shieldLatch = true;
    f.shieldUp = raise;
    f.shieldLeft = f.shieldUp ? f.shieldLeft - dt : Math.min(SHIELD.time, f.shieldLeft + dt * SHIELD.recharge);

    // mounting: V while aiming braces you on the cover in front. Moving, jumping or letting go of aim
    // gets you off it again
    if (c.mount && !f.broken) {
      if (f.mount) f.mount = null;
      else if (f.grounded && f.slide <= 0) {
        const m = findMount(f);
        if (m) {
          f.mount = { ...m, yaw: f.yaw, x: f.pos.x, z: f.pos.z };
          emit('mount', f);
        }
      }
    }
    if (f.mount && (!c.ads || want > 0.2 || c.jump || !f.grounded || f.dodge > 0 || f.shieldUp || Math.abs(angleDiff(f.yaw, f.mount.yaw)) > 1.1)) f.mount = null;
    // peeking: hold Q or E to lean out, any time you're not sprinting or mounted. Not through walls,
    // though: a wall at your side stops the lean short
    let leanTo = f.mount ? f.mount.lean : f.sprinting || f.slide > 0 || f.broken ? 0 : clamp(c.peek || 0, -1, 1);
    if (leanTo && !f.mount) {
      const side = new V3(Math.cos(f.yaw) * Math.sign(leanTo), 0, -Math.sin(f.yaw) * Math.sign(leanTo));
      const hit = rayWorld(new V3(f.pos.x, f.pos.y + f.eye, f.pos.z), side, MOUNT.lean + 0.25);
      if (hit) leanTo = Math.sign(leanTo) * clamp((hit.t - 0.25) / MOUNT.lean, 0, 1);
    }
    f.lean = lerp(f.lean, leanTo, damp(12, dt));
    f.rise = lerp(f.rise, f.mount ? f.mount.rise : 0, damp(12, dt));
    {
      const yaw = f.mount ? f.mount.yaw : f.yaw;
      f.leanX = Math.cos(yaw) * f.lean * MOUNT.lean;
      f.leanZ = -Math.sin(yaw) * f.lean * MOUNT.lean;
    }
    const busy = c.ads || c.fire || f.meleeing > 0 || f.shieldUp;

    // slide: crouch while sprinting
    if (c.crouchPressed && f.sprinting && f.grounded && f.slide <= 0) {
      f.slide = MOVE.slideTime;
      f.slideDir.set(c.x / want, 0, c.z / want);
      emit('slide', f);
    }
    if (f.slide > 0) f.slide -= dt;
    const sliding = f.slide > 0;

    const low = c.crouch || sliding || f.dodge > 0;
    if (low) f.crouched = true;
    else if (f.crouched && isClear(f.pos.x, f.pos.y + 0.6, f.pos.z, f.radius * 0.8, STAND - 0.6)) f.crouched = false;
    f.height = f.crouched ? CROUCH : STAND;

    const wasSprinting = f.sprinting;
    f.sprinting = c.sprint && forward > 0.5 && want > 0.5 && !busy && !f.crouched && f.dodge <= 0; // you can reload on the run
    if (wasSprinting && !f.sprinting) f.sprintOut = 0.12;
    f.tacOn = f.sprinting && c.tac && f.tacLeft > 0;
    f.tacLeft = f.tacOn ? f.tacLeft - dt : Math.min(MOVE.tacTime, f.tacLeft + dt * (f.sprinting ? 0.1 : 0.5));

    let speed = f.tacOn ? MOVE.tac : f.sprinting ? MOVE.sprint : f.crouched ? MOVE.crouch : lerp(MOVE.walk, MOVE.ads, f.ads);
    f.soaked = Math.max(0, f.soaked - dt);
    speed *= gun.move * f.pace * (f.shieldUp ? 0.75 : 1) * (Math.abs(f.lean) > 0.3 ? 0.6 : 1) * (f.soaked > 0 ? 0.68 : 1); // soaked: heavy and slow

    if (f.lunge) {
      // a melee lunge carries you into the target
      f.vel.x = f.lunge.dir.x * f.lunge.speed;
      f.vel.z = f.lunge.dir.z * f.lunge.speed;
      if ((f.lunge.t -= dt) <= 0) {
        f.vel.x *= 0.15;
        f.vel.z *= 0.15;
        f.lunge = null;
      }
    } else if (f.dodge > 0) {
      const s = DODGE.speed * (0.45 + 0.55 * (f.dodge / DODGE.time));
      f.vel.x = f.dodgeDir.x * s;
      f.vel.z = f.dodgeDir.z * s;
    } else if (sliding) {
      const s = MOVE.slide * (0.45 + 0.55 * (f.slide / MOVE.slideTime));
      f.vel.x = f.slideDir.x * s;
      f.vel.z = f.slideDir.z * s;
    } else {
      const grip = damp(f.grounded ? 13 : 2.6, dt);
      f.vel.x = lerp(f.vel.x, c.x * speed, grip);
      f.vel.z = lerp(f.vel.z, c.z * speed, grip);
    }

    // forgiving jumps: a press counts for a moment before you land, and just after you leave an edge
    if (c.jump && !f.jumpHeld) f.jumpBuffer = 0.15;
    f.jumpHeld = c.jump;
    f.jumpBuffer = Math.max(0, (f.jumpBuffer ?? 0) - dt);
    f.coyote = f.grounded ? 0.12 : Math.max(0, (f.coyote ?? 0) - dt);
    if ((c.jump || f.jumpBuffer > 0) && f.dodge <= 0) {
      const ledge = want > 0.1 ? findLedge(f, c.x / want, c.z / want) : null;
      if (ledge && ledge.y > f.pos.y + 0.56) {
        f.mantle = { t: 0, time: 0.22 + (ledge.y - f.pos.y) * 0.11, from: f.pos.clone(), to: ledge };
        f.slide = 0;
        emit('mantle', f);
      } else if ((f.grounded || f.coyote > 0) && !f.jumped && f.vel.y <= 0.5) {
        f.vel.y = MOVE.jump;
        f.grounded = false;
        f.coyote = f.jumpBuffer = 0;
        f.slide = 0;
        f.jumped = true;
        f.jumpAt = game.time;
        emit('jump', f);
      }
    }
    if (!c.jump) f.jumped = false;

    if (!f.mantle) moveBody(f, dt);
    if (f.landed > 4) emit('land', f);
    if (f.grounded && !sliding) f.stride += Math.hypot(f.vel.x, f.vel.z) * dt;
  }

  f.eye = lerp(f.eye, f.slide > 0 ? 0.8 : f.dodge > 0 ? 0.95 : f.crouched ? 1.02 : 1.62, damp(14, dt));
  f.viewY = Math.abs(f.pos.y - f.viewY) > 1.5 || !f.grounded ? f.pos.y : lerp(f.viewY, f.pos.y, damp(18, dt));

  if (game.net !== 'client') regen(f, dt, time);
  updateWeapon(f, dt, time);
  c.firePressed = c.crouchPressed = c.reload = c.swap = c.grenade = c.melee = c.dodge = c.mount = false;
}

/** Health comes back after a few quiet seconds. Not for broken toys. */
export function regen(f, dt, time) {
  if (!f.broken && time - f.hurtAt > 4 && f.hp < f.maxHp) f.hp = Math.min(f.maxHp, f.hp + 45 * dt);
}

function stepMantle(f, dt) {
  const m = f.mantle;
  m.t += dt / m.time;
  const t = Math.min(1, m.t);
  f.pos.y = lerp(m.from.y, m.to.y, Math.min(1, t * 1.5));
  const over = clamp((t - 0.4) / 0.6, 0, 1);
  f.pos.x = lerp(m.from.x, m.to.x, over);
  f.pos.z = lerp(m.from.z, m.to.z, over);
  f.vel.set(0, 0, 0);
  if (t >= 1) {
    f.mantle = null;
    f.grounded = true;
    f.jumped = true;
  }
}
