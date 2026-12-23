/**
 * Small helpers shared by everything, plus a tiny event bus.
 *
 * Gameplay code never touches the HUD directly. It calls emit('kill', {...}) and the HUD listens with on().
 * Online play can hook into the same events later.
 */
import * as THREE from 'three';

export const V3 = THREE.Vector3;
export const $ = (id) => document.getElementById(id);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (list) => list[Math.floor(Math.random() * list.length)];
/** Frame-rate independent smoothing factor. */
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Shortest signed difference between two angles. */
export const angleDiff = (a, b) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Direction vector for a yaw/pitch (yaw 0 looks down -Z, like a three.js camera). */
export const dirFrom = (yaw, pitch, out = new V3()) =>
  out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

export const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const listeners = {};
export const on = (name, fn) => (listeners[name] ??= []).push(fn);
export const emit = (name, data) => listeners[name]?.forEach((fn) => fn(data));
