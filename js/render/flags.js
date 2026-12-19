/**
 * Domination flags in the room: a pole, a banner that rises as it's taken, and a glowing ring on the floor.
 */
import * as THREE from 'three';
import { on } from '../core/util.js';
import { game } from '../core/state.js';
import { FLAG_RADIUS } from '../game/modes.js';
import { mat, plastic } from './materials.js';
import { scene } from './renderer.js';

const COLORS = { '-1': new THREE.Color(0xe8e2d2), 0: new THREE.Color(0x5fae3f), 1: new THREE.Color(0xe0a94f) };
let flags = [];

function clear() {
  for (const f of flags) scene.remove(f.group);
  flags = [];
}
on('clear', clear);
on('matchStart', (m) => {
  clear();
  for (const data of m.flags || []) {
    const group = new THREE.Group();
    group.position.set(data.x, data.y, data.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3, 10), mat(0xd8dce0, { metal: 0.7, rough: 0.3 }));
    pole.position.y = 1.5;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.14, 20), plastic(0x2a2c31));
    base.position.y = 0.07;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.8, 0.04, 8, 1, 1), plastic(0xffffff, { rough: 0.6 }));
    cloth.geometry.translate(0.66, 0, 0);
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(FLAG_RADIUS, FLAG_RADIUS, 0.45, 56, 1, true),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.position.y = 0.3;
    for (const m of [pole, base, cloth]) m.castShadow = true;
    group.add(pole, base, cloth, ring);
    scene.add(group);
    flags.push({ data, group, cloth, ring, wave: cloth.geometry.attributes.position.array.slice() });
  }
});

export function updateFlags() {
  flags.forEach((f, i) => {
    const data = game.match?.flags?.[i];
    if (!data) return;
    const side = data.prog > 0 ? 0 : 1,
      c = COLORS[data.owner >= 0 ? data.owner : Math.abs(data.prog) > 0.05 ? side : -1];
    f.cloth.material.color.lerp(c, 0.2);
    f.cloth.position.y = 0.7 + Math.abs(data.prog) * 1.85;
    const p = f.cloth.geometry.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, f.wave[k * 3 + 2] + Math.sin(game.time * 5 + f.wave[k * 3] * 5) * 0.1 * f.wave[k * 3]);
    p.needsUpdate = true;
    f.ring.material.color.copy(COLORS[data.owner]);
    f.ring.material.opacity = data.fought ? 0.3 + Math.sin(game.time * 14) * 0.2 : 0.35;
  });
}
