/**
 * Bot AI. Each step a bot looks around, picks somewhere to be, and fills in its cmd just like a player would.
 */
import { V3, angleDiff, clamp, damp, lerp, on, pick, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { GRAVITY, canSee } from '../world/collision.js';
import { findPath, nearestNode, nodes } from '../world/nav.js';
import { isEnemy } from './combat.js';
import { eyePos, weaponOf } from './fighter.js';
import { modeGoal } from './modes.js';
import { nearestCrate } from './pickups.js';
import { WEAPONS } from './weapons.js';
import { grenadesNear, smokeBlocks } from './projectiles.js';
import { useStreak } from './streaks.js';

/** react: seconds before shooting back, error: aim wobble in radians, turn: how fast they swing around */
export const SKILLS = [
  { name: 'Recruit', react: 0.62, error: 0.085, turn: 5, head: 0 },
  { name: 'Regular', react: 0.36, error: 0.048, turn: 7.5, head: 0.12 },
  { name: 'Hardened', react: 0.22, error: 0.027, turn: 10, head: 0.25 },
  { name: 'Veteran', react: 0.13, error: 0.014, turn: 14, head: 0.45 },
];

export const BOT_NAMES = [
  'Sgt. Sprue', 'Melty', 'Cpl. Crayon', 'Flashmold', 'Pvt. Parts', 'Bazooka Bo', 'Two-Tone', 'Minesweep Mike',
  'Kneeling Neil', 'Radio Ray', 'Lt. Lint', 'Dusty', 'Chewed Chuck', 'Stumpy', 'Capt. Carpet', 'Bent Rifle Bill',
  'Polly Styrene', 'Gunny Glue', 'Prone Joan', 'Waffle Base',
];

/** Sight range and the distance each gun likes to fight at. */
const COMFORT = { ar: 16, smg: 8, shotgun: 5, lmg: 18, sniper: 32, pistol: 10, burst: 16, dmr: 24, foam: 12, dbl: 4, rocket: 16, cork: 14, crossbow: 26, soaker: 6, revolver: 11, slingshot: 13 };

export const newBrain = () => ({
  target: null, seenFor: 0, lastSeen: null, lastSeenAt: -99, scanAt: 0, aimHead: false,
  path: null, at: 0, repathAt: 0, stuck: 0, spot: new V3(), strafe: 1, strafeAt: 0, errX: 0, errY: 0, errAt: 0, goalErrX: 0, goalErrY: 0,
  burst: 0, streakAt: 0, dodgeWish: false, crouchUntil: 0, scanYaw: 0,
});

on('spawn', (f) => { f.brain = newBrain(); });
on('hurt', ({ target, by }) => {
  if (!target.isBot || !target.brain || by === target) return;
  if (Math.random() < 0.12 + SKILLS[target.skill].head * 0.6) target.brain.dodgeWish = true; // roll out of it
  if (target.brain.target) return;
  target.brain.lastSeen = by.pos.clone(); // turn toward whoever shot them
  target.brain.lastSeenAt = game.time;
  target.brain.path = null;
});

const a = new V3(), b = new V3();

function look(f, brain) {
  brain.scanAt = game.time + rand(0.12, 0.22);
  eyePos(f, a);
  let best = null,
    bd = Infinity;
  for (const t of game.fighters) {
    if (!t.alive || !isEnemy(f, t)) continue;
    const d = f.pos.distanceTo(t.pos);
    if (d > 70 || d >= bd) continue;
    const off = Math.abs(angleDiff(Math.atan2(-(t.pos.x - f.pos.x), -(t.pos.z - f.pos.z)), f.yaw));
    const known = t === brain.target || game.time - t.pingAt < 0.6;
    if (off > (known ? 1.9 : 1.05) && d > 3.5) continue;
    b.set(t.pos.x, t.pos.y + t.height * 0.85, t.pos.z);
    if (!canSee(a, b) || smokeBlocks(a, b)) continue;
    best = t;
    bd = d;
  }
  if (best !== brain.target) {
    brain.seenFor = 0;
    brain.aimHead = Math.random() < SKILLS[f.skill].head;
  }
  brain.target = best;
  if (best) {
    brain.lastSeen = best.pos.clone();
    brain.lastSeenAt = game.time;
  }
}

function chooseGoal(f, brain) {
  const left = f.weapons.reduce((n, s) => n + s.ammo + s.reserve, 0);
  if (left < WEAPONS[f.weapons[0].id].mag) {
    const crate = nearestCrate(f); // running dry
    if (crate) return crate;
  }
  const objective = modeGoal(f);
  if (objective) return objective;
  if (brain.lastSeen && game.time - brain.lastSeenAt < 6) {
    const p = brain.lastSeen;
    brain.lastSeen = null;
    return nearestNode(p);
  }
  // usually head toward the fight, sometimes wander to a spot of their own
  const enemies = game.fighters.filter((t) => t.alive && isEnemy(f, t));
  if (enemies.length && Math.random() < 0.65) {
    const e = pick(enemies).pos;
    return nearestNode(new V3(e.x + rand(-9, 9), e.y, e.z + rand(-9, 9)));
  }
  // high ground is worth a look
  for (let i = 0; i < 6; i++) {
    const n = pick(nodes);
    if (n.y > 3 || Math.random() < 0.3) return n;
  }
  return pick(nodes);
}

export function thinkBot(f, dt) {
  const brain = f.brain,
    c = f.cmd,
    skill = SKILLS[f.skill],
    now = game.time;
  c.x = c.z = 0;
  c.jump = c.fire = c.ads = c.sprint = c.tac = c.shield = false;
  c.crouch = now < brain.crouchUntil;

  if (now > brain.scanAt) look(f, brain);
  const t = brain.target?.alive ? brain.target : null;
  const gun = weaponOf(f),
    ammo = f.weapons[f.slot];

  // where to walk
  if (!brain.path || brain.at >= brain.path.length || now > brain.repathAt) {
    brain.path = findPath(nearestNode(f.pos), chooseGoal(f, brain));
    brain.at = 1;
    brain.repathAt = now + rand(7, 12);
  }
  let nextNode = brain.path?.[brain.at];
  while (nextNode && Math.hypot(nextNode.x - f.pos.x, nextNode.z - f.pos.z) < 0.55 && Math.abs(nextNode.y - f.pos.y) < 1) nextNode = brain.path[++brain.at];
  let wx = 0, wz = 0;
  if (nextNode) {
    wx = nextNode.x - f.pos.x;
    wz = nextNode.z - f.pos.z;
    const d = Math.hypot(wx, wz) || 1;
    wx /= d;
    wz /= d;
    if (nextNode.y - f.pos.y > 0.56 && d < 1.5) c.jump = true;
  }

  let yaw, pitch;
  if (t) {
    brain.seenFor += dt;
    const dist = f.pos.distanceTo(t.pos);
    // aim wobbles around the target and settles the longer they look
    if (now > brain.errAt) {
      brain.errAt = now + rand(0.25, 0.6);
      const wobble = skill.error * (brain.seenFor < 1 ? 1.5 : 1);
      brain.goalErrX = rand(-1, 1) * wobble;
      brain.goalErrY = rand(-0.6, 0.6) * wobble;
    }
    brain.errX = lerp(brain.errX, brain.goalErrX, damp(6, dt));
    brain.errY = lerp(brain.errY, brain.goalErrY, damp(6, dt));
    const ty = t.pos.y + t.height * (brain.aimHead ? 0.9 : 0.62) - (f.pos.y + f.eye);
    yaw = Math.atan2(-(t.pos.x - f.pos.x), -(t.pos.z - f.pos.z)) + brain.errX;
    pitch = Math.atan2(ty, Math.hypot(t.pos.x - f.pos.x, t.pos.z - f.pos.z)) + brain.errY - f.recoilPitch * 0.7;
    if (gun.proj) {
      // things that fly: lead a moving target and aim over the drop
      const flight = dist / gun.proj.speed;
      yaw = Math.atan2(-(t.pos.x + t.vel.x * flight - f.pos.x), -(t.pos.z + t.vel.z * flight - f.pos.z)) + brain.errX;
      pitch += Math.atan2(0.5 * GRAVITY * gun.proj.drop * flight * flight, dist);
      if (gun.proj.blast && t.pos.y <= f.pos.y + 1) pitch -= Math.atan2(0.9, dist); // rockets at the feet
    }

    c.ads = dist > 7 && gun.pellets === 1 && !gun.stream;
    // up close, knife them (sometimes; better bots more often)
    if (dist < 3.6 && f.meleeing <= 0 && Math.random() < 0.05 + f.skill * 0.04) c.melee = true;
    const off = Math.abs(angleDiff(yaw, f.yaw));
    const close = Math.atan2(0.5, dist) + 0.02;
    if (brain.seenFor > skill.react && off < close && (!c.ads || f.ads > 0.8 || dist < 12)) {
      brain.burst -= dt;
      if (brain.burst < -rand(0.12, 0.4)) brain.burst = dist > 22 ? rand(0.2, 0.45) : rand(0.5, 1.3);
      if (gun.auto) c.fire = brain.burst > 0;
      else if (f.cool <= 0 && Math.random() < dt * (gun.kind === 'Sniper rifle' ? 2 : 7)) c.firePressed = true;
    }

    // dance: strafe, back off or push depending on the gun
    if (now > brain.strafeAt) {
      brain.strafeAt = now + rand(0.35, 1.1);
      brain.strafe = pick([-1, 1, 1, -1, 0]);
      if (dist > 12 && Math.random() < 0.18) brain.crouchUntil = now + rand(0.5, 1.2);
    }
    const tx = (t.pos.x - f.pos.x) / dist,
      tz = (t.pos.z - f.pos.z) / dist;
    const push = clamp((dist - COMFORT[ammo.id]) / 6, -1, 1);
    const onPath = push > 0.3; // walking around things beats walking into them
    c.x = -tz * brain.strafe * 0.8 + (onPath ? wx * 0.8 : tx * push * 0.6);
    c.z = tx * brain.strafe * 0.8 + (onPath ? wz * 0.8 : tz * push * 0.6);
    if (f.pos.y > 2) { c.x *= 0.45; c.z *= 0.45; } // careful near edges
    if (dist > 9 && dist < 26 && f.grenades && Math.random() < dt * 0.1 * (f.skill + 1)) {
      pitch += 0.12;
      c.grenade = true;
    }
    if (dist < 2.2 && Math.random() < dt * 5) c.melee = true;
    if (f.streaks.marbles && t.pos.y > -1 && Math.random() < dt) useStreak(f, 'marbles', t.pos);
  } else {
    brain.seenFor = 0;
    c.x = wx;
    c.z = wz;
    const far = brain.path?.[Math.min(brain.at + 3, (brain.path?.length || 1) - 1)];
    const chasing = brain.lastSeen && now - brain.lastSeenAt < 1.5;
    if (chasing) yaw = Math.atan2(-(brain.lastSeen.x - f.pos.x), -(brain.lastSeen.z - f.pos.z));
    else yaw = far ? Math.atan2(-(far.x - f.pos.x), -(far.z - f.pos.z)) : f.yaw;
    pitch = far && !chasing ? clamp((far.y - f.pos.y) * 0.12, -0.4, 0.4) : 0;
    c.sprint = !chasing;
    if (ammo.ammo < gun.mag * 0.4) c.reload = true;
    if (f.streaks.uav && now > brain.streakAt) {
      brain.streakAt = now + 2;
      useStreak(f, 'uav');
    }
  }
  // a dry gun in a fight: pull the pistol. Back to the main gun when it's quiet
  const tooClose = t && WEAPONS[f.weapons[0].id].proj?.blast && f.pos.distanceTo(t.pos) < 5.5; // don't rocket your own feet
  if (f.slot === 0 && (ammo.ammo === 0 || tooClose) && t && f.weapons[1].ammo > 0 && f.swapping <= 0) c.swap = true;
  else if (f.slot === 1 && !t && f.swapping <= 0 && f.weapons[0].ammo + f.weapons[0].reserve > 0) c.swap = true;

  if (t) {
    // reloading in a fight: hide behind the lid. Got hit: maybe roll
    if (f.reloading > 0 && f.skill > 0 && f.pos.distanceTo(t.pos) > 4) c.shield = true;
    if (brain.dodgeWish) c.dodge = true;
  }
  brain.dodgeWish = false;
  const nade = grenadesNear(f.pos, 4.5);
  if (nade) {
    const dx = f.pos.x - nade.pos.x, dz = f.pos.z - nade.pos.z, d = Math.hypot(dx, dz) || 1;
    c.x = dx / d;
    c.z = dz / d;
  }
  const len = Math.hypot(c.x, c.z);
  if (len > 1) { c.x /= len; c.z /= len; }

  const turn = skill.turn * dt;
  c.yaw = f.yaw + clamp(angleDiff(yaw, f.yaw) * Math.min(1, turn * 1.6), -turn, turn);
  c.pitch = f.pitch + clamp((pitch - f.pitch) * Math.min(1, turn * 1.6), -turn, turn);

  // not getting anywhere? hop, then try another way
  if (len > 0.5 && !f.mantle) {
    brain.stuck += dt;
    if (f.pos.distanceTo(brain.spot) > 0.7) {
      brain.spot.copy(f.pos);
      brain.stuck = 0;
    } else if (brain.stuck > 0.7) {
      c.jump = true;
      if (brain.stuck > 1.3) {
        brain.path = null;
        brain.lastSeen = null;
        brain.stuck = 0;
      }
    }
  }
}
