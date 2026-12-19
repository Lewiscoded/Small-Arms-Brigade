/**
 * Rules for the bigger modes.
 *
 * Domination: stand on a flag to take it. Your team scores for every flag it holds.
 * Broken Toys: waves of chewed-up soldiers come out at night. If everyone is down, it's over.
 */
import { V3, emit, on, pick, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { canSee } from '../world/collision.js';
import { findPath, nearestNode } from '../world/nav.js';
import { addScore } from './combat.js';
import { eyePos } from './fighter.js';
import { getMap, respawn } from './match.js';
import { WEAPONS } from './weapons.js';

export const FLAG_RADIUS = 3.6;
const BROKEN_COLORS = [0x6d7558, 0x84796a, 0x5f6a66, 0x8a6f5a];

export function setupMode(m) {
  if (m.mode === 'dom') {
    // prog runs from -1 (Tan) to 1 (Green); owner is -1 while nobody holds it
    m.flags = getMap().flags.map((f) => ({ ...f, owner: -1, prog: 0, fought: false }));
    m.tick = 0;
  }
  if (m.info.coop) Object.assign(m, { wave: 0, toSpawn: 0, nextWaveAt: game.time + 4, spawnAt: 0 });
}

/** Runs on the host. Returns true when the match is over. */
export function stepMode(m, dt) {
  if (m.mode === 'dom') return stepFlags(m, dt);
  if (m.info.coop) return stepWaves(m);
  return false;
}

/* ---------- Domination ---------- */
export const onFlag = (f, flag) => f.alive && Math.abs(f.pos.y - flag.y) < 2.4 && Math.hypot(f.pos.x - flag.x, f.pos.z - flag.z) < FLAG_RADIUS;

function stepFlags(m, dt) {
  for (const flag of m.flags) {
    const here = game.fighters.filter((f) => onFlag(f, flag));
    const n = [0, 1].map((t) => here.filter((f) => f.team === t).length);
    flag.fought = n[0] > 0 && n[1] > 0;
    if (flag.fought) continue;
    const team = n[0] ? 0 : n[1] ? 1 : -1;
    if (team < 0) {
      // nobody here: it drifts back to whoever owns it
      const home = flag.owner < 0 ? 0 : flag.owner === 0 ? 1 : -1;
      const d = home - flag.prog;
      flag.prog += Math.sign(d) * Math.min(Math.abs(d), dt * 0.12);
      continue;
    }
    const dir = team === 0 ? 1 : -1;
    flag.prog = Math.max(-1, Math.min(1, flag.prog + dir * dt * 0.2 * (1 + (Math.min(3, n[team]) - 1) * 0.5)));
    if (flag.owner >= 0 && flag.owner !== team && flag.prog * dir >= 0) {
      emit('flagLost', { id: flag.id, team: flag.owner });
      flag.owner = -1;
    }
    if (flag.owner !== team && flag.prog * dir >= 1) {
      flag.owner = team;
      emit('flagTaken', { id: flag.id, team });
      for (const f of here) addScore(f, 150, `Captured ${flag.id}`);
    }
  }
  m.tick += dt;
  if (m.tick >= 2.5) {
    m.tick -= 2.5;
    for (const flag of m.flags) if (flag.owner >= 0) m.scores[flag.owner]++;
  }
  return Math.max(...m.scores) >= m.limit;
}

/** Where a bot should go for the objective, or null to go hunting. */
export function modeGoal(f) {
  const m = game.match;
  if (m.mode !== 'dom' || Math.random() < 0.2) return null;
  const near = (flag) => nearestNode(new V3(flag.x + rand(-2, 2), flag.y, flag.z + rand(-2, 2)));
  const standing = m.flags.find((flag) => onFlag(f, flag));
  if (standing && (standing.owner !== f.team || Math.random() < 0.3)) return near(standing);
  const wanted = m.flags.filter((flag) => flag.owner !== f.team || flag.fought);
  const list = wanted.length ? wanted : m.flags;
  const far = (flag) => Math.hypot(flag.x - f.pos.x, flag.z - f.pos.z) + rand(0, 30);
  return near(list.map((flag) => [far(flag), flag]).sort((a, b) => a[0] - b[0])[0][1]);
}

/* ---------- Broken Toys ---------- */

/** A fixed set of broken toys that get reused as the waves come in. */
export function addBrokenToys(createFighter, players) {
  for (let i = 0; i < Math.min(14, 8 + players * 2); i++) {
    const f = createFighter({ name: 'Broken toy', team: 1, isBot: true, owner: null, gun: 'pistol', color: pick(BROKEN_COLORS), broken: true });
    game.fighters.push(f);
  }
}

const survivors = () => game.fighters.filter((f) => !f.broken);

function stepWaves(m) {
  const toys = game.fighters.filter((f) => f.broken);
  if (m.nextWaveAt && game.time > m.nextWaveAt) {
    m.wave++;
    m.nextWaveAt = 0;
    const humans = survivors().length;
    m.toSpawn = Math.round((5 + m.wave * 3) * (0.55 + humans * 0.45));
    m.spawnAt = game.time + 1;
    emit('waveStart', { wave: m.wave });
  }
  if (m.toSpawn > 0 && game.time > m.spawnAt) {
    const f = toys.find((t) => !t.alive && game.time > t.respawnAt);
    if (f) {
      f.maxHp = Math.min(420, 55 + m.wave * 16);
      f.pace = Math.min(1.3, 0.5 + m.wave * 0.06 + Math.random() * 0.22);
      respawn(f);
      m.toSpawn--;
      m.spawnAt = game.time + Math.max(0.3, 1.7 - m.wave * 0.12);
    }
  }
  m.left = m.toSpawn + toys.filter((t) => t.alive).length;
  if (!m.nextWaveAt && m.left === 0) {
    m.nextWaveAt = game.time + 8;
    emit('waveDone', { wave: m.wave });
    for (const f of survivors()) if (!f.alive) f.respawnAt = game.time;
  }
  return m.wave > 0 && survivors().every((f) => !f.alive && f.respawnAt > 1e8);
}

// ammo and a fresh popper between waves
on('waveDone', () => {
  for (const f of game.fighters) if (!f.remote && !f.broken && f.alive) restock(f);
});
export function restock(f) {
  for (const slot of f.weapons) {
    slot.ammo = WEAPONS[slot.id].mag;
    slot.reserve = WEAPONS[slot.id].reserve;
  }
  f.grenades = 1;
}

/** What the toy chest sells during Broken Toys. */
export const CHEST = { gun: 500, ammo: 250, reach: 4.5 };
export const atChest = (f) => {
  const c = getMap().chest;
  return game.match?.info.coop && f.alive && f.pos.y < 2 && Math.hypot(f.pos.x - c.x, f.pos.z - c.z) < CHEST.reach;
};
export function buy(f, what) {
  if (!atChest(f) || f.cash < CHEST[what]) return false;
  f.cash -= CHEST[what];
  if (what === 'ammo') restock(f);
  else {
    const id = pick(Object.keys(WEAPONS).filter((g) => !WEAPONS[g].secondary && g !== f.weapons[0].id));
    f.weapons[0] = { id, ammo: WEAPONS[id].mag, reserve: WEAPONS[id].reserve };
    Object.assign(f, { slot: 0, reloading: 0, swapping: 0.5, ads: 0 });
    emit('swap', f);
  }
  emit('bought', { f, what });
  return true;
}

/** Shamble at the closest soldier and swing. */
export function thinkBrokenToy(f, dt) {
  const b = f.brain, c = f.cmd;
  c.x = c.z = 0;
  c.jump = false;
  let target = null, best = Infinity;
  for (const t of game.fighters) {
    if (!t.alive || t.team === f.team) continue;
    const d = f.pos.distanceTo(t.pos);
    if (d < best) { best = d; target = t; }
  }
  if (!target) return;

  const straight = best < 7 && Math.abs(target.pos.y - f.pos.y) < 0.8 && canSee(eyePos(f), eyePos(target));
  let tx = target.pos.x, tz = target.pos.z;
  if (!straight) {
    if (!b.path || b.at >= b.path.length || game.time > b.repathAt) {
      b.path = findPath(nearestNode(f.pos), nearestNode(target.pos));
      b.at = 1;
      b.repathAt = game.time + rand(0.9, 1.6);
    }
    let n = b.path?.[b.at];
    while (n && Math.hypot(n.x - f.pos.x, n.z - f.pos.z) < 0.55 && Math.abs(n.y - f.pos.y) < 1) n = b.path[++b.at];
    if (n) {
      tx = n.x;
      tz = n.z;
      if (n.y - f.pos.y > 0.56 && Math.hypot(n.x - f.pos.x, n.z - f.pos.z) < 1.5) c.jump = true;
    }
  }
  const dx = tx - f.pos.x, dz = tz - f.pos.z, d = Math.hypot(dx, dz) || 1;
  const reach = best < 1.75;
  if (!reach) { c.x = dx / d; c.z = dz / d; }
  // spread out instead of stacking up
  for (const o of game.fighters) {
    if (!o.broken || o === f || !o.alive) continue;
    const ox = f.pos.x - o.pos.x, oz = f.pos.z - o.pos.z, od = Math.hypot(ox, oz);
    if (od < 0.9 && od > 0.01) { c.x += (ox / od) * 0.5; c.z += (oz / od) * 0.5; }
  }
  const len = Math.hypot(c.x, c.z);
  if (len > 1) { c.x /= len; c.z /= len; }
  c.yaw = Math.atan2(-(target.pos.x - f.pos.x), -(target.pos.z - f.pos.z));
  if (!reach && !straight) c.yaw = Math.atan2(-dx, -dz);
  c.pitch = 0;

  // wind up, then hit: step back in time and it misses
  b.wind = reach ? (b.wind || 0) + dt : 0;
  if (b.wind > 0.4 && f.meleeing <= 0) {
    c.melee = true;
    b.wind = 0;
  }

  b.stuck += dt;
  if (reach || f.pos.distanceTo(b.spot) > 0.7) {
    b.spot.copy(f.pos);
    b.stuck = 0;
  } else if (b.stuck > 1) {
    c.jump = true;
    b.path = null;
    if (b.stuck > 7) respawn(f); // wedged somewhere: crawl out of another corner
  }
}
