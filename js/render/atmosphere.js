/**
 * Sunbeams through the window and the dust floating in them. Both are drawn additively and only on
 * Medium and up.
 */
import * as THREE from 'three';
import { on } from '../core/util.js';
import { FX_LAYER, scene, sun, tier } from './renderer.js';

const group = new THREE.Group();
group.layers.set(FX_LAYER);
scene.add(group);

const color = { value: new THREE.Color(0xffd6a0) };
const time = { value: 0 };

const beamMat = new THREE.ShaderMaterial({
  uniforms: { color, time, sunDir: { value: new THREE.Vector3() } },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  vertexShader: `varying vec3 vPos; varying vec3 vN; varying float vAlong;
    attribute float along;
    void main(){ vPos = (modelMatrix * vec4(position, 1.)).xyz; vN = normalize(mat3(modelMatrix) * normal); vAlong = along;
      gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.); }`,
  fragmentShader: `uniform vec3 color, sunDir; uniform float time; varying vec3 vPos; varying vec3 vN; varying float vAlong;
    float n3(vec3 p){ return sin(p.x * .9 + time * .2) * sin(p.y * 1.3 - time * .15) * sin(p.z * .7 + p.x * .3); }
    void main(){
      vec3 v = normalize(cameraPosition - vPos);
      float face = abs(dot(vN, v));                       // soft at the silhouette
      float toward = pow(max(dot(-v, -sunDir), 0.), 3.);   // brighter looking toward the window
      float fade = (1. - vAlong) * smoothstep(0., .08, vAlong) * smoothstep(1., .75, vAlong) + .15 * (1. - vAlong);
      float streak = .75 + .25 * n3(vPos * .6);
      float a = face * fade * streak * (.028 + .07 * toward);
      gl_FragColor = vec4(color * a, 1.);
    }`,
});

const moteMat = new THREE.ShaderMaterial({
  uniforms: { color, time, scale: { value: 400 } },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: `uniform float time, scale; attribute float seed; varying float vTw;
    void main(){
      vec3 p = position + vec3(sin(time * .13 + seed * 6.3), sin(time * .09 + seed * 9.1) * .6, cos(time * .11 + seed * 4.7)) * .9;
      vec4 mv = modelViewMatrix * vec4(p, 1.);
      vTw = .55 + .45 * sin(time * (1. + seed) + seed * 40.);
      gl_PointSize = scale * (.05 + seed * .05) / -mv.z;
      gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 color; varying float vTw;
    void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d) * vTw * .55; gl_FragColor = vec4(color * a, 1.); }`,
});

// one set per map, each living in its map's group (so it hides with the map)
const sets = [];

/** panes: [[x0, x1, y0, y1], ...] on the wall at z. */
export function sunbeams(panes, z, parent = group) {
  const d = sun.position.clone().sub(sun.target.position).normalize().negate(); // the way the light travels
  beamMat.uniforms.sunDir.value.copy(d);
  const pos = [], along = [], idx = [];
  const rays = [];
  const set = { rays, parent, motes: null, mesh: null };
  sets.push(set);
  for (const [x0, x1, y0, y1] of panes) {
    const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => new THREE.Vector3(x, y, z));
    const ends = corners.map((c) => c.clone().addScaledVector(d, c.y / -d.y));
    rays.push({ corners, d });
    const base = pos.length / 3;
    for (const c of corners) pos.push(c.x, c.y, c.z), along.push(0);
    for (const e of ends) pos.push(e.x, e.y, e.z), along.push(1);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      idx.push(base + i, base + j, base + 4 + j, base + i, base + 4 + j, base + 4 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, beamMat);
  mesh.layers.set(FX_LAYER);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  parent.add(mesh);
  set.mesh = mesh;
  apply();
}

function buildMotes(set, n) {
  const { rays } = set;
  if (set.motes) {
    set.parent.remove(set.motes);
    set.motes.geometry.dispose();
    set.motes = null;
  }
  if (!n || !rays.length) return;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = rays[i % rays.length];
    const [a, b, , c4] = r.corners;
    const p = a.clone().lerp(b, Math.random()).add(c4.clone().sub(a).multiplyScalar(Math.random()));
    p.addScaledVector(r.d, (p.y / -r.d.y) * Math.random() * 0.9);
    pos.set([p.x, p.y, p.z], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const motes = new THREE.Points(g, moteMat);
  motes.layers.set(FX_LAYER);
  motes.frustumCulled = false;
  set.parent.add(motes);
  set.motes = motes;
}

function apply() {
  const q = tier();
  for (const s of sets) {
    s.mesh.visible = q.beams;
    buildMotes(s, q.motes);
  }
}
on('quality', apply);
on('night', (dark) => color.value.set(dark ? 0x5d78c0 : 0xffd6a0));

export function updateAtmosphere(dt, height) {
  time.value += dt;
  moteMat.uniforms.scale.value = height * 0.9;
}
