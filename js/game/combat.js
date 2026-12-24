/**
 * Shooting, melee, damage, kills and score.
 */
import { V3, angleDiff, clamp, damp, emit, lerp } from '../core/util.js';
import { game } from '../core/state.js';
import { canSee, rayWorld } from '../world/collision.js';
import { DODGE, MOUNT, aimDir, eyePos, weaponOf } from './fighter.js';
import { fireProjectile, placeMine, throwGrenade, throwSmoke } from './projectiles.js';
import { MELEE, STREAKS, WEAPONS } from './weapons.js';

const DEG = Math.PI / 180;
export const isEnemy = (a, b) => a !== b && a.team !== b.team;

export function updateWeapon(f, dt, time) {
  const c = f.cmd,
    slot = f.weapons[f.slot],
    w = weaponOf(f);
  f.cool = Math.max(0, f.cool - dt);
  f.sprintOut = Math.max(0, f.sprintOut - dt);
  f.bloom = Math.max(0, f.bloom - dt * 4);
  f.semiBuffer = c.firePressed ? 0.12 : f.semiBuffer - dt; // a press just before the gun is ready still counts
  f.reloadBuffer = c.reload ? 0.3 : f.reloadBuffer - dt;
  const settle = damp(f.cool > 0 ? 3 : 8, dt);
  f.recoilPitch = lerp(f.recoilPitch, 0, settle);
  f.recoilYaw = lerp(f.recoilYaw, 0, settle);

  if (f.meleeing > 0) f.meleeing -= dt;
  if (f.swapping > 0) f.swapping -= dt;

  if (c.swap && f.meleeing <= 0) {
    if (f.reloading > 0) cancelReload(f);
    f.burstLeft = 0;
    f.slot = 1 - f.slot;
    f.swapping = 0.4;
    f.ads = 0;
    emit('swap', f);
    return;
  }
  const trigger = w.auto ? c.fire : f.semiBuffer > 0 || f.burstLeft > 0;
  if (f.reloading > 0) {
    // cancel it: knife, throw, or pull the trigger. You can keep running while you reload.
    // Pulling the trigger after the new mag is in keeps it: you're shooting with it.
    const shootBack = trigger && (slot.ammo > 0 || f.magIn) && !f.shieldUp && f.dodge <= 0;
    if (shootBack && f.magIn) finishMag(f, slot);
    if (shootBack || c.melee || c.grenade) cancelReload(f);
    else {
      f.reloading -= dt;
      feed(f, slot, w, Math.min(1, 1 - f.reloading / w.reload));
      if (f.reloading <= 0) {
        f.reloading = 0;
        finishMag(f, slot);
        emit('reloaded', f);
      }
    }
  } else if ((f.reloadBuffer > 0 || slot.ammo === 0) && slot.ammo < w.mag && slot.reserve > 0 && f.swapping <= 0 && (f.cool <= 0 || (slot.ammo === 0 && 60 / w.rpm - f.cool > 0.25))) {
    // empty: the reload starts on its own a moment after the last shot, whatever the gun
    f.reloading = w.reload;
    f.reloadNeed = Math.min(w.mag - slot.ammo, slot.reserve);
    f.reloadDone = 0;
    f.magIn = false;
    emit('reload', f);
  }

  if (c.melee && f.meleeing <= 0 && f.swapping <= 0) melee(f);
  if (c.grenade && f.grenades > 0 && f.meleeing <= 0) {
    f.grenades--;
    f.burstLeft = 0;
    f.meleeing = 0.45;
    f.slash = false;
    useEquipment(f);
  }

  const canAim = c.ads && !f.shieldUp && f.dodge <= 0 && f.reloading <= 0 && f.swapping <= 0 && f.meleeing <= 0 && !f.mantle && !f.sprinting;
  f.ads = clamp(f.ads + (canAim ? dt : -dt * 1.3) / w.adsTime, 0, 1);

  if (!trigger || f.shieldUp || f.dodge > 0 || f.cool > 0 || f.swapping > 0 || f.meleeing > 0 || f.sprintOut > 0 || f.mantle || f.sprinting) return;
  if (slot.ammo <= 0) {
    f.burstLeft = 0;
    if (slot.reserve <= 0) {
      f.cool = 0.3;
      emit('dry', f);
    }
    return;
  }
  if (f.reloading > 0) return;
  f.semiBuffer = 0;
  slot.ammo--;
  f.cool = 60 / w.rpm;
  if (w.burst) {
    // a burst: the rounds after the first go out on their own, faster
    if (f.burstLeft <= 0) f.burstLeft = w.burst;
    f.burstLeft--;
    if (f.burstLeft > 0) f.cool = 60 / w.burstRpm;
  }
  shoot(f, slot.id, w, time);
}

/**
 * Rounds go in as the animation shows them going in: a magazine counts once it's slammed home (so cancelling
 * the last bit, the bolt rack, keeps it), and the shotgun keeps every shell already loaded.
 */
function feed(f, slot, w, t) {
  if (!(w.shells || slot.id === 'shotgun')) {
    // a magazine counts when the reload finishes (or you fire with it, once it's in)
    f.magIn = t >= 0.56;
    return;
  }
  const loaded = Math.floor(clamp((t - 0.12) / 0.62, 0, 1) * f.reloadNeed + 1e-6);
  const add = Math.min(loaded - f.reloadDone, slot.reserve);
  if (add > 0) {
    slot.ammo += add;
    slot.reserve -= add;
    f.reloadDone += add;
  }
}
function finishMag(f, slot) {
  const w = WEAPONS[slot.id];
  if (w.shells || slot.id === 'shotgun' || f.reloadDone > 0) return;
  const add = Math.min(f.reloadNeed ?? 0, slot.reserve, w.mag - slot.ammo);
  slot.ammo += add;
  slot.reserve -= add;
  f.reloadDone = add;
}
function cancelReload(f) {
  f.reloading = 0;
  f.magIn = false;
  emit('reloadCancel', f);
}

/**
 * How much of a hit gets through: rolling takes most of the sting out, and the lunchbox lid stops anything
 * from the front (explosions still get some through).
 */
export function protect(t, amount, info) {
  if (t.dodge > 0) amount *= DODGE.armor;
  if (t.shieldUp && info.from) {
    const toward = Math.atan2(-(info.from.x - t.pos.x), -(info.from.z - t.pos.z));
    if (Math.abs(angleDiff(toward, t.yaw)) < 1.2) amount *= info.blast ? 0.4 : 0;
  }
  return amount;
}

const right = new V3(),
  up = new V3();

function shoot(f, id, w, time) {
  const from = eyePos(f);
  const dir = aimDir(f);
  right.set(-dir.z, 0, dir.x).normalize();
  up.crossVectors(right, dir);

  let spread = lerp(w.spread[0] * (1 + f.bloom * 0.5), w.spread[1], f.ads * f.ads);
  if (f.mount) spread *= MOUNT.spread;
  if (!f.grounded) spread += 2.5 * (1 - f.ads * 0.6);
  else spread *= f.crouched && f.slide <= 0 ? 0.7 : 1 + Math.hypot(f.vel.x, f.vel.z) * 0.06 * (1 - f.ads);
  f.bloom = Math.min(1.6, f.bloom + 0.22);

  if (w.proj) {
    // something you can see fly: projectiles.js takes it from here
    const d = dir.clone();
    const a = Math.random() * Math.PI * 2, r = Math.tan(spread * DEG) * Math.sqrt(Math.random());
    d.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    kickBack(f, w, time);
    emit('shot', { f, id, ends: [] });
    return fireProjectile(f, id, from.addScaledVector(d, 0.45), d);
  }
  const reach = w.stream ? w.range[1] + 1.5 : 160; // water only goes so far

  const ends = [];
  const damage = new Map(); // add pellets up, so a shotgun blast counts as one hit
  for (let i = 0; i < w.pellets; i++) {
    const a = Math.random() * Math.PI * 2,
      r = Math.tan(spread * DEG) * Math.sqrt(Math.random());
    const d = dir.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    const wall = rayWorld(from, d, reach);
    const end = { t: wall ? wall.t : reach, normal: wall?.normal.clone(), fighter: null, head: false };
    for (const t of game.fighters) {
      if (!t.alive || !isEnemy(f, t)) continue;
      const h = rayFighter(from, d, t, end.t);
      if (h) Object.assign(end, { t: h.t, fighter: t, head: h.head, normal: null });
    }
    end.point = from.clone().addScaledVector(d, end.t);
    ends.push(end);
    if (end.fighter) {
      const fade = clamp((end.t - w.range[0]) / (w.range[1] - w.range[0]), 0, 1);
      const dmg = lerp(w.damage[0], w.damage[1], fade) * (end.head ? w.head : 1);
      const sum = damage.get(end.fighter) || { dmg: 0, head: false, point: end.point };
      sum.dmg += dmg;
      sum.head ||= end.head;
      damage.set(end.fighter, sum);
    }
  }
  kickBack(f, w, time);
  emit('shot', { f, id, ends });
  for (const [target, h] of damage) hurt(target, h.dmg, f, { weapon: w.name, head: h.head, from, point: h.point, soak: !!w.stream });
}

function kickBack(f, w, time) {
  const braced = f.mount ? MOUNT.recoil : 1; // resting on cover soaks up most of the kick
  f.recoilPitch = Math.min(f.recoilPitch + w.kick[0] * DEG * (f.crouched ? 0.75 : 1) * braced, 9 * DEG);
  f.recoilYaw += (Math.random() - 0.5) * 2 * w.kick[1] * DEG * braced;
  if (!w.stream && !(w.proj && w.proj.look === 'bolt')) f.pingAt = time; // water and rubber bands don't show on the minimap
}

/** G: whatever you brought. */
function useEquipment(f) {
  if (f.equip === 'mine') placeMine(f);
  else if (f.equip === 'smoke') throwSmoke(f);
  else throwGrenade(f);
}

/** Ray against a soldier: a ball for the head, an upright cylinder for the rest. */
export function rayFighter(o, d, f, max) {
  const k = f.height / 1.8;
  const hx = f.pos.x - o.x,
    hz = f.pos.z - o.z;
  // quick reject
  const along = hx * d.x + (f.pos.y + 0.9 - o.y) * d.y + hz * d.z;
  if (along < -1 || along > max + 1.5) return null;

  let best = null;
  // the head: where it really is, leaning out of cover or risen over it
  const ex = hx + (f.leanX || 0), ez = hz + (f.leanZ || 0);
  const hy = f.pos.y + 1.62 * k + (f.rise || 0) - o.y;
  const b = ex * d.x + hy * d.y + ez * d.z;
  const q = ex * ex + hy * hy + ez * ez - b * b;
  if (q < 0.21 * 0.21) {
    const t = b - Math.sqrt(0.21 * 0.21 - q);
    if (t > 0 && t < max) best = { t, head: true };
  }
  const R = 0.36,
    A = d.x * d.x + d.z * d.z;
  if (A > 1e-9) {
    const B = -(hx * d.x + hz * d.z),
      C = hx * hx + hz * hz - R * R,
      D = B * B - A * C;
    if (D > 0) {
      const t = (-B - Math.sqrt(D)) / A,
        y = o.y + d.y * t;
      if (t > 0 && t < max && y > f.pos.y && y < f.pos.y + 1.44 * k && (!best || t < best.t)) best = { t, head: false };
    }
  }
  return best;
}

function melee(f) {
  const m = MELEE[f.melee] ?? MELEE.knife;
  const [reach, damage, name] = f.broken ? [2.1, 34, 'Broken toy'] : [m.reach, m.damage, m.name];
  f.meleeing = f.broken ? 1 : m.time;
  f.slash = true;
  f.burstLeft = 0;
  f.reloading = 0;
  const dir = aimDir(f),
    from = eyePos(f);
  // lunge: an enemy a couple of steps away and roughly in front gets closed on and hit, like COD
  const lunge = f.broken ? 0 : 2.2;
  let hit = null, best = Infinity;
  for (const t of game.fighters) {
    if (!t.alive || !isEnemy(f, t)) continue;
    const to = eyePos(t).sub(from);
    const d = to.length();
    const cone = d < reach ? 0.6 : 0.82; // further away, you have to be aiming closer to them
    if (d < reach + lunge && d < best && to.normalize().dot(dir) > cone && canSee(from, eyePos(t))) {
      hit = t;
      best = d;
    }
  }
  if (hit && best > reach * 0.7) {
    // dash in: most of the gap in about a tenth of a second
    const to = hit.pos.clone().sub(f.pos).setY(0);
    const gap = Math.max(0, to.length() - 1.1);
    f.lunge = { dir: to.normalize(), speed: gap / 0.12, t: 0.12 };
  }
  emit('melee', { f, hit });
  if (hit) hurt(hit, damage, f, { weapon: name, from });
}

export function explode(point, radius, damage, owner, weapon) {
  emit('boom', { point: point.clone(), radius });
  if (game.net === 'client') return; // the host works out who got hurt
  const from = point.clone();
  from.y += 0.25;
  for (const t of game.fighters) {
    if (!t.alive || (t !== owner && !isEnemy(owner, t))) continue;
    const chest = t.pos.clone();
    chest.y += t.height * 0.55;
    const d = Math.max(0, chest.distanceTo(from) - 0.4);
    if (d > radius || !canSee(from, chest)) continue;
    hurt(t, damage * (1 - 0.7 * (d / radius)), owner, { weapon, from: point, blast: true });
  }
}

export function hurt(target, amount, by, info = {}) {
  if (!target.alive || game.match?.over) return;
  if (game.time - target.spawnedAt < (target.broken ? 0.4 : 1.2) && target !== by) return; // spawn protection
  amount = protect(target, amount, info);
  if (amount <= 0) return emit('blocked', { target, by, ...info });
  if (game.net === 'client') {
    // show the hit right away, and let the host do the damage
    if (by !== game.me) return;
    emit('hurt', { target, by, amount, ...info, killed: false });
    emit('askHit', { target, amount, ...info });
    return;
  }
  target.hp -= amount;
  target.hurtAt = game.time;
  if (info.soak) target.soaked = 1.3;
  if (by !== target) target.damagers.set(by, (target.damagers.get(by) || 0) + amount);
  emit('hurt', { target, by, amount, ...info, killed: target.hp <= 0 });
  if (target.hp <= 0) kill(target, by, info);
}

function kill(target, by, info) {
  target.alive = false;
  target.hp = 0;
  target.deaths++;
  target.respawnAt = target.broken ? game.time + 1.5 : game.match.info.coop ? 1e9 : game.time + 3; // in co-op you're back next wave
  const enemy = by !== target;
  if (enemy) {
    by.kills++;
    by.damagers.delete(target);
  }
  emit('kill', { target, by, ...info });
  if (enemy) {
    const points = (target.broken ? 50 : 100) + (info.head ? 25 : 0);
    addScore(by, points, info.head ? 'Headshot' : target.broken ? 'Toy snapped' : 'Enemy snapped');
  }
  for (const [helper, dmg] of target.damagers)
    if (helper !== by && dmg >= 25) {
      helper.assists++;
      addScore(helper, Math.min(75, Math.round(dmg / 5) * 5), 'Assist');
    }
  target.damagers.clear();
}

export function addScore(f, points, label) {
  f.score += points;
  f.cash += points; // for the toy chest
  const before = f.life;
  if (f.alive) f.life += points;
  emit('score', { f, points, label });
  // streaks loop, so staying alive keeps paying out
  const loop = STREAKS[STREAKS.length - 1].cost;
  for (const s of STREAKS) {
    const earned = Math.floor((f.life - s.cost) / loop) - Math.floor((before - s.cost) / loop);
    if (f.life >= s.cost && earned > 0) {
      f.streaks[s.id] = Math.min(2, (f.streaks[s.id] || 0) + 1);
      emit('streakReady', { f, streak: s });
    }
  }
}

export { WEAPONS };
