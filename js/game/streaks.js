/**
 * Scorestreaks: RC Car Bomb, Paper Plane UAV and Marble Strike.
 */
import * as THREE from 'three';
import { V3, angleDiff, clamp, damp, emit, lerp } from '../core/util.js';
import { game } from '../core/state.js';
import { plastic, mat } from '../render/materials.js';
import { scene } from '../render/renderer.js';
import { isClear, moveBody, rayWorld } from '../world/collision.js';
import { explode } from './combat.js';
import { aimDir, eyePos } from './fighter.js';
import { dropMarble } from './projectiles.js';

export const uav = new Map(); // team -> time it runs out
const planes = [];
let strikes = [];
export let rc = null; // the car you're driving

export const uavActive = (team) => (uav.get(team) || 0) > game.time;

/** Try to use a streak. Returns true if it went off. */
export function useStreak(f, id, target) {
  if (!f.alive || !f.streaks[id] || game.match.over) return false;
  if (id === 'rc' && (rc || !f.grounded)) return false;
  if (id === 'marbles') {
    if (!target) {
      const from = eyePos(f),
        dir = aimDir(f);
      const hit = rayWorld(from, dir, 150);
      target = from.addScaledVector(dir, hit ? hit.t : 30);
    }
  }
  f.streaks[id]--;
  if (id === 'rc') startCar(f);
  if (game.net === 'client') {
    emit('askStreak', { id, target }); // the host calls it in
    if (id === 'rc') emit('streakUsed', { f, id });
    return true;
  }
  if (id === 'marbles') strikes.push({ owner: f, target: target.clone(), left: 14, wait: 1.1 });
  applyStreak(f, id);
  emit('streakUsed', { f, id });
  return true;
}

/** The part of a streak that every player's game shows. */
export function applyStreak(f, id) {
  if (id !== 'uav') return;
  uav.set(f.team, game.time + 25);
  planes.push({ mesh: paperPlane(), until: game.time + 25, spin: Math.random() * 6 });
}

/* ---------- paper plane ---------- */
function paperPlane() {
  const g = new THREE.BufferGeometry();
  const nose = [0, 0, -2.6];
  const v = [
    nose, [-2, 0.5, 1.8], [-0.25, 0.4, 1.8], nose, [-0.25, 0.4, 1.8], [0, -0.7, 1.8],
    nose, [0.25, 0.4, 1.8], [2, 0.5, 1.8], nose, [0, -0.7, 1.8], [0.25, 0.4, 1.8],
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
  g.computeVertexNormals();
  const m = mat(0xfaf8f0, { rough: 0.9 });
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

/* ---------- RC car ---------- */
const CAR = { red: plastic(0xd1261c), dark: plastic(0x1b1c1f, { rough: 0.7 }), light: mat(0xffe9a0, { emissive: 0xffd45a, glow: 3 }) };

function buildCar() {
  const mesh = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, rz = 0) => {
    const part = new THREE.Mesh(geo, m);
    part.position.set(x, y, z);
    part.rotation.set(rx, 0, rz);
    part.castShadow = true;
    mesh.add(part);
    return part;
  };
  add(new THREE.BoxGeometry(0.66, 0.24, 1.2), CAR.red, 0, 0.32, 0);
  add(new THREE.BoxGeometry(0.52, 0.2, 0.5), CAR.dark, 0, 0.52, 0.08);
  add(new THREE.BoxGeometry(0.74, 0.06, 0.24), CAR.red, 0, 0.66, 0.56);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.07, 8, 6), CAR.light, s * 0.2, 0.34, -0.6);
    for (const z of [-0.4, 0.4]) add(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 14), CAR.dark, s * 0.4, 0.2, z, 0, Math.PI / 2);
  }
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.9), CAR.dark, -0.22, 0.8, 0.5);
  scene.add(mesh);
  return mesh;
}

function startCar(f) {
  const mesh = buildCar();
  const d = aimDir(f);
  // start in front of the soldier when there's room
  const ahead = new V3(f.pos.x - Math.sin(f.yaw) * 1.4, f.pos.y, f.pos.z - Math.cos(f.yaw) * 1.4);
  const pos = isClear(ahead.x, ahead.y + 0.1, ahead.z, 0.45, 0.6) ? ahead : f.pos.clone();
  rc = {
    owner: f, mesh, pos, vel: new V3(d.x * 4, 0, d.z * 4), yaw: f.yaw, speed: 4, until: game.time + 14,
    radius: 0.42, height: 0.7, grounded: true,
    input: { gas: 0, steer: 0, jump: false, boom: false },
  };
}

function updateCar(dt) {
  const { input, owner } = rc;
  rc.speed = lerp(rc.speed, input.gas * (input.gas > 0 ? 14 : 6), damp(3, dt));
  rc.yaw -= input.steer * dt * 2.9 * clamp(rc.speed / 5, -1, 1);
  const fx = -Math.sin(rc.yaw),
    fz = -Math.cos(rc.yaw);
  rc.vel.x = fx * rc.speed;
  rc.vel.z = fz * rc.speed;
  if (input.jump && rc.grounded) {
    rc.vel.y = 8;
    rc.grounded = false;
  }
  const before = rc.pos.clone();
  moveBody(rc, dt);
  const went = Math.hypot(rc.pos.x - before.x, rc.pos.z - before.z) / Math.max(dt, 1e-4);
  if (went < Math.abs(rc.speed) * 0.4) rc.speed *= 1 - damp(10, dt);
  rc.mesh.position.copy(rc.pos);
  rc.mesh.rotation.y = rc.yaw;

  if (input.boom || game.time > rc.until || !owner.alive || game.match.over) {
    const at = rc.pos.clone();
    at.y += 0.3;
    endCar();
    emit('carBoom', { owner, point: at });
    explode(at, 6.5, 210, owner, 'RC car bomb');
  }
}

/* other players' cars, when online */
const others = new Map(); // soldier id -> { mesh, to: [x, y, z, yaw] }
export const carPose = () => rc && [rc.pos.x, rc.pos.y, rc.pos.z, rc.yaw].map((v) => Math.round(v * 100) / 100);
export function setCars(list) {
  const ids = new Set();
  for (const [id, ...to] of list) {
    if (id === game.me?.id) continue;
    ids.add(id);
    if (!others.has(id)) {
      const mesh = buildCar();
      mesh.position.set(to[0], to[1], to[2]);
      others.set(id, { mesh });
    }
    others.get(id).to = to;
  }
  for (const [id, car] of others)
    if (!ids.has(id)) {
      scene.remove(car.mesh);
      others.delete(id);
    }
}

function endCar() {
  scene.remove(rc.mesh);
  rc = null;
}

/* ---------- every step ---------- */
export function updateStreaks(dt) {
  if (rc) updateCar(dt);
  for (const { mesh, to } of others.values()) {
    const k = damp(14, dt);
    mesh.position.lerp(new V3(to[0], to[1], to[2]), k);
    mesh.rotation.y += angleDiff(to[3], mesh.rotation.y) * k;
  }
  strikes = strikes.filter((s) => {
    s.wait -= dt;
    while (s.wait <= 0 && s.left > 0) {
      dropMarble(s.owner, s.target);
      s.left--;
      s.wait += 0.16;
    }
    return s.left > 0;
  });
  for (let i = planes.length - 1; i >= 0; i--) {
    const p = planes[i];
    p.spin += dt * 0.5;
    p.mesh.position.set(Math.cos(p.spin) * 22, 27 + Math.sin(p.spin * 2) * 1.5, Math.sin(p.spin) * 16);
    p.mesh.rotation.set(0, -p.spin + Math.PI, 0.35, 'YXZ');
    if (game.time > p.until) {
      scene.remove(p.mesh);
      planes.splice(i, 1);
    }
  }
}

export function clearStreaks() {
  if (rc) endCar();
  setCars([]);
  strikes = [];
  uav.clear();
  for (const p of planes) scene.remove(p.mesh);
  planes.length = 0;
}
