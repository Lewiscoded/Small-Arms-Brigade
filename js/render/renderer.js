/**
 * three.js setup: renderer, scene, lights and post-processing.
 *
 * The look is a macro photo of real army men on a bedroom floor: the sun comes in through the window only,
 * the rest of the room is lit by light bouncing off the room itself (captured into an environment map),
 * corners and contact points get ambient occlusion, things far from where you're looking go soft like a
 * close-up lens, and the final image gets a light film grade.
 *
 * Quality tiers decide which of those run. Low is plain forward rendering and stays fast.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { emit, on } from '../core/util.js';
import { save } from '../core/state.js';

/**
 * ratio  most screen pixels per CSS pixel
 * ao     ambient occlusion resolution (0 = off)
 * dof    close-up lens blur
 * motes  dust specks floating in the sunbeams
 */
export const QUALITY = {
  potato: { label: 'Potato', post: false, shadow: 0, ratio: 1, ao: 0, dof: false, motes: 0, beams: false, plain: true },
  low: { label: 'Low', post: false, shadow: 1024, ratio: 1, ao: 0, dof: false, motes: 0, beams: false },
  medium: { label: 'Medium', post: true, shadow: 2048, ratio: 1.25, ao: 0, dof: false, motes: 140, beams: true },
  high: { label: 'High', post: true, shadow: 4096, ratio: 1.5, ao: 0.5, dof: true, motes: 280, beams: true },
  ultra: { label: 'Ultra', post: true, shadow: 4096, ratio: 2, ao: 1, dof: true, motes: 420, beams: true },
};
export const tier = () => QUALITY[save.quality] ?? QUALITY.high;

/** Layer for see-through effects (smoke, sparks, sunbeams) that ambient occlusion should ignore. */
export const FX_LAYER = 1;

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
document.body.prepend(renderer.domElement);

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2430);
scene.fog = new THREE.Fog(0xcdb9a0, 70, 280);

export const camera = new THREE.PerspectiveCamera(80, 1, 0.025, 260);
camera.rotation.order = 'YXZ';
camera.layers.enable(FX_LAYER);
scene.add(camera); // the first-person gun hangs off the camera

const pmrem = new THREE.PMREMGenerator(renderer);
const studio = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
scene.environment = studio; // until the room has been captured

// light from the ceiling and the walls, on top of what the environment map gives
const sky = new THREE.HemisphereLight(0xf4f0ff, 0x9c7656, 0.38);
scene.add(sky);

// sunlight: it only gets in through the window, because the north wall and ceiling cast shadows
export const sun = new THREE.DirectionalLight(0xffd29a, 8);
sun.position.set(20, 48, -72); // aimed so the patch of sun crosses the middle lane
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 56, bottom: -56, near: 10, far: 190 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
sun.shadow.radius = 3;
scene.add(sun, sun.target);

// soft daylight from the window glass itself, so the north side of everything isn't flat
const windowFill = new THREE.DirectionalLight(0xcfe0ff, 0.55);
windowFill.position.set(8, 18, -60);
scene.add(windowFill);

let night = false;
const LOOK = {
  day: { sun: [0xffd29a, 8], sky: [0xf4f0ff, 0.38], fill: [0xcfe0ff, 0.55], fog: [0xcdb9a0, 70, 280], exposure: 1, env: 1 },
  night: { sun: [0x86a6ff, 4.2], sky: [0x7d92d0, 0.62], fill: [0x6a88d8, 0.7], fog: [0x141a30, 30, 140], exposure: 1.15, env: 0.8 },
};
export const envStrength = () => LOOK[night ? 'night' : 'day'].env;

/** Lights out for Broken Toys: moonlight through the window, and whatever lamps are on. */
export function setNight(dark) {
  night = dark;
  const l = LOOK[dark ? 'night' : 'day'];
  sun.color.set(l.sun[0]);
  sun.intensity = l.sun[1];
  sky.color.set(l.sky[0]);
  sky.intensity = l.sky[1];
  windowFill.color.set(l.fill[0]);
  windowFill.intensity = l.fill[1];
  scene.fog.color.set(l.fog[0]);
  scene.fog.near = l.fog[1];
  scene.fog.far = l.fog[2];
  renderer.toneMappingExposure = l.exposure;
  emit('night', dark);
  useRoomLight();
}
on('matchStart', (m) => setNight(!!m.info.coop));
on('clear', () => setNight(false));

/*
 * Bounce light. The room is photographed from the middle into a cube map once (and again by night), and
 * every material uses it for its soft fill light and reflections: the varnished floor shows the window,
 * the plastic picks up the rug's colors.
 */
const captured = {};
let roomKey = '';
/** Which map's room light to use (each map is photographed once, by day and by night). */
export const setRoomKey = (k) => (roomKey = k);
export function captureRoom() {
  const key = roomKey + (night ? ':night' : ':day');
  if (captured[key]) return captured[key];
  const hidden = camera.children.filter((c) => c.visible);
  hidden.forEach((c) => (c.visible = false));
  const was = scene.environment;
  scene.position.set(-2, -12, -2); // take it from about a soldier's eye height above the middle of the room
  scene.updateMatrixWorld(true);
  // twice: the first picture has only the lights in it, the second adds the light bouncing off that
  scene.environment = null;
  const first = pmrem.fromScene(scene, 0.02, 0.5, 200);
  scene.environment = first.texture;
  const rt = pmrem.fromScene(scene, 0.02, 0.5, 200);
  first.dispose();
  scene.position.set(0, 0, 0);
  scene.updateMatrixWorld(true);
  scene.environment = was;
  hidden.forEach((c) => (c.visible = true));
  return (captured[key] = rt.texture);
}
let roomReady = false;
export function useRoomLight(ready = roomReady) {
  roomReady = ready;
  if (!ready) return;
  // the low setting skips the capture for night (it's a few hundred milliseconds on slow machines)
  scene.environment = tier().post || !night ? captureRoom() : captured[roomKey + ':day'] ?? studio;
  emit('envChanged');
}

/* ---------- post-processing ---------- */

/** Close-up lens: things much nearer or farther than what you're looking at go soft. */
const LensShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, near: { value: 0.025 }, far: { value: 260 },
    focus: { value: 10 }, amount: { value: 0.5 }, maxPx: { value: 6 }, px: { value: new THREE.Vector2() },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform float near, far, focus, amount, maxPx; uniform vec2 px; varying vec2 vUv;
    float dist(vec2 uv){ float z = texture2D(tDepth, uv).x * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
    float coc(float d){ return d < 0.7 ? 0. : clamp(abs(1. - focus / d) * amount, 0., 1.); }
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      float c0 = coc(dist(vUv));
      if (c0 * maxPx < 0.5) { gl_FragColor = base; return; }
      vec3 sum = base.rgb; float total = 1.;
      for (int i = 0; i < 22; i++) {
        float r = sqrt((float(i) + .5) / 22.);
        float a = float(i) * 2.39996;
        vec2 o = vec2(cos(a), sin(a)) * r * c0 * maxPx * px;
        float cs = coc(dist(vUv + o));
        float w = smoothstep(0., 1., cs * maxPx - r * c0 * maxPx + 1.); // sharp things in front don't smear
        sum += texture2D(tDiffuse, vUv + o).rgb * w; total += w;
      }
      gl_FragColor = vec4(sum / total, base.a);
    }`,
};

/** The film look: gentle contrast curve, warm highlights and cool shadows, lens fringe, grain, vignette. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, hurt: { value: 0 }, gray: { value: 0 }, time: { value: 0 }, grain: { value: 1 }, fringe: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float hurt, gray, time, grain, fringe; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 d = vUv - .5;
      vec2 shift = d * dot(d, d) * .012 * fringe;
      vec4 c = texture2D(tDiffuse, vUv);
      c.r = texture2D(tDiffuse, vUv - shift).r;
      c.b = texture2D(tDiffuse, vUv + shift).b;
      float l = dot(c.rgb, vec3(.299, .587, .114));
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3. - 2. * c.rgb), .22);             // a little contrast
      c.rgb += (vec3(1.03, 1., .95) - 1.) * smoothstep(.4, 1., l);           // warm highlights
      c.rgb += vec3(-.012, .0, .018) * (1. - smoothstep(0., .45, l));        // cool shadows
      c.rgb = mix(vec3(l), c.rgb, 1.08 - gray * .9);
      float v = smoothstep(.95, .3, length(d * vec2(1.15, 1.)));
      c.rgb *= mix(.7, 1., v);
      c.rgb += (hash(vUv * 1024. + fract(time) * 61.) - .5) * .035 * grain;
      c.rgb = mix(c.rgb, vec3(.7, .05, .03), hurt * (1. - v) * .8);
      gl_FragColor = c;
    }`,
};

let composer = null, grade = null, lens = null, ao = null, bloom = null;
let builtFor = null;

function setupPost(q) {
  composer?.dispose?.();
  const target = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  ao = lens = null;
  if (q.ao) {
    ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1.6, thickness: 1.2, scale: 1.15, samples: q.ao < 1 ? 12 : 16, distanceFallOff: 1, screenSpaceRadius: false });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 0.9;
    const setSize = ao.setSize.bind(ao);
    ao.setSize = (w, h) => setSize(Math.max(1, Math.round(w * q.ao)), Math.max(1, Math.round(h * q.ao)));
    // smoke, sparks and sunbeams aren't solid: leave them out of the occlusion pass
    const render = ao.render.bind(ao);
    ao.render = (...args) => {
      camera.layers.disable(FX_LAYER);
      render(...args);
      camera.layers.enable(FX_LAYER);
    };
    composer.addPass(ao);
    if (q.dof) {
      lens = new ShaderPass(LensShader);
      lens.uniforms.tDepth.value = ao.depthTexture;
      composer.addPass(lens);
    }
  }
  composer.addPass((bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.55, 1.05)));
  composer.addPass(new OutputPass());
  composer.addPass((grade = new ShaderPass(GradeShader)));
  builtFor = q;
}

export function applyQuality() {
  const q = tier();
  sun.castShadow = q.shadow > 0;
  plainMaterials(!!q.plain);
  if (q.shadow && sun.shadow.mapSize.x !== q.shadow) {
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  if (q.post && builtFor !== q) setupPost(q);
  emit('quality', q);
  resize();
}

/**
 * Potato: every material loses its clear coat, scuffs and bumps (each a whole extra lighting pass).
 * What it had is kept, so going back up restores it.
 */
let plain = false;
function plainMaterials(on) {
  plain = on;
  const seen = new Set();
  scene.traverse((o) => {
    for (const m of [o.material].flat()) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      if (on && !m.userData.full) {
        m.userData.full = { clearcoat: m.clearcoat, bumpMap: m.bumpMap, roughnessMap: m.roughnessMap };
        if (m.clearcoat) m.clearcoat = 0;
        m.bumpMap = m.roughnessMap = null;
        m.needsUpdate = true;
      } else if (!on && m.userData.full) {
        Object.assign(m, m.userData.full);
        delete m.userData.full;
        m.needsUpdate = true;
      }
    }
  });
}
// soldiers and guns made after the setting changed
on('matchStart', () => plain && setTimeout(() => plainMaterials(true), 0));
on('spawn', () => plain && plainMaterials(true));

export function resize() {
  const q = tier();
  renderer.setPixelRatio(q.ratio < 1 ? q.ratio : Math.min(devicePixelRatio, q.ratio));
  renderer.setSize(innerWidth, innerHeight);
  composer?.setPixelRatio(renderer.getPixelRatio());
  composer?.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

/** Where the lens is focused, in world units from the camera (set every frame by the view). */
export const lensFocus = { distance: 12, ads: 0 };

/** hurt and gray run from 0 to 1. */
export function renderFrame(hurt = 0, gray = 0) {
  const q = tier();
  if (q.post && composer) {
    grade.uniforms.hurt.value = hurt;
    grade.uniforms.gray.value = gray;
    grade.uniforms.time.value = performance.now() / 1000;
    grade.uniforms.grain.value = save.grain === false ? 0 : 1;
    if (lens) {
      const on = save.lens !== false;
      lens.enabled = on;
      const h = renderer.domElement.height;
      lens.uniforms.near.value = camera.near;
      lens.uniforms.far.value = camera.far;
      lens.uniforms.focus.value = lensFocus.distance;
      lens.uniforms.amount.value = 0.42 + lensFocus.ads * 0.25;
      lens.uniforms.maxPx.value = (h / 1080) * (q === QUALITY.ultra ? 7 : 6);
      lens.uniforms.px.value.set(1 / renderer.domElement.width, 1 / h);
    }
    composer.render();
  } else renderer.render(scene, camera);
}
