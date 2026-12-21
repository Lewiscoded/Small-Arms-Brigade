/**
 * Getting more ammo.
 *
 * - Ammo boxes: every soldier who goes down drops one. Walk over it to top up.
 * - Ammo crates: a few spots on each map. Each one refills you completely, then needs 30 seconds before it
 *   can refill you again.
 *
 * Every player gets their own pickups (like COD's Scavenger), so nothing here needs to go over the network.
 * Each game only hands out ammo to the soldiers it moves itself: your own, plus the bots on the host.
 */
import * as THREE from 'three';
import { V3, emit, on } from '../core/util.js';
import { game } from '../core/state.js';
import { rayWorld } from '../world/collision.js';
import { nearestNode } from '../world/nav.js';
import { mat, plastic } from '../render/materials.js';
import { scene } from '../render/renderer.js';
import { PICTURES } from '../render/textures.js';
import { getMap } from './match.js';
import { WEAPONS } from './weapons.js';

const BOX_LIFE = 25, CRATE_WAIT = 30, REACH = 1.4, CRATE_REACH = 1.9;
const drops = [];
let crates = [];

/** Top up a soldier. Returns false if they were already full. */
export function resupply(f, full) {
  let gave = false;
  for (const slot of f.weapons) {
    const w = WEAPONS[slot.id];
    const want = Math.min(w.reserve, slot.reserve + (full ? w.reserve : w.mag * (w.secondary ? 1 : 2)));
    if (want > slot.reserve) {
      slot.reserve = want;
      gave = true;
    }
  }
  if (f.grenades < 1) {
    f.grenades = 1;
    gave = true;
  }
  return gave;
}

const canTake = (f) => f.alive && !f.remote && !f.broken;

/* ---------- looks ---------- */
const ringGeo = new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2);
const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd23c).multiplyScalar(1.6), transparent: true, opacity: 0.7, depthWrite: false });
const olive = plastic(0x55603a), brass = mat(0xd9a83a, { metal: 0.8, rough: 0.3 });

function ammoBox() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.3), olive);
  body.position.y = 0.13;
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.32), olive);
  lid.position.y = 0.28;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.05), brass);
  handle.position.y = 0.32;
  for (const m of [body, lid, handle]) {
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

let label = null;
function ammoCrate() {
  label ??= PICTURES.label('AMMO', '#c9a46a', '#2a2c31');
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.8), mat(0xc9a46a, { tex: 'cloth', rough: 0.9 }));
  box.position.y = 0.35;
  box.castShadow = box.receiveShadow = true;
  g.add(box);
  // a few rounds poking out the top
  for (let i = 0; i < 5; i++) {
    const round = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.3, 10), brass);
    round.position.set(-0.3 + i * 0.15, 0.78, (i % 2) * 0.1 - 0.05);
    g.add(round);
  }
  for (const side of [1, -1]) {
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), mat(0xffffff, { map: label, rough: 0.8 }));
    sign.position.set(0, 0.37, side * 0.405);
    sign.rotation.y = side > 0 ? 0 : Math.PI;
    g.add(sign);
  }
  return g;
}

/* ---------- ammo boxes ---------- */
const down = new V3(0, -1, 0), from = new V3();
on('kill', ({ target }) => {
  if (!game.match || (target.broken && Math.random() > 0.35)) return;
  from.set(target.pos.x, target.pos.y + 0.5, target.pos.z);
  const floor = rayWorld(from, down, 30);
  const pos = new V3(target.pos.x, floor ? from.y - floor.t : target.pos.y, target.pos.z);
  const mesh = ammoBox(), ring = new THREE.Mesh(ringGeo, ringMat);
  mesh.position.copy(pos);
  ring.position.set(pos.x, pos.y + 0.03, pos.z);
  scene.add(mesh, ring);
  drops.push({ pos, mesh, ring, until: game.time + BOX_LIFE, took: new Set(), spin: Math.random() * 6 });
  while (drops.length > 40) removeDrop(drops[0]);
});
function removeDrop(d) {
  scene.remove(d.mesh, d.ring);
  drops.splice(drops.indexOf(d), 1);
}

/* ---------- crates ---------- */
on('matchStart', (m) => {
  clearCrates();
  if (m.info.coop) return; // Broken Toys has the toy chest instead
  for (const [x, y, z] of getMap().crates || []) {
    const n = nearestNode(new V3(x, y, z));
    const pos = new V3(n.x, n.y, n.z);
    const mesh = ammoCrate(), ring = new THREE.Mesh(ringGeo, ringMat);
    ring.scale.setScalar(1.9);
    mesh.position.copy(pos);
    mesh.rotation.y = Math.random() * 3;
    ring.position.set(pos.x, pos.y + 0.03, pos.z);
    scene.add(mesh, ring);
    crates.push({ pos, mesh, ring, ready: new Map() });
  }
});
function clearCrates() {
  for (const c of crates) scene.remove(c.mesh, c.ring);
  crates = [];
}
on('clear', () => {
  clearCrates();
  while (drops.length) removeDrop(drops[0]);
});

/** For bots that are running dry: the closest crate they can use. */
export function nearestCrate(f) {
  let best = null, bd = Infinity;
  for (const c of crates) {
    const d = c.pos.distanceTo(f.pos);
    if ((c.ready.get(f.id) || 0) < game.time + 5 && d < bd) { bd = d; best = c; }
  }
  return best && nearestNode(best.pos);
}

const near = (f, p, r) => Math.abs(f.pos.y - p.y) < 1.2 && Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < r;

export function updatePickups(dt) {
  const me = game.me;
  for (const d of [...drops]) {
    if (game.time > d.until) { removeDrop(d); continue; }
    for (const f of game.fighters)
      if (canTake(f) && !d.took.has(f.id) && near(f, d.pos, REACH) && resupply(f, false)) {
        d.took.add(f.id);
        emit('pickup', { f, kind: 'box' });
      }
    d.spin += dt * 2;
    const mine = me && d.took.has(me.id);
    const blink = d.until - game.time < 4 && Math.sin(game.time * 16) > 0;
    d.mesh.visible = d.ring.visible = !mine && !blink;
    d.mesh.rotation.y = d.spin;
    d.mesh.position.y = d.pos.y + 0.08 + Math.sin(d.spin * 1.5) * 0.05;
  }
  for (const c of crates) {
    for (const f of game.fighters)
      if (canTake(f) && near(f, c.pos, CRATE_REACH) && (c.ready.get(f.id) || 0) <= game.time && resupply(f, true)) {
        c.ready.set(f.id, game.time + CRATE_WAIT);
        emit('pickup', { f, kind: 'crate' });
      }
    c.ring.visible = !me || (c.ready.get(me.id) || 0) <= game.time;
  }
  ringMat.opacity = 0.45 + Math.sin(game.time * 5) * 0.25;
}

/** Seconds until the nearest crate is ready for you, for the HUD. */
export function crateWait(f) {
  const c = crates.find((c) => near(f, c.pos, CRATE_REACH));
  return c ? Math.max(0, (c.ready.get(f.id) || 0) - game.time) : 0;
}
