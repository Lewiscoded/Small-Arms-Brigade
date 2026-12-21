/**
 * Effects: muzzle flashes, tracers, sparks, plastic chips, scuffs left on surfaces, toy-box explosions,
 * rocket trails, water spray and powder clouds. Everything is pooled, and everything see-through sits on
 * FX_LAYER so ambient occlusion leaves it alone.
 */
import * as THREE from 'three';
import { V3, on, rand } from '../core/util.js';
import { game } from '../core/state.js';
import { WEAPONS } from '../game/weapons.js';
import { cloudList } from '../game/projectiles.js';
import { mat } from './materials.js';
import { FX_LAYER, camera, scene } from './renderer.js';

const fxLayer = (o) => (o.layers.set(FX_LAYER), o);
const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

/* ---------- painted sprites ---------- */
function paint(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Soft cotton-ball smoke, lumpy rather than a perfect circle. */
const smokeTex = paint(128, (x, n) => {
  for (let i = 0; i < 26; i++) {
    const a = rand(0, 6.28), r = rand(0, n * 0.22), px = n / 2 + Math.cos(a) * r, py = n / 2 + Math.sin(a) * r, s = rand(n * 0.14, n * 0.3);
    const g = x.createRadialGradient(px, py, 0, px, py, s);
    g.addColorStop(0, 'rgba(255,255,255,.34)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, n, n);
  }
});
/** A four-point muzzle star. */
export const flashTex = paint(128, (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,230,160,.9)');
  g.addColorStop(1, 'rgba(255,140,40,0)');
  x.fillStyle = g;
  x.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, r = i % 2 ? n * 0.13 : n * 0.5;
    x.lineTo(n / 2 + Math.cos(a) * r, n / 2 + Math.sin(a) * r);
  }
  x.fill();
});
/** A dented scuff: dark middle, pale rim of stressed plastic. */
const scuffTex = paint(64, (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, 'rgba(20,16,12,.85)');
  g.addColorStop(0.35, 'rgba(40,32,24,.6)');
  g.addColorStop(0.55, 'rgba(255,250,240,.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, n, n);
});
const scorchTex = paint(128, (x, n) => {
  for (let i = 0; i < 18; i++) {
    const px = n / 2 + rand(-n * 0.15, n * 0.15), py = n / 2 + rand(-n * 0.15, n * 0.15), s = rand(n * 0.2, n * 0.45);
    const g = x.createRadialGradient(px, py, 0, px, py, s);
    g.addColorStop(0, 'rgba(10,8,6,.35)');
    g.addColorStop(1, 'rgba(10,8,6,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, n, n);
  }
});

/* ---------- chips: little bits of plastic ---------- */
const CHIPS = 300;
const chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff, { rough: 0.45 }), CHIPS);
chips.frustumCulled = false;
chips.castShadow = true;
scene.add(chips);
const chipData = Array.from({ length: CHIPS }, () => ({ life: 0, pos: new V3(), vel: new V3(), size: 0.05, spin: 0 }));
let nextChip = 0;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s3 = new V3(), e = new THREE.Euler(), col = new THREE.Color(), Z = new V3(0, 0, 1);
for (let i = 0; i < CHIPS; i++) chips.setColorAt(i, col.set(0xffffff));

export function burst(pos, color, n, speed = 3, size = 0.05, normal = null) {
  for (let i = 0; i < n; i++) {
    const c = chipData[nextChip];
    c.life = rand(0.5, 1.4);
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

/* ---------- sparks: bright streaks that fly and fall ---------- */
const SPARKS = 160;
const sparks = fxLayer(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), SPARKS));
sparks.frustumCulled = false;
scene.add(sparks);
const sparkData = Array.from({ length: SPARKS }, () => ({ life: 0, span: 1, pos: new V3(), vel: new V3(), drag: 1 }));
let nextSpark = 0;
for (let i = 0; i < SPARKS; i++) sparks.setColorAt(i, col.set(0));
function spark(pos, n, speed, color = 0xffb347, span = 0.35, normal = null, up = 0.5) {
  for (let i = 0; i < n; i++) {
    const s = sparkData[nextSpark];
    s.life = s.span = span * rand(0.5, 1.2);
    s.pos.copy(pos);
    s.vel.set(rand(-1, 1), rand(-0.3, 1) + up, rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
    if (normal) s.vel.addScaledVector(normal, speed * 0.7);
    sparks.setColorAt(nextSpark, hdr(color, 3));
    nextSpark = (nextSpark + 1) % SPARKS;
  }
  sparks.instanceColor.needsUpdate = true;
}

/* ---------- water drops ---------- */
const DROPS = 260;
const drops = fxLayer(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, transparent: true, opacity: 0.55, envMapIntensity: 2.2 }), DROPS));
drops.frustumCulled = false;
scene.add(drops);
const dropData = Array.from({ length: DROPS }, () => ({ life: 0, pos: new V3(), vel: new V3(), size: 0.03 }));
let nextDrop = 0;
function drop(pos, vel, size = 0.03, life = 0.6) {
  const d = dropData[nextDrop];
  nextDrop = (nextDrop + 1) % DROPS;
  d.life = life;
  d.pos.copy(pos);
  d.vel.copy(vel);
  d.size = size * rand(0.6, 1.3);
}

/* ---------- puffs: smoke, fire, dust, powder ---------- */
const PUFFS = 180;
const puffs = Array.from({ length: PUFFS }, () => {
  const sprite = fxLayer(new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false })));
  sprite.visible = false;
  scene.add(sprite);
  return { sprite, life: 0, span: 1, vel: new V3(), size: 1, grow: 0.9, fade: 0.85, rise: 0 };
});
let nextPuff = 0;
function puff(pos, color, size, span, vel, bright = 1, o = {}) {
  const p = puffs[nextPuff];
  nextPuff = (nextPuff + 1) % puffs.length;
  p.life = p.span = span;
  p.size = size;
  p.vel.copy(vel);
  p.grow = o.grow ?? 0.9;
  p.fade = o.fade ?? 0.85;
  p.rise = o.rise ?? 0;
  p.sprite.position.copy(pos);
  p.sprite.material.color.set(color).multiplyScalar(bright);
  p.sprite.material.blending = o.add ? THREE.AdditiveBlending : THREE.NormalBlending;
  p.sprite.material.rotation = rand(0, 6.28);
  p.sprite.visible = true;
}

/* ---------- flashes ---------- */
const flashes = Array.from({ length: 10 }, () => {
  const s = fxLayer(new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: hdr(0xffd8a0, 2.5) })));
  s.visible = false;
  scene.add(s);
  return { s, life: 0, span: 0.05, size: 0.5 };
});
let nextFlash = 0;
function flash(pos, size, span = 0.05) {
  const f = flashes[nextFlash];
  nextFlash = (nextFlash + 1) % flashes.length;
  f.life = f.span = span;
  f.size = size;
  f.s.position.copy(pos);
  f.s.material.rotation = rand(0, 6.28);
  f.s.visible = true;
}

/* ---------- shockwave rings ---------- */
const rings = Array.from({ length: 4 }, () => {
  const m = fxLayer(new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: hdr(0xffe2b0, 1.6), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  return { m, life: 0, r: 1 };
});
let nextRing = 0;

/* ---------- marks left behind ---------- */
const MARKS = 90;
const markGeo = new THREE.PlaneGeometry(1, 1);
const marks = Array.from({ length: MARKS }, () => {
  const m = fxLayer(new THREE.Mesh(markGeo, new THREE.MeshStandardMaterial({ map: scuffTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 })));
  m.visible = false;
  m.receiveShadow = true;
  scene.add(m);
  return { m, until: 0 };
});
let nextMark = 0;
function mark(point, normal, size, tex = scuffTex, life = 25) {
  const k = marks[nextMark];
  nextMark = (nextMark + 1) % MARKS;
  k.m.material.map = tex;
  k.m.position.copy(point).addScaledVector(normal, 0.012);
  k.m.quaternion.setFromUnitVectors(Z, normal);
  k.m.rotateZ(rand(0, 6.28));
  k.m.scale.setScalar(size);
  k.m.material.opacity = 1;
  k.m.visible = true;
  k.until = game.time + life;
}

/* ---------- tracers ---------- */
const tracers = Array.from({ length: 48 }, () => {
  const mesh = fxLayer(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: hdr(0xffe2a0, 3), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })));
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
function light(pos, power, range, color = 0xffb060) {
  const l = lights[nextLight];
  nextLight = (nextLight + 1) % lights.length;
  l.position.copy(pos);
  l.intensity = power;
  l.distance = range;
  l.color.set(color);
}

export let shake = 0;
const muzzle = new V3(), zero = new V3(), up = new V3(0, 1, 0);

/** Where a gun's barrel ends, roughly, for anyone but you (your own comes from the camera). */
function muzzleOf(f, out) {
  if (f === game.me) return out.set(0.07 * (1 - f.ads), -0.065 * (1 - f.ads) - 0.015, -0.45).applyMatrix4(camera.matrixWorld);
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), p = Math.cos(f.pitch);
  return out.set(f.pos.x - s * p * 0.8 + c * 0.1, f.pos.y + f.eye - 0.3 + Math.sin(f.pitch) * 0.8, f.pos.z - c * p * 0.8 - s * 0.1);
}

on('shot', ({ f, id, ends }) => {
  const mine = f === game.me;
  const w = WEAPONS[id];
  muzzleOf(f, muzzle);
  if (w.stream) return water(f, ends);
  const quiet = w.proj && w.proj.look !== 'rocket';
  if (!mine && !quiet) flash(muzzle, w.pellets > 1 ? 0.9 : 0.6);
  if (!quiet && (mine || f.pos.distanceTo(camera.position) < 30)) light(muzzle, mine ? 5 : 9, 10);
  if (!quiet) puff(muzzle, 0xd9d2c6, 0.25, 0.4, new V3(rand(-0.3, 0.3), 0.5, rand(-0.3, 0.3)), 1, { fade: 0.35 });
  if (w.proj?.look === 'rocket') for (let i = 0; i < 6; i++) puff(muzzle, 0xcfc7bb, rand(0.4, 0.8), rand(0.6, 1.1), new V3(rand(-1, 1), rand(0, 1), rand(-1, 1)), 1, { fade: 0.6 });
  for (const end of ends) {
    const t = tracers[nextTracer];
    nextTracer = (nextTracer + 1) % tracers.length;
    t.from.copy(muzzle);
    t.dir.subVectors(end.point, muzzle);
    t.len = t.dir.length();
    t.dir.normalize();
    t.at = mine ? 1.5 : 0;
    t.mesh.visible = t.len > 2 && (w.pellets === 1 || Math.random() < 0.35);
    t.mesh.quaternion.setFromUnitVectors(Z, t.dir);
    if (end.fighter) burst(end.point, end.fighter.color, 5, 2.6, 0.05);
    else if (end.normal) impact(end.point, end.normal, w.pellets > 1 ? 0.5 : 1);
  }
});

/** A bullet meets the room: chips, a spark or two, a dust puff and a scuff that stays a while. */
function impact(point, normal, scale = 1) {
  burst(point, 0xd8c6a8, 3, 1.8, 0.035, normal);
  spark(point, 2, 5, 0xffc070, 0.18, normal, 0.2);
  puff(point, 0xd8ccb8, 0.35 * scale, 0.45, normal.clone().multiplyScalar(0.8), 1, { fade: 0.6 });
  mark(point, normal, rand(0.11, 0.16) * scale);
}

/** The Hydro Blaster: a stream of drops to wherever it reached, and a splash. */
function water(f, ends) {
  for (const end of ends) {
    const d = end.point.clone().sub(muzzle);
    const len = d.length();
    d.normalize();
    for (let i = 0; i < 6; i++) {
      const p = muzzle.clone().addScaledVector(d, rand(0, len * 0.9));
      drop(p, d.clone().multiplyScalar(rand(14, 20)).add(new V3(rand(-0.4, 0.4), rand(-0.2, 0.6), rand(-0.4, 0.4))), 0.035, rand(0.08, 0.16));
    }
    const back = end.normal ?? d.clone().negate();
    for (let i = 0; i < 4; i++) drop(end.point, back.clone().multiplyScalar(rand(1, 3)).add(new V3(rand(-2, 2), rand(1, 3), rand(-2, 2))), 0.025, rand(0.3, 0.6));
    if (Math.random() < 0.25) puff(end.point, 0xdff1ff, 0.4, 0.3, back.clone(), 1, { fade: 0.4 });
  }
}

on('projHit', ({ look, point, normal, fighter, dir }) => {
  const n = normal ?? dir.clone().negate();
  if (fighter) return burst(point, fighter.color, look === 'dart' ? 3 : 6, 2.4, 0.05);
  if (look === 'dart') burst(point, 0xff7a1a, 2, 1.4, 0.03, n);
  else if (look === 'bolt') { burst(point, 0xe8c99a, 4, 2, 0.03, n); mark(point, n, 0.12); }
  else if (look === 'pebble') { burst(point, 0x8f8a82, 5, 2.4, 0.04, n); puff(point, 0xcfc6b8, 0.4, 0.5, n, 1, { fade: 0.6 }); mark(point, n, 0.14); }
});
on('trail', ({ pos }) => {
  puff(pos, 0xd2cabd, rand(0.25, 0.4), rand(0.9, 1.6), new V3(rand(-0.3, 0.3), rand(0.1, 0.5), rand(-0.3, 0.3)), 1, { fade: 0.55, grow: 1.6 });
  if (Math.random() < 0.6) puff(pos, 0xffa040, 0.22, 0.06, zero, 2.5, { add: true });
  if (Math.random() < 0.3) spark(pos, 1, 2, 0xffa040, 0.25);
});
on('kill', ({ target }) => {
  const p = target.pos.clone();
  p.y += 1;
  burst(p, target.color, 24, 4.5, 0.08);
});
on('reload', (f) => {
  // the empty magazine hits the floor, where everyone can see it
  const time = f.spawns;
  const w = WEAPONS[f.weapons[f.slot].id];
  if (w.shells || f.weapons[f.slot].id === 'shotgun' || w.proj) return;
  setTimeout(() => {
    if (f.reloading <= 0 || f.spawns !== time) return;
    const at = new V3(f.pos.x - Math.sin(f.yaw) * 0.5, f.pos.y + f.eye - 0.5, f.pos.z - Math.cos(f.yaw) * 0.5);
    burst(at, 0x2a2c31, 1, 1.2, 0.16);
  }, w.reload * 250);
});
on('boom', ({ point, radius }) => {
  light(point, 360, radius * 4.5);
  const d = point.distanceTo(camera.position);
  shake = Math.max(shake, Math.min(1, (radius * 2.2) / (d + 2)));
  flash(point, radius * 1.4, 0.12);
  for (let i = 0; i < 10; i++) puff(point, i % 2 ? 0xffb52e : 0xff6a1f, radius * rand(0.3, 0.5), rand(0.15, 0.35), new V3(rand(-6, 6), rand(0, 6), rand(-6, 6)), 2.6, { add: true, fade: 0.2 });
  for (let i = 0; i < 12; i++) puff(point, i % 3 ? 0xe8e0d4 : 0x9b948a, radius * rand(0.3, 0.55), rand(0.8, 1.6), new V3(rand(-3.4, 3.4), rand(1, 4.5), rand(-3.4, 3.4)), 1, { fade: 0.7, grow: 1.4, rise: 0.8 });
  spark(point, 28, 13, 0xffb347, 0.55, null, 0.6);
  burst(point, 0xffc23a, 14, 8, 0.11);
  burst(point, 0xe04a2a, 10, 7, 0.1);
  const r = rings[nextRing];
  nextRing = (nextRing + 1) % rings.length;
  r.life = 0.35;
  r.r = radius;
  r.m.position.set(point.x, point.y + 0.15, point.z);
  r.m.visible = true;
  mark(new V3(point.x, Math.max(0, point.y - 0.2), point.z), up, radius * 0.9, scorchTex, 40);
});
on('blocked', ({ target, point }) => {
  const at = point ?? new V3(target.pos.x, target.pos.y + 1.2, target.pos.z);
  burst(at, 0xd1352b, 5, 2.4, 0.05);
  spark(at, 6, 6, 0xfff2b0, 0.22);
});
on('smoke', ({ pos }) => {
  for (let i = 0; i < 14; i++) puff(pos.clone().add(new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1))), 0xf4f1ea, rand(2, 3.5), rand(1.4, 2.2), new V3(rand(-5, 5), rand(0, 3), rand(-5, 5)), 1.05, { fade: 0.95, grow: 1.3 });
});
on('dodge', (f) => puff(f.pos, 0xd8ccb8, 1.1, 0.45, new V3(0, 1, 0)));
on('slide', (f) => puff(f.pos, 0xd8ccb8, 1, 0.5, new V3(0, 1, 0)));
on('clear', () => {
  for (const p of puffs) { p.life = 0; p.sprite.visible = false; }
  for (const c of chipData) c.life = 0;
  for (const k of marks) k.m.visible = false;
});

let cloudTick = 0;
export function updateFx(dt) {
  shake = Math.max(0, shake - dt * 2.2);
  for (const l of lights) l.intensity = l.intensity < 0.1 ? 0 : l.intensity * Math.exp(-dt * 22);

  // powder clouds keep billowing for as long as they last
  if ((cloudTick -= dt) <= 0) {
    cloudTick = 0.12;
    for (const c of cloudList()) {
      if (c.life < 1.5) continue;
      const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * c.radius * 0.8;
      puff(c.pos.clone().add(new V3(Math.cos(a) * r, rand(-1.2, 1.4), Math.sin(a) * r)), 0xf4f1ea, rand(2.6, 4), rand(2.2, 3.2), new V3(rand(-0.3, 0.3), rand(0, 0.3), rand(-0.3, 0.3)), 1.05, { fade: 0.97, grow: 0.5 });
    }
  }

  for (let i = 0; i < CHIPS; i++) {
    const c = chipData[i];
    if (c.life > 0) {
      c.life -= dt;
      c.vel.y -= 14 * dt;
      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < 0.04) {
        c.pos.y = 0.04;
        c.vel.multiplyScalar(0.4).setY(Math.abs(c.vel.y) * 0.5);
        c.spin *= 0.5;
      }
    }
    const k = c.life > 0 ? c.size * Math.min(1, c.life * 4) : 0;
    q.setFromEuler(e.set(c.spin * c.life, c.spin * c.life * 0.7, 0));
    chips.setMatrixAt(i, m4.compose(c.pos, q, s3.set(k, k * 0.5, k)));
  }
  chips.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < SPARKS; i++) {
    const s = sparkData[i];
    let k = 0;
    if (s.life > 0) {
      s.life -= dt;
      s.vel.y -= 16 * dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.pos.y < 0.02) s.vel.y = Math.abs(s.vel.y) * 0.3;
      k = Math.max(0, s.life / s.span);
      q.setFromUnitVectors(Z, s3.copy(s.vel).normalize());
    }
    const len = Math.min(0.5, s.vel.length() * 0.025);
    sparks.setMatrixAt(i, m4.compose(s.pos, q, s3.set(0.018 * k, 0.018 * k, len * k + 1e-4)));
  }
  sparks.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < DROPS; i++) {
    const d = dropData[i];
    if (d.life > 0) {
      d.life -= dt;
      d.vel.y -= 18 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.02) d.life = 0;
    }
    const k = d.life > 0 ? d.size : 0;
    drops.setMatrixAt(i, m4.compose(d.pos, q.identity(), s3.set(k, k, k * 1.4)));
  }
  drops.instanceMatrix.needsUpdate = true;

  for (const p of puffs) {
    if (p.life <= 0) continue;
    p.life -= dt;
    const t = 1 - p.life / p.span;
    p.sprite.visible = p.life > 0;
    p.sprite.position.addScaledVector(p.vel, dt);
    p.sprite.position.y += p.rise * dt;
    p.vel.multiplyScalar(Math.exp(-dt * 2.5));
    p.sprite.scale.setScalar(p.size * (0.5 + Math.sqrt(t) * p.grow));
    p.sprite.material.opacity = Math.min(1, (1 - t) * 1.4) * p.fade;
  }
  for (const f of flashes) {
    if (!f.s.visible) continue;
    f.life -= dt;
    f.s.visible = f.life > 0;
    f.s.scale.setScalar(f.size * (0.6 + 0.4 * (f.life / f.span)));
  }
  for (const r of rings) {
    if (!r.m.visible) continue;
    r.life -= dt;
    r.m.visible = r.life > 0;
    const t = 1 - r.life / 0.35;
    r.m.scale.setScalar(0.3 + t * r.r * 1.3);
    r.m.material.opacity = (1 - t) * 0.6;
  }
  for (const k of marks) {
    if (!k.m.visible) continue;
    const left = k.until - game.time;
    if (left < 3) k.m.material.opacity = Math.max(0, left / 3);
    if (left <= 0) k.m.visible = false;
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
