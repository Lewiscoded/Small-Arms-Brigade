/**
 * Things that fly: grenades, marbles, and every gun that shoots something you can see (rockets, corks,
 * crossbow bolts, foam darts, pebbles). Also the two pieces of equipment that stay in the world: snap mines
 * and powder clouds.
 *
 * Who decides a hit: explosions are worked out by the host (combat.explode). A direct hit from a bolt, dart
 * or pebble is decided by the computer that fired it, the same as a bullet.
 */
import * as THREE from 'three';
import { V3, emit, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { plastic, mat } from '../render/materials.js';
import { scene } from '../render/renderer.js';
import { GRAVITY, rayWorld } from '../world/collision.js';
import { explode, hurt, isEnemy, rayFighter } from './combat.js';
import { aimDir, eyePos } from './fighter.js';
import { WEAPONS } from './weapons.js';

const list = [];

/* ---------- looks ---------- */
const nosePlusZ = (g) => g.rotateX(Math.PI / 2); // cylinders stand on y: lay them along +z
function merge(parts) {
  const group = new THREE.Group();
  for (const [geo, material, z = 0] of parts) {
    const m = new THREE.Mesh(geo, material);
    m.position.z = z;
    m.castShadow = true;
    group.add(m);
  }
  return group;
}
const M = {
  rocketRed: plastic(0xd8261c), rocketGold: mat(0xe7b23a, { metal: 0.6, rough: 0.3 }), stick: mat(0xc49a62, { tex: 'wood', rough: 0.8 }),
  cork: mat(0xc19661, { rough: 0.95 }), pencil: mat(0xf3c12a, { rough: 0.55 }), lead: mat(0x2e2a26, { rough: 0.4 }), wood: mat(0xe8c99a, { rough: 0.8 }), eraser: mat(0xe8838f, { rough: 0.9 }),
  foam: plastic(0xff7a1a, { rough: 0.85, coat: 0 }), tip: plastic(0x2b6fd0), pebble: mat(0x8f8a82, { rough: 0.9 }),
  mine: plastic(0x3d4a2b), button: plastic(0xd8261c), powder: plastic(0xf4f1ea), powderCap: plastic(0x7ec4ef), grenade: plastic(0x2f3a2a),
};
const LOOKS = {
  rocket: () => merge([
    [nosePlusZ(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 14)), M.rocketRed, 0],
    [nosePlusZ(new THREE.ConeGeometry(0.06, 0.14, 14)), M.rocketGold, 0.24],
    [nosePlusZ(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6)), M.stick, -0.45],
  ]),
  cork: () => merge([[nosePlusZ(new THREE.CylinderGeometry(0.075, 0.09, 0.15, 16)), M.cork]]),
  bolt: () => merge([
    [nosePlusZ(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 6)), M.pencil, 0],
    [nosePlusZ(new THREE.ConeGeometry(0.022, 0.06, 6)), M.wood, 0.26],
    [nosePlusZ(new THREE.ConeGeometry(0.007, 0.02, 6)), M.lead, 0.295],
    [nosePlusZ(new THREE.CylinderGeometry(0.023, 0.023, 0.05, 10)), M.eraser, -0.255],
  ]),
  dart: () => merge([
    [nosePlusZ(new THREE.CylinderGeometry(0.028, 0.028, 0.15, 10)), M.foam, 0],
    [nosePlusZ(new THREE.CylinderGeometry(0.03, 0.026, 0.035, 10)), M.tip, 0.09],
  ]),
  pebble: () => merge([[new THREE.IcosahedronGeometry(0.06, 1).scale(1, 0.8, 1.1), M.pebble]]),
  grenade: () => merge([[new THREE.IcosahedronGeometry(0.16, 1), M.grenade]]),
  smoke: () => merge([
    [new THREE.CylinderGeometry(0.09, 0.09, 0.26, 16), M.powder],
    [new THREE.CylinderGeometry(0.06, 0.08, 0.06, 16).translate(0, 0.16, 0), M.powderCap],
  ]),
  mine: () => merge([
    [new THREE.CylinderGeometry(0.26, 0.3, 0.09, 20).translate(0, 0.045, 0), M.mine],
    [new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14).translate(0, 0.11, 0), M.button],
  ]),
};
const SPIN = new Set(['cork', 'pebble', 'grenade', 'smoke']); // tumble instead of flying point-first
const marbleGeo = new THREE.SphereGeometry(0.75, 28, 20);
const marbleMats = [0x2c8fe0, 0xe0472c, 0x37b35a, 0xf0b429, 0x8e4fd8].map((c) => mat(c, { rough: 0.06, env: 2, emissive: c, glow: 0.12 }));

function add(p) {
  p.mesh.traverse((o) => (o.castShadow = true));
  p.mesh.position.copy(p.pos);
  p.start = p.pos.clone();
  p.g ??= GRAVITY;
  scene.add(p.mesh);
  list.push(p);
  return p;
}

/* ---------- thrown ---------- */
export function throwGrenade(f) {
  launchGrenade(f, eyePos(f), throwVel(f));
}
const throwVel = (f) => aimDir(f).multiplyScalar(19).add(new V3(f.vel.x * 0.5, 3.4, f.vel.z * 0.5));

export function launchGrenade(f, pos, vel) {
  emit('launch', { kind: 'grenade', owner: f, pos, vel });
  add({ owner: f, pos, vel, radius: 0.16, fuse: 2.1, bounce: 0.42, mesh: LOOKS.grenade(), look: 'grenade', weapon: 'Popper grenade', blast: [5.5, 150] });
  emit('throw', f);
}

export function throwSmoke(f) {
  launchSmoke(f, eyePos(f), throwVel(f));
}
export function launchSmoke(f, pos, vel) {
  emit('launch', { kind: 'smoke', owner: f, pos, vel });
  add({ owner: f, pos, vel, radius: 0.12, fuse: 1.5, bounce: 0.3, mesh: LOOKS.smoke(), look: 'smoke', cloud: true });
  emit('throw', f);
}

/* ---------- marble strike ---------- */
export function dropMarble(owner, target) {
  const pos = new V3(target.x + rand(-6, 6), 38 + rand(0, 4), target.z + rand(-6, 6));
  launchMarble(owner, pos, new V3(rand(-1, 1), -26, rand(-1, 1)), Math.floor(Math.random() * marbleMats.length));
}
export function launchMarble(owner, pos, vel, look) {
  emit('launch', { kind: 'marble', owner, pos, vel, look });
  const mesh = new THREE.Mesh(marbleGeo, marbleMats[look % marbleMats.length]);
  add({ owner, pos, vel, radius: 0.75, fuse: 6, impact: true, mesh, look: 'marble', weapon: 'Marble strike', blast: [4.6, 170] });
}

/* ---------- guns that shoot things ---------- */
export function fireProjectile(f, id, pos, dir) {
  const w = WEAPONS[id];
  launchShot(f, id, pos, dir.multiplyScalar(w.proj.speed));
}
export function launchShot(owner, id, pos, vel) {
  const w = WEAPONS[id];
  if (!w?.proj) return;
  emit('launch', { kind: 'shot', id, owner, pos, vel });
  const { look, drop, blast, stick } = w.proj;
  add({
    owner, pos, vel, id, look, mesh: LOOKS[look](), radius: look === 'cork' ? 0.09 : 0.04, g: GRAVITY * drop,
    fuse: 5, impact: true, direct: !blast, blast, stick, weapon: w.name, trail: look === 'rocket' ? 0 : null,
  });
}

/* ---------- snap mines ---------- */
const mines = [];
export function placeMine(f) {
  const at = f.pos.clone().add(new V3(-Math.sin(f.yaw) * 0.7, 0.3, -Math.cos(f.yaw) * 0.7));
  const floor = rayWorld(at, new V3(0, -1, 0), 3);
  at.y -= floor ? floor.t : 0.3;
  addMine(f, at);
}
export function addMine(owner, pos) {
  emit('launch', { kind: 'mine', owner, pos, vel: new V3() });
  for (const m of mines.filter((m) => m.owner === owner)) removeMine(m); // one each
  const mesh = LOOKS.mine();
  mesh.position.copy(pos);
  mesh.rotation.y = rand(0, 6);
  scene.add(mesh);
  mines.push({ owner, pos: pos.clone(), mesh, armAt: game.time + 1, until: game.time + 90 });
  emit('throw', owner);
}
function removeMine(m) {
  scene.remove(m.mesh);
  mines.splice(mines.indexOf(m), 1);
}
/** Online: the host says a mine went off. */
export function mineWentOff(owner) {
  const m = mines.find((m) => m.owner === owner);
  if (!m) return;
  removeMine(m);
  explode(m.pos, 3.8, 150, owner, 'Snap mine');
}
function stepMines() {
  for (const m of [...mines]) {
    if (game.time > m.until || !game.fighters.includes(m.owner)) { removeMine(m); continue; }
    if (game.net === 'client' || game.time < m.armAt) continue; // the host decides
    const near = game.fighters.find((t) => t.alive && isEnemy(m.owner, t) && Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < 2.1 && Math.abs(t.pos.y - m.pos.y) < 1.6);
    if (near) {
      emit('mineSnap', m.owner);
      removeMine(m);
      explode(m.pos, 3.8, 150, m.owner, 'Snap mine');
    }
  }
}

/* ---------- powder clouds ---------- */
const clouds = [];
function makeCloud(pos) {
  const c = { pos: pos.clone(), radius: 5.2, life: 11, span: 11 };
  c.pos.y += 1.2;
  clouds.push(c);
  emit('smoke', c);
}
const seg = new V3(), to = new V3();
/** Does a powder cloud block the line from a to b? (Bots can't see through them, and neither can you.) */
export function smokeBlocks(a, b) {
  for (const c of clouds) {
    if (c.life < 1) continue;
    const r = c.radius * Math.min(1, c.life / 2) * 0.82;
    seg.subVectors(b, a);
    const len = seg.length();
    seg.divideScalar(len || 1);
    to.subVectors(c.pos, a);
    const t = Math.max(0, Math.min(len, to.dot(seg)));
    if (to.addScaledVector(seg, -t).length() < r) return true;
  }
  return false;
}
export const cloudList = () => clouds;

/* ---------- stuck darts and bolts ---------- */
const stuck = [];
function stickAt(p, point, dir) {
  p.mesh.position.copy(point).addScaledVector(dir, p.look === 'bolt' ? -0.1 : -0.04);
  scene.add(p.mesh);
  stuck.push({ mesh: p.mesh, until: game.time + (p.look === 'bolt' ? 14 : 8) });
  while (stuck.length > 40) scene.remove(stuck.shift().mesh);
}

/* ---------- every step ---------- */
const dir = new V3(), Z = new V3(0, 0, 1);
export function updateProjectiles(dt) {
  stepMines();
  for (let i = clouds.length - 1; i >= 0; i--) if ((clouds[i].life -= dt) <= 0) clouds.splice(i, 1);
  for (let i = stuck.length - 1; i >= 0; i--) if (game.time > stuck[i].until) scene.remove(stuck.splice(i, 1)[0].mesh);

  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.fuse -= dt;
    p.vel.y -= p.g * dt;
    let left = dt,
      done = p.fuse <= 0,
      stuckAt = null;
    for (let n = 0; n < 3 && left > 1e-4 && !done; n++) {
      const speed = p.vel.length();
      if (speed < 0.05) break;
      dir.copy(p.vel).multiplyScalar(1 / speed);
      const step = speed * left + p.radius;
      const hit = rayWorld(p.pos, dir, step);
      let reach = hit ? hit.t : step;
      // soldiers in the way: guns that shoot things hit the first one
      if (p.id) {
        let who = null;
        for (const t of game.fighters) {
          if (!t.alive || t === p.owner || !isEnemy(p.owner, t)) continue;
          const h = rayFighter(p.pos, dir, t, reach);
          if (h && h.t < reach) { reach = h.t; who = { t, head: h.head }; }
        }
        if (who) {
          p.pos.addScaledVector(dir, reach);
          if (p.direct && !p.owner.remote) {
            const w = WEAPONS[p.id];
            const k = Math.min(1, Math.max(0, (p.start.distanceTo(p.pos) - w.range[0]) / (w.range[1] - w.range[0])));
            const dmg = (w.damage[0] + (w.damage[1] - w.damage[0]) * k) * (who.head ? w.head : 1);
            hurt(who.t, dmg, p.owner, { weapon: w.name, head: who.head, from: p.start.clone(), point: p.pos.clone() });
          }
          emit('projHit', { look: p.look, point: p.pos.clone(), fighter: who.t, dir: dir.clone() });
          done = true;
          break;
        }
      }
      if (!hit) {
        p.pos.addScaledVector(p.vel, left);
        break;
      }
      const travel = Math.max(0, hit.t - p.radius);
      p.pos.addScaledVector(dir, travel);
      left -= travel / speed;
      if (p.impact) {
        done = true;
        if (p.id) {
          emit('projHit', { look: p.look, point: p.pos.clone(), normal: hit.normal.clone(), dir: dir.clone() });
          if (p.stick) stuckAt = { point: p.pos.clone(), dir: dir.clone() };
        }
      } else {
        const into = p.vel.dot(hit.normal);
        if (into < -2) emit('bounce', p);
        p.vel.addScaledVector(hit.normal, -(1 + p.bounce) * into).multiplyScalar(0.82);
        p.pos.addScaledVector(hit.normal, 0.01);
      }
    }
    p.mesh.position.copy(p.pos);
    if (SPIN.has(p.look) || p.look === 'marble') {
      p.mesh.rotation.x += p.vel.z * dt * 2;
      p.mesh.rotation.z -= p.vel.x * dt * 2;
    } else if (p.vel.lengthSq() > 0.01) p.mesh.quaternion.setFromUnitVectors(Z, dir.copy(p.vel).normalize());
    if (p.trail !== null && p.trail !== undefined && (p.trail -= dt) <= 0) {
      p.trail = 0.016;
      emit('trail', { pos: p.pos.clone(), look: p.look });
    }
    if (done) {
      list.splice(i, 1);
      if (stuckAt) stickAt(p, stuckAt.point, stuckAt.dir);
      else scene.remove(p.mesh);
      if (p.blast) explode(p.pos, p.blast[0], p.blast[1], p.owner, p.weapon);
      if (p.cloud) makeCloud(p.pos);
    }
  }
}

export const grenadesNear = (pos, r) => list.find((p) => (p.look === 'grenade' || p.look === 'cork' || p.look === 'rocket') && p.pos.distanceTo(pos) < r);

export function clearProjectiles() {
  for (const p of list) scene.remove(p.mesh);
  for (const s of stuck) scene.remove(s.mesh);
  for (const m of [...mines]) removeMine(m);
  list.length = stuck.length = clouds.length = 0;
}
