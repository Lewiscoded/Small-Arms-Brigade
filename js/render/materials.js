/**
 * Materials, plus the room's soft shading.
 *
 * bakeShade() works out how much of the room each spot can "see" and stores it in a small 3D texture. Every
 * material reads it, so under the bed is properly dark and corners are soft, for moving soldiers too.
 */
import * as THREE from 'three';
import { colliders, footprintDistance, ROOM } from '../world/collision.js';
import { getTexture } from './textures.js';
import { on } from '../core/util.js';
import { envStrength } from './renderer.js';

const shade = {
  shadeTex: { value: null },
  shadeMin: { value: new THREE.Vector3(-ROOM.x, 0, -ROOM.z) },
  shadeSize: { value: new THREE.Vector3(ROOM.x * 2, 24, ROOM.z * 2) },
};

/** How much light soaks through thin plastic. Dimmed at night with the rest of the bounce light. */
const glowThrough = { value: 1 };
on('envChanged', () => (glowThrough.value = envStrength()));

function addShade(material) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shade, { glowThrough });
    if (material.userData.sss) {
      // soft plastic: light bleeds through the edges and the shadowed side, tinted by the plastic itself
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `{ float rim = pow(1. - saturate(dot(normal, geometryViewDir)), 2.2);
          outgoingLight += diffuseColor.rgb * diffuseColor.rgb * (rim * .42 + .07) * ${material.userData.sss.toFixed(2)} * glowThrough * shadeV; }
        #include <opaque_fragment>`
      ).replace('#include <common>', '#include <common>\nuniform float glowThrough;');
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShadePos; varying vec3 vShadeN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 shadeP = vec4(transformed, 1.); vec3 shadeN = objectNormal;
        #ifdef USE_INSTANCING
          shadeP = instanceMatrix * shadeP; shadeN = mat3(instanceMatrix) * shadeN;
        #endif
        vShadePos = (modelMatrix * shadeP).xyz; vShadeN = mat3(modelMatrix) * shadeN;`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        precision highp sampler3D;
        uniform sampler3D shadeTex; uniform vec3 shadeMin, shadeSize; varying vec3 vShadePos; varying vec3 vShadeN;`
      )
      .replace(
        '#include <aomap_fragment>',
        `float shadeV = texture(shadeTex, (vShadePos + normalize(vShadeN) * 1.1 - shadeMin) / shadeSize).r;
        reflectedLight.indirectDiffuse *= shadeV; reflectedLight.indirectSpecular *= shadeV;`
      );
  };
  return material;
}

/** Standard material that takes part in the room shading. */
export function mat(color, o = {}) {
  const base = {
    color,
    roughness: o.rough ?? 0.7,
    metalness: o.metal ?? 0,
    emissive: o.emissive ?? 0,
    emissiveIntensity: o.glow ?? 1,
    envMapIntensity: o.env ?? 1,
    vertexColors: !!o.vertexColors,
  };
  // a clear coat is a second, shinier layer on top: varnish on wood, the sheen on molded plastic
  const m = o.coat ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: o.coat, clearcoatRoughness: o.coatRough ?? 0.2 }) : new THREE.MeshStandardMaterial(base);
  if (o.scuff) {
    m.roughnessMap = scuffs();
    m.bumpMap = moldGrain();
    m.bumpScale = o.scuff;
  }
  if (o.sss) m.userData.sss = o.sss;
  if (o.map) m.map = o.map;
  if (o.tex) {
    m.map = getTexture(o.tex);
    m.bumpMap = m.map;
    m.bumpScale = o.bump ?? 1;
  }
  return addShade(m);
}

/** Molded army-man plastic: waxy, a little see-through at the edges, scuffed from the toy box. */
export const plastic = (color, o = {}) => mat(color, { rough: 0.5, env: 0.85, coat: 0.3, coatRough: 0.4, scuff: 0.35, sss: 1, ...o });

/* Small tiling textures for plastic, painted once. */
const tex = {};
function tiling(name, size, draw) {
  if (tex[name]) return tex[name];
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  draw(x, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return (tex[name] = t);
}
let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** Roughness: mostly even, with handling marks and fine scratches that catch the light differently. */
const scuffs = () =>
  tiling('scuffs', 256, (x, n) => {
    const im = x.createImageData(n, n);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = 200 + (rnd() - 0.5) * 30;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    for (let i = 0; i < 14; i++) {
      // greasy thumbprints: shinier patches
      const g = x.createRadialGradient(rnd() * n, rnd() * n, 0, rnd() * n, rnd() * n, 20 + rnd() * 40);
      g.addColorStop(0, 'rgba(120,120,120,.35)');
      g.addColorStop(1, 'rgba(120,120,120,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, n, n);
    }
    for (let i = 0; i < 70; i++) {
      x.strokeStyle = `rgba(255,255,255,${0.15 + rnd() * 0.35})`;
      x.lineWidth = 0.5 + rnd();
      const px = rnd() * n, py = rnd() * n, a = rnd() * Math.PI, l = 6 + rnd() * 30;
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
      x.stroke();
    }
  });
/** Bumps: the faint orange-peel texture of injection molding. */
const moldGrain = () =>
  tiling('mold', 128, (x, n) => {
    const im = x.createImageData(n, n);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = 128 + (rnd() - 0.5) * 60;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    x.filter = 'blur(1px)';
    x.drawImage(x.canvas, 0, 0);
  });

export const getShade = () => shade.shadeTex.value;
export const setShade = (t) => (shade.shadeTex.value = t);

export function bakeShade() {
  const nx = 42, ny = 12, nz = 32, cell = 2;
  // which 1-unit cubes are solid?
  const gx = 84, gy = 30, gz = 64;
  const solid = new Uint8Array(gx * gy * gz);
  for (const c of colliders) {
    const x0 = Math.max(0, Math.floor(c.x - c.reach + ROOM.x)),
      x1 = Math.min(gx - 1, Math.ceil(c.x + c.reach + ROOM.x)),
      z0 = Math.max(0, Math.floor(c.z - c.reach + ROOM.z)),
      z1 = Math.min(gz - 1, Math.ceil(c.z + c.reach + ROOM.z));
    for (let k = z0; k <= z1; k++)
      for (let i = x0; i <= x1; i++) {
        if (footprintDistance(c, i - ROOM.x + 0.5, k - ROOM.z + 0.5) > 0.2) continue;
        const y1 = Math.min(gy, Math.round(c.y1));
        for (let j = Math.max(0, Math.round(c.y0)); j < y1; j++) solid[(j * gz + k) * gx + i] = 1;
      }
  }
  const isSolid = (x, y, z) => {
    const i = Math.floor(x + ROOM.x), j = Math.floor(y), k = Math.floor(z + ROOM.z);
    if (j < 0 || i < 0 || k < 0 || i >= gx || k >= gz) return 2;
    return j >= gy ? 0 : solid[(j * gz + k) * gx + i];
  };

  const rays = [];
  for (let i = 0; i < 26; i++) {
    const y = 1 - (i + 0.5) / 15, // mostly up and sideways
      r = Math.sqrt(Math.max(0, 1 - y * y)),
      a = i * 2.39996;
    rays.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const value = new Float32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * cell - ROOM.x, y = (j + 0.5) * cell, z = (k + 0.5) * cell - ROOM.z;
        if (isSolid(x, y, z)) continue;
        let open = 0;
        for (const [dx, dy, dz] of rays) {
          let seen = 1;
          for (let t = 1; t < 18; t += 1) {
            const s = isSolid(x + dx * t, y + dy * t, z + dz * t);
            if (s === 2) { seen = 0.75; break; } // walls and floor bounce light back
            if (s) { seen = t / 24; break; }
          }
          open += seen;
        }
        value[(k * ny + j) * nx + i] = open / rays.length;
      }
  const data = new Uint8Array(value.length);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const n = (k * ny + j) * nx + i;
        let v = value[n];
        if (v < 0) {
          // inside something: borrow from the neighbors so surfaces don't go black
          let sum = 0, count = 0;
          for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
            const I = i + a, J = j + b, K = k + c;
            if (I < 0 || J < 0 || K < 0 || I >= nx || J >= ny || K >= nz) continue;
            const u = value[(K * ny + J) * nx + I];
            if (u >= 0) { sum += u; count++; }
          }
          v = count ? sum / count : 0.5;
        }
        data[n] = Math.round(255 * Math.min(1, 0.16 + v * 1.0));
      }
  const t = new THREE.Data3DTexture(data, nx, ny, nz);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  shade.shadeTex.value = t;
}
