/**
 * Army men. Each soldier is seven molded pieces (two thighs, two shins, body with arms, head, gun) that are
 * posed every frame and snap apart when they die.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V3, clamp, damp, lerp, on, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { plastic } from './materials.js';
import { scene } from './renderer.js';
import { gunGeometry, gunMaterial } from './guns.js';

/* ---------- molded parts ---------- */
const flat = (g) => (g.index ? g.toNonIndexed() : g);
const block = (w, h, d, x, y, z, r = 0.04, rx = 0) => flat(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1))).rotateX(rx).translate(x, y, z);
const ball = (r, x, y, z, sy = 1, sz = 1) => flat(new THREE.SphereGeometry(r, 18, 12)).scale(1, sy, sz).translate(x, y, z);

export function limb(a, b, r0, r1 = r0) {
  const from = new V3(...a),
    to = new V3(...b);
  const d = to.clone().sub(from);
  const g = flat(new THREE.CapsuleGeometry(1, 1, 4, 12));
  // squash a capsule into place: taper from r0 to r1
  const p = g.attributes.position;
  const len = d.length();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      cap = Math.sign(y) * 0.5,
      t = clamp(y + 0.5, 0, 1),
      r = lerp(r0, r1, t);
    p.setXYZ(i, p.getX(i) * r, (t - 0.5) * len + (Math.abs(y) > 0.5 ? (y - cap) * r : 0), p.getZ(i) * r);
  }
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()));
  return g.translate(...from.add(to).multiplyScalar(0.5).toArray());
}

const HIP = 0.9, LEG = 0.43;
const GEO = {
  thigh: mergeGeometries([limb([0, 0, 0], [0, -LEG, 0], 0.105, 0.08), block(0.09, 0.14, 0.1, 0.07, -0.16, 0)]),
  shin: mergeGeometries([limb([0, 0, 0], [0, -LEG + 0.08, 0], 0.08, 0.065), block(0.14, 0.12, 0.28, 0, -LEG + 0.03, -0.05, 0.05)]),
  body: mergeGeometries([
    block(0.42, 0.5, 0.25, 0, 0.33, 0, 0.1), block(0.36, 0.2, 0.24, 0, 0.04, 0, 0.08), block(0.4, 0.06, 0.28, 0, 0.11, 0, 0.02),
    block(0.09, 0.11, 0.07, -0.13, 0.1, -0.15, 0.02), block(0.09, 0.11, 0.07, 0.13, 0.1, -0.15, 0.02), // pouches
    block(0.32, 0.36, 0.16, 0, 0.36, 0.19, 0.05), limb([-0.15, 0.58, 0.2], [0.15, 0.58, 0.2], 0.055), // pack and bedroll
    block(0.045, 0.42, 0.27, -0.12, 0.36, -0.005, 0.015), block(0.045, 0.42, 0.27, 0.12, 0.36, -0.005, 0.015), // straps
    limb([0.23, 0.5, 0], [0.31, 0.25, -0.05], 0.08, 0.065), limb([0.31, 0.25, -0.05], [0.1, 0.34, -0.26], 0.065, 0.05), ball(0.062, 0.09, 0.35, -0.28),
    limb([-0.23, 0.5, 0], [-0.25, 0.27, -0.24], 0.08, 0.065), limb([-0.25, 0.27, -0.24], [0.02, 0.36, -0.55], 0.065, 0.05), ball(0.062, 0.04, 0.37, -0.57),
    limb([0, 0.55, 0], [0, 0.68, -0.01], 0.065),
  ]),
  head: mergeGeometries([
    ball(0.125, 0, 0.1, 0, 1.15), block(0.12, 0.07, 0.07, 0, 0.02, -0.08, 0.03), block(0.035, 0.045, 0.04, 0, 0.09, -0.135, 0.015),
    block(0.17, 0.02, 0.03, 0, 0.135, -0.11, 0.008), // brow
    ball(0.178, 0, 0.155, 0.01, 0.82, 1.12), flat(new THREE.CylinderGeometry(0.186, 0.2, 0.03, 24)).scale(1, 1, 1.14).translate(0, 0.14, 0.01),
    limb([0.13, 0.12, -0.02], [0, -0.02, -0.07], 0.012), limb([-0.13, 0.12, -0.02], [0, -0.02, -0.07], 0.012), // chin strap
  ]),
};

const skins = {};
export const soldierMaterial = (hex) => (skins[hex] ??= plastic(hex));

/* ---------- building and posing ---------- */
export function buildSoldier(color, gunId, gunColor) {
  const m = soldierMaterial(color);
  const root = new THREE.Group();
  const hips = new THREE.Group();
  root.add(hips);
  const part = (geo, parent, x, y, z, material = m) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const thighL = part(GEO.thigh, hips, -0.11, 0, 0),
    thighR = part(GEO.thigh, hips, 0.11, 0, 0);
  thighL.scale.x = -1;
  const shinL = part(GEO.shin, thighL, 0, -LEG, 0),
    shinR = part(GEO.shin, thighR, 0, -LEG, 0);
  const body = part(GEO.body, hips, 0, 0, 0);
  const head = part(GEO.head, body, 0, 0.64, 0);
  const gun = part(gunGeometry(gunId), body, 0.08, 0.37, -0.28, gunMaterial(gunColor, color));
  return { root, hips, thighL, thighR, shinL, shinR, body, head, gun, gunId, color, gunColor, stride: 0, lean: 0, hipY: HIP };
}

/** pose: { crouch, slide, speed, stride, side, pitch, air, melee } */
export function poseSoldier(s, pose, dt) {
  const k = damp(16, dt);
  const run = clamp(pose.speed / 5.5, 0, 1.25);
  const ph = pose.stride * 2.1;
  let tl = Math.sin(ph) * 0.75 * run - 0.16 * (1 - run),
    tr = -Math.sin(ph) * 0.75 * run + 0.2 * (1 - run);
  let sl = -Math.max(0, -Math.cos(ph)) * 1.2 * run - 0.12,
    sr = -Math.max(0, Math.cos(ph)) * 1.2 * run - 0.12;
  let hip = HIP - 0.03 + Math.abs(Math.cos(ph)) * 0.05 * run,
    lean = -0.16 * run;
  if (pose.slide) {
    [tl, tr, sl, sr, hip, lean] = [1.45, 1.0, -0.1, -1.5, 0.28, 0.45];
  } else if (pose.crouch) {
    tl = tl * 0.4 + 1.15;
    tr = tr * 0.4 + 0.1;
    sl -= 1.1;
    sr -= 1.35;
    hip = 0.5;
  } else if (pose.air) [tl, tr, sl, sr] = [0.7, 0.1, -1, -0.7];
  for (const [m, v] of [[s.thighL, tl], [s.thighR, tr], [s.shinL, sl], [s.shinR, sr]]) m.rotation.x = lerp(m.rotation.x, v, k);
  s.hipY = lerp(s.hipY, hip, k);
  s.hips.position.y = s.hipY;
  s.lean = lerp(s.lean, lean, k);
  s.body.rotation.x = s.lean + pose.pitch * 0.8;
  s.body.rotation.y = pose.melee ? Math.sin(pose.melee * 12) * 0.9 : 0;
  s.head.rotation.x = -s.lean * 0.8 + pose.pitch * 0.2;
}

/* ---------- soldiers in the match ---------- */
const visuals = new Map();

on('spawn', (f) => {
  remove(f);
  const s = buildSoldier(f.color, f.gun, f.gunColor);
  scene.add(s.root);
  visuals.set(f, s);
});
on('swap', (f) => {
  const s = visuals.get(f),
    id = f.weapons[f.slot].id;
  if (s) {
    s.gun.geometry = gunGeometry(id);
    s.gunId = id;
  }
});
on('kill', ({ target, from }) => {
  const s = visuals.get(target);
  if (!s) return;
  snapApart(s, target, from);
  remove(target);
});
on('clear', () => {
  for (const f of [...visuals.keys()]) remove(f);
  for (const d of debris) scene.remove(d.mesh);
  debris.length = 0;
});

function remove(f) {
  const s = visuals.get(f);
  if (s) scene.remove(s.root);
  visuals.delete(f);
}

/** hidden: the fighter whose eyes we're looking through. */
export function updateSoldiers(dt, hidden) {
  for (const [f, s] of visuals) {
    s.root.visible = f !== hidden;
    if (!s.root.visible) continue;
    s.root.position.set(f.pos.x, f.viewY, f.pos.z);
    s.root.rotation.y = f.yaw;
    poseSoldier(s, {
      crouch: f.crouched, slide: f.slide > 0, speed: Math.hypot(f.vel.x, f.vel.z), stride: f.stride,
      pitch: f.pitch, air: !f.grounded, melee: f.meleeing > 0 ? f.meleeing : 0,
    }, dt);
    s.gun.rotation.x = f.reloading > 0 ? -0.5 : 0;
  }
  updateDebris(dt);
}

/* ---------- snapping apart ---------- */
const debris = [];
const wq = new THREE.Quaternion(), wp = new V3(), ws = new V3();

function snapApart(s, f, from) {
  s.root.updateMatrixWorld(true);
  const away = from ? f.pos.clone().sub(from).setY(0).normalize() : new V3();
  for (const part of [s.thighL, s.thighR, s.shinL, s.shinR, s.body, s.head, s.gun]) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    part.matrixWorld.decompose(wp, wq, ws);
    mesh.position.copy(wp);
    mesh.quaternion.copy(wq);
    mesh.castShadow = true;
    scene.add(mesh);
    const top = part === s.head || part === s.body ? 1 : 0.5;
    debris.push({
      mesh, floor: f.pos.y, life: rand(3.5, 5), rest: false,
      vel: new V3(away.x * rand(1.5, 4) * top + rand(-1.5, 1.5), rand(2, 5.5) * top, away.z * rand(1.5, 4) * top + rand(-1.5, 1.5)),
      spin: new V3(rand(-8, 8), rand(-8, 8), rand(-8, 8)),
    });
  }
  while (debris.length > 70) scene.remove(debris.shift().mesh);
}

const turn = new THREE.Quaternion(), euler = new THREE.Euler();
function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    if (d.life < 0.5) d.mesh.scale.setScalar(Math.max(0.01, d.life * 2));
    if (d.life <= 0) {
      scene.remove(d.mesh);
      debris.splice(i, 1);
      continue;
    }
    if (d.rest) continue;
    d.vel.y -= 16 * dt;
    d.mesh.position.addScaledVector(d.vel, dt);
    d.mesh.quaternion.premultiply(turn.setFromEuler(euler.set(d.spin.x * dt, d.spin.y * dt, d.spin.z * dt)));
    if (d.mesh.position.y < d.floor + 0.1 && d.vel.y < 0) {
      d.mesh.position.y = d.floor + 0.1;
      d.rest = d.vel.y > -1.5;
      d.vel.y *= -0.4;
      d.vel.x *= 0.6;
      d.vel.z *= 0.6;
      d.spin.multiplyScalar(0.5);
    }
  }
}
