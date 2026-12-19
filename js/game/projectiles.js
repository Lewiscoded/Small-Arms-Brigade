/**
 * Things that fly: grenades and marbles.
 */
import * as THREE from 'three';
import { V3, emit, rand } from '../core/util.js';
import { plastic, mat } from '../render/materials.js';
import { scene } from '../render/renderer.js';
import { GRAVITY, rayWorld } from '../world/collision.js';
import { explode } from './combat.js';
import { aimDir, eyePos } from './fighter.js';

const list = [];
const geo = { grenade: new THREE.IcosahedronGeometry(0.16, 1), marble: new THREE.SphereGeometry(0.75, 28, 20) };
const grenadeMat = plastic(0x2f3a2a);
const marbleMats = [0x2c8fe0, 0xe0472c, 0x37b35a, 0xf0b429, 0x8e4fd8].map((c) => mat(c, { rough: 0.06, env: 2, emissive: c, glow: 0.12 }));

function add(p) {
  p.mesh.castShadow = true;
  p.mesh.position.copy(p.pos);
  scene.add(p.mesh);
  list.push(p);
}

export function throwGrenade(f) {
  const dir = aimDir(f);
  const vel = dir.multiplyScalar(19).add(new V3(f.vel.x * 0.5, 3.4, f.vel.z * 0.5));
  launchGrenade(f, eyePos(f), vel);
}

export function launchGrenade(f, pos, vel) {
  emit('launch', { kind: 'grenade', owner: f, pos, vel });
  add({ owner: f, pos, vel, radius: 0.16, fuse: 2.1, bounce: 0.42, mesh: new THREE.Mesh(geo.grenade, grenadeMat), weapon: 'Popper grenade', blast: [5.5, 150] });
  emit('throw', f);
}

export function dropMarble(owner, target) {
  const pos = new V3(target.x + rand(-6, 6), 38 + rand(0, 4), target.z + rand(-6, 6));
  launchMarble(owner, pos, new V3(rand(-1, 1), -26, rand(-1, 1)), Math.floor(Math.random() * marbleMats.length));
}

export function launchMarble(owner, pos, vel, look) {
  emit('launch', { kind: 'marble', owner, pos, vel, look });
  const mesh = new THREE.Mesh(geo.marble, marbleMats[look % marbleMats.length]);
  add({ owner, pos, vel, radius: 0.75, fuse: 6, impact: true, mesh, weapon: 'Marble strike', blast: [4.6, 170] });
}

const dir = new V3();
export function updateProjectiles(dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.fuse -= dt;
    p.vel.y -= GRAVITY * dt;
    let left = dt,
      done = p.fuse <= 0;
    for (let n = 0; n < 3 && left > 1e-4 && !done; n++) {
      const speed = p.vel.length();
      if (speed < 0.05) break;
      dir.copy(p.vel).multiplyScalar(1 / speed);
      const hit = rayWorld(p.pos, dir, speed * left + p.radius);
      if (!hit) {
        p.pos.addScaledVector(p.vel, left);
        break;
      }
      const travel = Math.max(0, hit.t - p.radius);
      p.pos.addScaledVector(dir, travel);
      left -= travel / speed;
      if (p.impact) done = true;
      else {
        const into = p.vel.dot(hit.normal);
        if (into < -2) emit('bounce', p);
        p.vel.addScaledVector(hit.normal, -(1 + p.bounce) * into).multiplyScalar(0.82);
        p.pos.addScaledVector(hit.normal, 0.01);
      }
    }
    p.mesh.position.copy(p.pos);
    p.mesh.rotation.x += p.vel.z * dt * 2;
    p.mesh.rotation.z -= p.vel.x * dt * 2;
    if (done) {
      scene.remove(p.mesh);
      list.splice(i, 1);
      explode(p.pos, p.blast[0], p.blast[1], p.owner, p.weapon);
    }
  }
}

export const grenadesNear = (pos, r) => list.find((p) => !p.impact && p.pos.distanceTo(pos) < r);

export function clearProjectiles() {
  for (const p of list) scene.remove(p.mesh);
  list.length = 0;
}
