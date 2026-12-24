/**
 * Army men. Each soldier is seven molded pieces (two thighs, two shins, body with arms, head, gun) that are
 * posed every frame and snap apart when they die.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { V3, clamp, damp, lerp, on, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { WEAPONS } from '../game/weapons.js';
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

/* More shapes for the sculpted figure */
/** A ring lying flat (around y): belts, cuffs, the band on a helmet. */
const ring = (r, tube, x, y, z, sz = 1, seg = 28) => flat(new THREE.TorusGeometry(r, tube, 8, seg)).rotateX(Math.PI / 2).scale(1, 1, sz).translate(x, y, z);
/** Turned around y from a profile of [radius, height] points. */
const lathe = (pts, seg = 28) => flat(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
/** A cylinder lying along x. */
const rod = (r, len, x, y, z, seg = 16) => flat(new THREE.CylinderGeometry(r, r, len, seg)).rotateZ(Math.PI / 2).translate(x, y, z);
/** A hand: palm, fingers curled round a grip, a thumb. */
const hand = (x, y, z, side = 1) => [
  block(0.07, 0.075, 0.085, x, y, z, 0.03),
  block(0.075, 0.05, 0.06, x, y - 0.035, z - 0.02, 0.022),
  limb([x - side * 0.035, y + 0.01, z + 0.01], [x - side * 0.045, y - 0.005, z - 0.045], 0.016, 0.014),
];
/** An arm from shoulder to wrist through the elbow, with the sleeve rolled up above the elbow. */
function arm(sh, el, wr, side) {
  const cuff = new V3(...sh).lerp(new V3(...el), 0.78).toArray();
  return [
    limb(sh, el, 0.078, 0.066),
    limb(el, wr, 0.062, 0.046),
    ring(0.071, 0.02, 0, 0, 0, 1, 20).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3(...el).sub(new V3(...sh)).normalize())).translate(...cuff), // rolled sleeve
    ...hand(...wr, side),
  ];
}

const torso = lathe([[0.0, 0.0], [0.165, 0.0], [0.172, 0.07], [0.178, 0.15], [0.196, 0.28], [0.212, 0.4], [0.205, 0.48], [0.17, 0.54], [0.11, 0.58], [0.06, 0.6], [0.0, 0.6]], 32).scale(1, 1, 0.7);
const GEO = {
  // trouser leg: a cargo pocket on the outside, a crease at the knee
  thigh: mergeGeometries([
    limb([0, 0, 0], [0, -LEG, 0], 0.106, 0.082),
    block(0.05, 0.12, 0.11, 0.088, -0.19, 0.0, 0.02), block(0.058, 0.03, 0.118, 0.092, -0.125, 0.0, 0.012), // pocket and flap
    ring(0.083, 0.01, 0, -LEG + 0.04, 0, 1, 20),
  ]),
  // lower leg tucked into a lace-up boot
  shin: mergeGeometries([
    limb([0, 0, 0], [0, -LEG + 0.12, 0], 0.082, 0.07),
    ring(0.074, 0.022, 0, -0.27, 0, 1, 20), // trousers bloused over the boot top
    flat(new THREE.CylinderGeometry(0.068, 0.072, 0.13, 20)).translate(0, -0.33, 0),
    block(0.125, 0.09, 0.2, 0, -LEG + 0.045, -0.055, 0.04), // foot
    ball(0.062, 0, -LEG + 0.04, -0.15, 0.7, 1.1), // toe cap
    block(0.135, 0.028, 0.27, 0, -LEG + 0.0, -0.06, 0.01), // sole
    block(0.12, 0.04, 0.07, 0, -LEG + 0.02, 0.035, 0.012), // heel
    ...[0, 1, 2].map((i) => block(0.07, 0.012, 0.016, 0, -0.3 - i * 0.035, -0.066, 0.005)), // laces
  ]),
  body: mergeGeometries([
    torso,
    ball(0.088, 0.2, 0.48, 0, 1, 0.9), ball(0.088, -0.2, 0.48, 0, 1, 0.9), // shoulders
    ring(0.07, 0.024, 0, 0.575, -0.01, 0.85), // collar
    // chest pockets with button flaps
    block(0.1, 0.09, 0.03, 0.085, 0.37, -0.138, 0.015), block(0.1, 0.09, 0.03, -0.085, 0.37, -0.138, 0.015),
    block(0.108, 0.03, 0.035, 0.085, 0.41, -0.14, 0.01), block(0.108, 0.03, 0.035, -0.085, 0.41, -0.14, 0.01),
    ball(0.011, 0.085, 0.4, -0.158), ball(0.011, -0.085, 0.4, -0.158),
    // web belt, buckle, ammo pouches, canteen
    ring(0.178, 0.028, 0, 0.12, 0, 0.72, 32), block(0.065, 0.055, 0.02, 0, 0.12, -0.133, 0.008),
    ...[-0.13, -0.065, 0.065, 0.13].map((x) => block(0.058, 0.085, 0.05, x, 0.085, -0.13, 0.018)),
    ...[-0.13, -0.065, 0.065, 0.13].map((x) => block(0.062, 0.022, 0.055, x, 0.13, -0.132, 0.008)),
    flat(new THREE.CylinderGeometry(0.058, 0.058, 0.13, 20)).scale(1, 1, 0.6).translate(0.165, 0.05, 0.075),
    flat(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12)).translate(0.165, 0.13, 0.075),
    // suspender straps over the shoulders
    limb([0.1, 0.14, -0.13], [0.11, 0.5, -0.115], 0.016), limb([0.11, 0.5, -0.115], [0.11, 0.56, 0.0], 0.016), limb([0.11, 0.56, 0.0], [0.1, 0.3, 0.14], 0.016),
    limb([-0.1, 0.14, -0.13], [-0.11, 0.5, -0.115], 0.016), limb([-0.11, 0.5, -0.115], [-0.11, 0.56, 0.0], 0.016), limb([-0.11, 0.56, 0.0], [-0.1, 0.3, 0.14], 0.016),
    ball(0.032, 0.11, 0.45, -0.145, 1.15), flat(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8)).translate(0.11, 0.49, -0.145), // grenade on the strap
    // backpack, its flap, and the bedroll on top
    block(0.3, 0.3, 0.12, 0, 0.35, 0.19, 0.05), block(0.31, 0.11, 0.135, 0, 0.45, 0.19, 0.04),
    block(0.04, 0.2, 0.01, 0.08, 0.3, 0.255, 0.005), block(0.04, 0.2, 0.01, -0.08, 0.3, 0.255, 0.005),
    rod(0.058, 0.38, 0, 0.555, 0.2, 18), ring(0.059, 0.008, 0, 0, 0, 1, 16).rotateZ(Math.PI / 2).translate(0.12, 0.555, 0.2), ring(0.059, 0.008, 0, 0, 0, 1, 16).rotateZ(Math.PI / 2).translate(-0.12, 0.555, 0.2),
    // right arm, holding the gun
    ...arm([0.23, 0.48, 0], [0.31, 0.25, -0.06], [0.1, 0.34, -0.27], 1),
    limb([0, 0.55, 0], [0, 0.68, -0.01], 0.062), // neck
  ]),
  // the left arm is its own piece, so it can reach for a new magazine. It hinges at the shoulder
  armL: mergeGeometries(arm([0, 0, 0], [-0.02, -0.23, -0.24], [0.25, -0.14, -0.55], -1)),
  mag: block(0.05, 0.17, 0.08, 0.27, -0.2, -0.57, 0.015),
  // the lunchbox lid: red frame, a scratched clear window, and a strap
  lid: mergeGeometries([block(0.74, 0.12, 0.05, 0, 0.42, 0, 0.02), block(0.74, 0.12, 0.05, 0, -0.42, 0, 0.02), block(0.12, 0.96, 0.05, 0.31, 0, 0, 0.02), block(0.12, 0.96, 0.05, -0.31, 0, 0, 0.02)]),
  pane: block(0.52, 0.74, 0.02, 0, 0, 0, 0.005),
  eyes: mergeGeometries([ball(0.026, 0.05, 0.1, -0.115), ball(0.026, -0.05, 0.1, -0.115)]),
  head: mergeGeometries([
    // the face: skull, jaw and chin, a nose, a brow that means business, ears
    ball(0.112, 0, 0.1, 0, 1.12, 1.02),
    block(0.15, 0.08, 0.12, 0, 0.025, -0.035, 0.04),
    ball(0.04, 0, 0.0, -0.09, 0.9, 0.9),
    limb([0, 0.125, -0.108], [0, 0.075, -0.138], 0.016, 0.026),
    limb([-0.062, 0.14, -0.1], [0.062, 0.14, -0.1], 0.019),
    ball(0.032, 0.112, 0.095, 0.005, 1.1, 0.55), ball(0.032, -0.112, 0.095, 0.005, 1.1, 0.55),
    block(0.06, 0.008, 0.02, 0, 0.045, -0.115, 0.004), // a thin, determined mouth
    // the helmet: a dome, a flared brim, a band round it, and the chin strap
    flat(new THREE.SphereGeometry(0.168, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2)).scale(1, 0.86, 1.12).translate(0, 0.135, 0.01),
    lathe([[0.163, 0.0], [0.192, -0.022], [0.198, -0.034], [0.19, -0.038], [0.16, -0.012]], 36).scale(1, 1, 1.12).translate(0, 0.14, 0.01),
    ring(0.164, 0.009, 0, 0.17, 0.01, 1.12, 36),
    limb([0.128, 0.12, -0.005], [0.07, 0.0, -0.045], 0.006), limb([-0.128, 0.12, -0.005], [-0.07, 0.0, -0.045], 0.006),
    limb([0.07, 0.0, -0.045], [-0.07, 0.0, -0.045], 0.006),
  ]),
};

const skins = {};
export const soldierMaterial = (hex) => (skins[hex] ??= plastic(hex));

/* ---------- building and posing ---------- */
export const lidMat = plastic(0xd1352b);
export const paneMat = new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.32, roughness: 0.15, depthWrite: false });
const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4a1c).multiplyScalar(2.5) });

export function buildSoldier(color, gunId, gunColor, broken = false) {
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
  const armL = part(GEO.armL, body, -0.23, 0.5, 0);
  const mag = part(GEO.mag, armL, 0, 0, 0, gunMaterial('charcoal', color));
  mag.visible = false;
  const gun = part(gunGeometry(gunId), body, 0.08, 0.37, -0.28, gunMaterial(gunColor, color));
  const lid = part(GEO.lid, body, -0.05, 0.36, -0.46, lidMat);
  lid.add(new THREE.Mesh(GEO.pane, paneMat));
  lid.visible = false;
  if (broken) {
    // chewed, half melted, and not happy about it
    gun.visible = false;
    part(GEO.eyes, head, 0, 0, 0, eyeMat);
    head.rotation.z = rand(-0.5, 0.5);
    body.rotation.z = rand(-0.18, 0.18);
    if (Math.random() < 0.35) armL.visible = false;
    root.scale.setScalar(rand(0.92, 1.08));
  }
  const tilt = body.rotation.z;
  return { root, hips, thighL, thighR, shinL, shinR, body, armL, mag, head, gun, lid, tilt, roll: 0, broken, gunId, color, gunColor, stride: 0, lean: 0, hipY: HIP };
}

/** pose: { crouch, slide, speed, stride, pitch, air, melee, reload } where reload runs from 0 to 1, or is null */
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

  // reloading: tip the gun up, reach down to the belt, come back with a magazine and smack it in
  const t = pose.reload ?? 0,
    on = pose.reload == null ? 0 : Math.min(1, t * 8, (1 - t) * 8);
  const reach = t < 0.2 ? t / 0.2 : t < 0.38 ? 1 : Math.max(0, 1 - (t - 0.38) / 0.17);
  const smack = Math.max(0, 1 - Math.abs(t - 0.56) / 0.06) + Math.max(0, 1 - Math.abs(t - 0.84) / 0.06) * 0.6;
  s.armL.rotation.x = -1.15 * reach * on + smack * 0.25 * on;
  s.mag.visible = on > 0 && t > 0.3 && t < 0.56;
  s.gun.rotation.x = (0.55 + smack * 0.2) * on;
  s.gun.rotation.z = -0.7 * on;
  s.gun.position.y = 0.37 + (0.08 + smack * 0.05) * on;
  s.head.rotation.x -= 0.45 * on;

  // lid up: arm out in front, gun tucked down
  s.lid.visible = !!pose.shield;
  if (pose.shield) {
    s.armL.rotation.x = -1.35;
    s.gun.rotation.x = 0.7;
    s.gun.position.y = 0.28;
  }
  // dodge roll: tuck low and lean into it
  s.roll = lerp(s.roll, (pose.dodgeSide || 0) * 0.7, k);
  s.body.rotation.z = s.tilt + s.roll - (pose.lean || 0) * 0.42; // leaning out of cover
  s.body.position.x = (pose.lean || 0) * 0.28;
  s.root.position.y += Math.max(0, pose.rise || 0) * 0.6;
  if (pose.dodgeSide !== undefined) s.hips.position.y = s.hipY = lerp(s.hipY, 0.5, k);
  s.body.rotation.y += 0.28 * on;
}

/* ---------- soldiers in the match ---------- */
const visuals = new Map();

on('spawn', (f) => {
  remove(f);
  const s = buildSoldier(f.color, f.gun, f.gunColor, f.broken);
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
on('gone', remove);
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
      reload: f.reloading > 0 ? 1 - f.reloading / WEAPONS[f.weapons[f.slot].id].reload : null,
      shield: f.shieldUp,
      lean: f.lean || 0,
      rise: f.rise || 0,
      dodgeSide: f.dodge > 0 ? -(f.dodgeDir.x * Math.cos(f.yaw) - f.dodgeDir.z * Math.sin(f.yaw)) || 0.001 : undefined,
    }, dt);
  }
  updateDebris(dt);
}

/* ---------- snapping apart ---------- */
const debris = [];
const wq = new THREE.Quaternion(), wp = new V3(), ws = new V3();

function snapApart(s, f, from) {
  s.root.updateMatrixWorld(true);
  const away = from ? f.pos.clone().sub(from).setY(0).normalize() : new V3();
  for (const part of [s.thighL, s.thighR, s.shinL, s.shinR, s.body, s.armL, s.head, s.gun, s.lid]) {
    if (!part.visible) continue;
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
  while (debris.length > 90) scene.remove(debris.shift().mesh);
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
