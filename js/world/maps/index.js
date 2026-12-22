/**
 * Every map, and switching between them. A map is built the first time it's played: its pieces go into
 * their own group, and its collision shapes, bot routes, soft shading and minimap are worked out once and
 * kept. Switching hides the other maps and swaps those in.
 */
import * as THREE from 'three';
import { scene, setRoomKey, useRoomLight } from '../../render/renderer.js';
import { bakeShade, getShade, setShade } from '../../render/materials.js';
import { colliders } from '../collision.js';
import { buildNav, loadNav, saveNav } from '../nav.js';
import { setTarget } from '../builders.js';
import { drawBaseMap } from '../../ui/minimap.js';
import { getMap, setMap } from '../../game/match.js';
import { bedroom } from './bedroom.js';
import { dollhouse } from './dollhouse.js';

export const MAPS = { bedroom, dollhouse };
export const MAP_IDS = Object.keys(MAPS);
export const mapName = (id) => MAPS[id]?.name ?? MAPS.bedroom.name;
export const pickMap = (id) => (MAPS[id] ? id : MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)]);

const built = new Map();

/** Make `id` the map in play (anything unknown means the bedroom). */
export function useMap(id) {
  const map = MAPS[id] ?? bedroom;
  if (getMap() === map && built.has(map)) return map;
  if (!built.has(map)) {
    const group = new THREE.Group();
    scene.add(group);
    setTarget(group);
    colliders.length = 0;
    map.build();
    setTarget(scene);
    const own = [...colliders];
    buildNav();
    bakeShade();
    built.set(map, { group, colliders: own, nav: saveNav(), shade: getShade() });
  }
  const b = built.get(map);
  for (const [m, other] of built) other.group.visible = m === map;
  colliders.splice(0, colliders.length, ...b.colliders);
  loadNav(b.nav);
  setShade(b.shade);
  setMap(map);
  drawBaseMap();
  setRoomKey(map.id);
  useRoomLight();
  return map;
}
