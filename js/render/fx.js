/**
 * Effects: tracers, plastic chips, muzzle flashes and puffy toy-box explosions. Everything is pooled.
 */
import * as THREE from 'three';
import { V3, on, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { WEAPONS } from '../game/weapons.js';
import { mat } from './materials.js';
import { camera, scene } from './renderer.js';

/* ---------- chips: little bits of plastic ---------- */
const CHIPS = 260;
const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { rough: 0.4 }), CHIPS);
chips.frustumCulled = false;
chips.castShadow = false;
scene.add(chips);
const chipData = Array.from({ length: CHIPS }, () => ({ life: 0, pos: new V3(), vel: new V3(), size: 0.05, spin: 0 }));
let nextChip = 0;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new V3(), e = new THREE.Euler(), col = new THREE.Color();
for (let i = 0; i < CHIPS; i++) chips.setColorAt(i, col.set(0xffffff));

export function burst(pos, color, n, speed = 3, size = 0.05, normal = null) {
  for (let i = 0; i < n; i++) {
    const c = chipData[nextChip];
    c.life = rand(0.35, 0.9);
    c.pos.copy(pos);
    c.vel.set(rand(-1, 1), rand(-0.2, 1.3), rand(-1, 1)).multiplyScalar(speed);
    if (normal) c.vel.addScaledVector(normal, speed * 0.9);
    c.size = size * rand(0.5, 1.4);
    c.spin = rand(-12, 12);
    chips.setColorAt(nextChip, col.set(color));
    nextChip = (nextChip + 1) % CHIPS;
  }
  chips.instanceColor.needsUpdate = true;
}

/* ---------- puffs: cotton-ball smoke and fire ---------- */
const puffTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.55, 'rgba(255,255,255,.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const puffs = Array.from({ length: 90 }, () => {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false }));
  sprite.visible = false;
  scene.add(sprite);
  return { sprite, life: 0, span: 1, vel: new V3(), size: 1, color: new THREE.Color() };
});
let nextPuff = 0;
function puff(pos, color, size, span, vel, bright = 1) {
  const p = puffs[nextPuff];
  nextPuff = (nextPuff + 1) % puffs.length;
  p.life = p.span = span;
  p.size = size;
  p.vel.copy(vel);
  p.sprite.position.copy(pos);
  p.sprite.material.color.set(color).multiplyScalar(bright);
  p.sprite.visible = true;
}

/* ---------- tracers ---------- */
const tracers = Array.from({ length: 48 }, () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe2a0).multiplyScalar(2), transparent: true, opacity: 0.8 }));
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, from: new V3(), dir: new V3(), len: 0, at: 0 };
});
let nextTracer = 0;

/* ---------- flash lights ---------- */
const lights = Array.from({ length: 3 }, () => {
  const l = new THREE.PointLight(0xffb060, 0, 14, 1.8);
  scene.add(l);
  return l;
});
let nextLight = 0;
function light(pos, power, range) {
  const l = lights[nextLight];
  nextLight = (nextLight + 1) % lights.length;
  l.position.copy(pos);
  l.intensity = power;
  l.distance = range;
}

export let shake = 0;
const muzzle = new V3(), zero = new V3();

on('shot', ({ f, ends }) => {
  const mine = f === game.me;
  if (mine) muzzle.set(0.07 * (1 - f.ads), -0.065 * (1 - f.ads) - 0.015, -0.4).applyMatrix4(camera.matrixWorld);
  else {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw), p = Math.cos(f.pitch);
    muzzle.set(f.pos.x - s * p + c * 0.1, f.pos.y + f.eye - 0.3 + Math.sin(f.pitch), f.pos.z - c * p - s * 0.1);
    puff(muzzle, 0xffc15a, 0.5, 0.06, zero, 2.5);
  }
  if (mine || f.pos.distanceTo(camera.position) < 30) light(muzzle, mine ? 5 : 9, 10);
  for (const end of ends) {
    const t = tracers[nextTracer];
    nextTracer = (nextTracer + 1) % tracers.length;
    t.from.copy(muzzle);
    t.dir.subVectors(end.point, muzzle);
    t.len = t.dir.length();
    t.dir.normalize();
    t.at = mine ? 1.5 : 0;
    t.mesh.visible = t.len > 2;
    t.mesh.quaternion.setFromUnitVectors(new V3(0, 0, 1), t.dir);
    if (end.fighter) burst(end.point, end.fighter.color, 5, 2.6, 0.05);
    else if (end.normal) {
      burst(end.point, 0xd8c6a8, 3, 1.8, 0.035, end.normal);
      puff(end.point, 0xd8ccb8, 0.35, 0.3, end.normal);
    }
  }
});
on('kill', ({ target }) => {
  const p = target.pos.clone();
  p.y += 1;
  burst(p, target.color, 22, 4.5, 0.08);
});
on('reload', (f) => {
  // the empty magazine hits the floor, where everyone can see it
  const time = f.spawns;
  setTimeout(() => {
    if (f.reloading <= 0 || f.spawns !== time || f.weapons[f.slot].id === 'shotgun') return;
    const at = new V3(f.pos.x - Math.sin(f.yaw) * 0.5, f.pos.y + f.eye - 0.5, f.pos.z - Math.cos(f.yaw) * 0.5);
    burst(at, 0x2a2c31, 1, 1.2, 0.16);
  }, WEAPONS[f.weapons[f.slot].id].reload * 250);
});
on('boom', ({ point, radius }) => {
  light(point, 320, radius * 4);
  const d = point.distanceTo(camera.position);
  shake = Math.max(shake, Math.min(1, (radius * 2.2) / (d + 2)));
  for (let i = 0; i < 9; i++) puff(point, i % 2 ? 0xffb52e : 0xff6a1f, radius * rand(0.35, 0.6), rand(0.2, 0.42), new V3(rand(-5, 5), rand(0, 6), rand(-5, 5)), 2.2);
  for (let i = 0; i < 9; i++) puff(point, 0xe8e0d4, radius * rand(0.3, 0.5), rand(0.5, 1), new V3(rand(-3.4, 3.4), rand(1, 4.5), rand(-3.4, 3.4)));
  burst(point, 0xffc23a, 16, 8, 0.11);
  burst(point, 0xe04a2a, 12, 7, 0.1);
});
on('blocked', ({ target, point }) => {
  const at = point ?? new V3(target.pos.x, target.pos.y + 1.2, target.pos.z);
  burst(at, 0xd1352b, 5, 2.4, 0.05);
  burst(at, 0xfff2b0, 3, 3, 0.03);
});
on('dodge', (f) => puff(f.pos, 0xd8ccb8, 1.1, 0.45, new V3(0, 1, 0)));
on('slide', (f) => puff(f.pos, 0xd8ccb8, 1, 0.5, new V3(0, 1, 0)));
on('clear', () => {
  for (const p of puffs) { p.life = 0; p.sprite.visible = false; }
  for (const c of chipData) c.life = 0;
});

export function updateFx(dt) {
  shake = Math.max(0, shake - dt * 2.2);
  for (const l of lights) l.intensity = l.intensity < 0.1 ? 0 : l.intensity * Math.exp(-dt * 22);

  for (let i = 0; i < CHIPS; i++) {
    const c = chipData[i];
    if (c.life > 0) {
      c.life -= dt;
      c.vel.y -= 14 * dt;
      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < 0.04) {
        c.pos.y = 0.04;
        c.vel.multiplyScalar(0.4).setY(Math.abs(c.vel.y) * 0.5);
      }
    }
    const k = c.life > 0 ? c.size * Math.min(1, c.life * 5) : 0;
    q.setFromEuler(e.set(c.spin * c.life, c.spin * c.life * 0.7, 0));
    chips.setMatrixAt(i, m4.compose(c.pos, q, s3.set(k, k * 0.5, k)));
  }
  chips.instanceMatrix.needsUpdate = true;

  for (const p of puffs) {
    if (p.life <= 0) continue;
    p.life -= dt;
    const t = 1 - p.life / p.span;
    p.sprite.visible = p.life > 0;
    p.sprite.position.addScaledVector(p.vel, dt);
    p.vel.multiplyScalar(Math.exp(-dt * 2.5));
    p.sprite.scale.setScalar(p.size * (0.5 + Math.sqrt(t) * 0.9));
    p.sprite.material.opacity = (1 - t) * 0.85;
  }
  for (const t of tracers) {
    if (!t.mesh.visible) continue;
    t.at += dt * 190;
    const tail = 3.2;
    if (t.at > t.len) { t.mesh.visible = false; continue; }
    const len = Math.min(tail, t.len - t.at);
    t.mesh.scale.set(0.022, 0.022, len);
    t.mesh.position.copy(t.from).addScaledVector(t.dir, t.at + len / 2);
  }
}
