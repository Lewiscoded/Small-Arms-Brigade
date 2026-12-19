/**
 * three.js setup: renderer, scene, lights and post-processing. Same recipe as Project Floppy Fists
 * (filmic tone mapping, soft bloom, color grade) with warm afternoon light.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { emit, on } from '../core/util.js';
import { save } from '../core/state.js';

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2430);
scene.fog = new THREE.Fog(0xcdb9a0, 60, 260);

export const camera = new THREE.PerspectiveCamera(80, 1, 0.025, 260);
camera.rotation.order = 'YXZ';
scene.add(camera); // the first-person gun hangs off the camera

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

const sky = new THREE.HemisphereLight(0xfff0dc, 0x8a6a50, 0.65);
scene.add(sky);

// sunlight through the window on the north wall
export const sun = new THREE.DirectionalLight(0xffdca6, 3.4);
sun.position.set(34, 62, -62);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -56, right: 56, top: 48, bottom: -48, near: 10, far: 170 });
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);

/** Lights out for Broken Toys: moonlight through the window, and whatever lamps are on. */
export function setNight(dark) {
  sun.color.set(dark ? 0x86a6ff : 0xffdca6);
  sun.intensity = dark ? 1.5 : 3.4;
  sky.color.set(dark ? 0x6f86c8 : 0xfff0dc);
  sky.intensity = dark ? 0.5 : 0.65;
  scene.fog.color.set(dark ? 0x141a30 : 0xcdb9a0);
  scene.fog.near = dark ? 24 : 60;
  scene.fog.far = dark ? 120 : 260;
  renderer.toneMappingExposure = dark ? 0.62 : 1.05;
  emit('night', dark);
}
on('matchStart', (m) => setNight(!!m.info.coop));
on('clear', () => setNight(false));

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, gray: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float hurt,gray; varying vec2 vUv;
    void main(){ vec4 c=texture2D(tDiffuse,vUv); float l=dot(c.rgb,vec3(.299,.587,.114));
      c.rgb=mix(vec3(l),c.rgb,1.1-gray*.9);
      vec2 d=vUv-.5; float v=smoothstep(.9,.3,length(d*vec2(1.15,1.))); c.rgb*=mix(.74,1.,v);
      c.rgb=mix(c.rgb,vec3(.7,.05,.03),hurt*(1.-v)*.8); gl_FragColor=c; }`,
};

let composer = null,
  grade = null;

function setupPost() {
  const target = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.28, 0.5, 1.2));
  composer.addPass(new OutputPass());
  composer.addPass((grade = new ShaderPass(GradeShader)));
}

export function applyQuality() {
  const high = save.quality === 'high';
  const size = high ? 4096 : 1024;
  if (sun.shadow.mapSize.x !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  if (high && !composer) setupPost();
  resize();
}

export function resize() {
  const high = save.quality === 'high';
  renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 1.5 : 1));
  renderer.setSize(innerWidth, innerHeight);
  composer?.setPixelRatio(renderer.getPixelRatio());
  composer?.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

/** hurt and gray run from 0 to 1. */
export function renderFrame(hurt = 0, gray = 0) {
  if (save.quality === 'high' && composer) {
    grade.uniforms.hurt.value = hurt;
    grade.uniforms.gray.value = gray;
    composer.render();
  } else renderer.render(scene, camera);
}
