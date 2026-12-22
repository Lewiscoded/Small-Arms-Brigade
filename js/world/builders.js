/**
 * Building blocks for maps. Everything static is merged into one mesh per material when finish() runs,
 * so a map can have thousands of pieces and still draw fast.
 *
 * Positions are the bottom center of a piece: p = [x, y, z], s = [width, height, depth].
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { scene } from '../render/renderer.js';
import { mat } from '../render/materials.js';
import { addCollider } from './collision.js';

const batches = new Map();

/** Where finished pieces go: each map builds into its own group, so it can be hidden when not in use. */
let target = scene;
export const setTarget = (g) => (target = g);
export const currentGroup = () => target;

/** Texture coordinates from size, so wood grain and cloth keep the same scale on every piece. */
function tileUVs(geo, scale) {
  geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(new THREE.Vector3()).toArray();
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const a = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const skip = a.indexOf(Math.max(...a));
    let [u, v] = [0, 1, 2].filter((k) => k !== skip);
    if (size[v] > size[u]) [u, v] = [v, u]; // grain follows the long side
    const at = [p.getX(i), p.getY(i), p.getZ(i)];
    uv.setXY(i, at[u] / scale, at[v] / scale);
  }
}

/** Add any geometry (already centered on its own origin) to the map. */
export function piece(geo, color, { at = [0, 0, 0], rot = [0, 0, 0], tex = 'plain', rough = 0.7, metal = 0, glow = 0, scale = 6, cast = true } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  tileUVs(g, scale);
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')),
      new THREE.Vector3(1, 1, 1)
    )
  );
  const key = [tex, rough, metal, glow, cast].join('|');
  if (!batches.has(key)) batches.set(key, { o: { tex, rough, metal, glow, cast }, list: [] });
  batches.get(key).list.push(g);
}

/** A solid box. Options: yaw, round (corner radius), solid: false for decoration, and material options. */
export function box(p, s, color, o = {}) {
  const geo = o.round
    ? new RoundedBoxGeometry(s[0], s[1], s[2], 3, Math.min(o.round, Math.min(...s) * 0.49))
    : new THREE.BoxGeometry(...s);
  piece(geo, color, { ...o, at: [p[0], p[1] + s[1] / 2, p[2]], rot: [0, o.yaw || 0, 0] });
  if (o.solid !== false) addCollider(p[0], p[1], p[2], s[0], s[1], s[2], o.yaw || 0);
}

/** A solid upright cylinder. */
export function can(p, r, h, color, o = {}) {
  piece(new THREE.CylinderGeometry(o.top ?? r, r, h, o.sides ?? 28), color, { ...o, at: [p[0], p[1] + h / 2, p[2]] });
  if (o.solid !== false) addCollider(p[0], p[1], p[2], 0, h, 0, 0, r);
}

/** A cylinder lying down, pointing along yaw (0 = along X). Solid as a low box. */
export function log(p, r, len, color, o = {}) {
  piece(new THREE.CylinderGeometry(o.top ?? r, r, len, o.sides ?? 18), color, {
    ...o,
    at: [p[0], p[1] + r, p[2]],
    rot: [0, o.yaw || 0, Math.PI / 2],
  });
  if (o.solid !== false) addCollider(p[0], p[1], p[2], len, r * 2 * 0.9, r * 1.5, o.yaw || 0);
}

/**
 * A walkable slope along X or Z from a to b: { axis, from, to, y0, y1, side, width }.
 * `side` is the fixed coordinate. The visible part is up to you; this adds smooth invisible steps.
 */
export function ramp({ axis, from, to, y0, y1, side, width, thick = 0.5, solid = false }) {
  const n = Math.ceil(Math.abs(y1 - y0) / 0.25);
  const run = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const mid = from + run * (i + 0.5),
      top = y0 + ((y1 - y0) * (i + 1)) / n;
    const bottom = solid ? 0 : Math.max(0, top - thick);
    const along = Math.abs(run) + 0.02;
    if (axis === 'x') addCollider(mid, bottom, side, along, top - bottom, width);
    else addCollider(side, bottom, mid, width, top - bottom, along);
  }
}

const BOOK_COLORS = [0xb5352c, 0x2c5f9e, 0x3c7d43, 0xd8962b, 0x6a3d8a, 0x1f7f86, 0xc4587a, 0x4a4f57];

/** A closed book lying flat: hard cover, paper block. */
export function book(p, s, color, o = {}) {
  const [w, h, d] = s,
    yaw = o.yaw || 0,
    cover = Math.min(0.12, h * 0.2);
  const inner = { yaw, solid: false, rough: 0.55 };
  box(p, [w, cover, d], color, inner);
  box([p[0], p[1] + h - cover, p[2]], [w, cover, d], color, inner);
  box([p[0], p[1] + cover, p[2]], [w - 0.35, h - cover * 2, d - 0.35], 0xffffff, { yaw, solid: false, tex: 'pages', scale: 2 });
  const spine = [-w / 2 + 0.06, 0];
  box([p[0] + spine[0] * Math.cos(yaw), p[1], p[2] - spine[0] * Math.sin(yaw)], [0.12, h, d], color, inner);
  if (o.solid !== false) addCollider(p[0], p[1], p[2], w, h, d, yaw);
}

/** Stairs made of stacked books. Same arguments as ramp(), always 0.5 high steps. */
export function bookStairs({ axis, from, to, y1, side, width }) {
  const n = Math.round(y1 / 0.5),
    run = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const mid = from + run * (i + 0.5);
    const top = (i + 1) * 0.5;
    const deep = Math.abs(run);
    const at = (y) => (axis === 'x' ? [mid, y, side] : [side, y, mid]);
    const size = (h) => (axis === 'x' ? [deep, h, width] : [width, h, deep]);
    // Each step is the tread of one book; below it the stack shows as solid covers
    box(at(top - 0.5), size(0.12), BOOK_COLORS[i % 8], { solid: false, rough: 0.5 });
    box(at(top - 0.12), size(0.12), BOOK_COLORS[i % 8], { solid: false, rough: 0.5 });
    const s = size(0.26);
    box(at(top - 0.38), [s[0] - 0.12, 0.26, s[2] - 0.12], 0xffffff, { solid: false, tex: 'pages', scale: 2 });
    for (let k = 0; k < i; k++) {
      const b = size(0.5);
      const inset = k % 2 ? 0.1 : 0;
      box(at(k * 0.5), [b[0] - (axis === 'z' ? inset : 0), 0.5, b[2] - (axis === 'x' ? inset : 0)], BOOK_COLORS[(k * 3 + 1) % 8], { solid: false, rough: 0.55 });
    }
    const c = size(top);
    addCollider(at(0)[0], 0, at(0)[2], c[0] + 0.01, top, c[2] + 0.01);
  }
}

/** Plastic building brick with studs. Base at p, 1.2 high unless told otherwise. */
export function brick(p, w, d, color, h = 1.2, o = {}) {
  box(p, [w, h, d], color, { rough: 0.28, round: 0.06, ...o });
  if (o.studs === false) return;
  const nx = Math.max(1, Math.round(w)),
    nz = Math.max(1, Math.round(d));
  for (let i = 0; i < nx; i++)
    for (let k = 0; k < nz; k++)
      piece(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 12), color, {
        rough: 0.28,
        at: [p[0] + (i - (nx - 1) / 2) * (w / nx), p[1] + h + 0.1, p[2] + (k - (nz - 1) / 2) * (d / nz)],
      });
}

/** A flat picture: poster, screen, label. glow > 0 lights it up. */
export function picture(texture, at, [w, h], rot = [0, 0, 0], glow = 0) {
  const m = glow
    ? new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(glow) })
    : mat(0xffffff, { map: texture, rough: 0.6 });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.position.set(...at);
  mesh.rotation.set(rot[0], rot[1], rot[2], 'YXZ');
  mesh.receiveShadow = true;
  target.add(mesh);
  return mesh;
}

/** Merge everything into the scene. Call once, after the map is laid out. */
export function finish() {
  for (const { o, list } of batches.values()) {
    // varnished floorboards and furniture get a clear coat that reflects the window
    const m = mat(0xffffff, { ...o, glow: 1, vertexColors: true, coat: { floor: 0.6, wood: 0.3 }[o.tex] ?? 0, coatRough: o.tex === 'floor' ? 0.12 : 0.25 });
    if (o.glow) {
      m.emissive.set(0xffffff);
      m.emissiveIntensity = o.glow;
      m.onBeforeCompile = ((before) => (s) => {
        before(s);
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor;');
      })(m.onBeforeCompile);
      m.customProgramCacheKey = () => 'glow';
    }
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    mesh.castShadow = o.cast && !o.glow; // walls don't cast, or they'd block the sun
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    target.add(mesh);
  }
  batches.clear();
}
