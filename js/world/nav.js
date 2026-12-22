/**
 * Bot navigation. At startup the room is sampled on a 1-unit grid: every surface a soldier fits on becomes a
 * node, linked to its neighbors by walking, climbing or dropping. New maps get this for free.
 */
import { V3 } from '../core/util.js';
import { colliders, footprintDistance, isClear, ROOM, STEP } from './collision.js';

const W = ROOM.x * 2,
  D = ROOM.z * 2;
const MAX_CLIMB = 2.1;
export const nodes = []; // { id, x, y, z, links: [[node, cost], ...] }
let columns = [];

export function buildNav() {
  nodes.length = 0;
  columns = Array.from({ length: W * D }, () => []);
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++) {
      const x = i - ROOM.x + 0.5,
        z = j - ROOM.z + 0.5;
      const near = colliders.filter((c) => footprintDistance(c, x, z) === 0);
      const tops = [0, ...near.map((c) => c.y1)].sort((a, b) => a - b);
      let last = -1;
      for (const y of tops) {
        if (y - last < 0.1 || y > 13) continue;
        if (!isClear(x, y + STEP, z, 0.42, 1.8 - STEP)) continue;
        last = y;
        const node = { id: nodes.length, x, y, z, links: [] };
        nodes.push(node);
        columns[j * W + i].push(node);
      }
    }

  const at = (i, j) => (i < 0 || j < 0 || i >= W || j >= D ? [] : columns[j * W + i]);
  for (let j = 0; j < D; j++)
    for (let i = 0; i < W; i++)
      for (const a of at(i, j)) {
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
          for (const b of at(i + di, j + dj)) {
            const dy = b.y - a.y;
            if (Math.abs(dy) <= STEP) a.links.push([b, 1]);
            else if (dy > 0 && dy <= MAX_CLIMB) {
              if (isClear(a.x, a.y + STEP, a.z, 0.3, dy + 1.2)) a.links.push([b, 3 + dy * 1.5]);
            } else if (dy < 0 && dy > -11) {
              if (isClear(b.x, b.y + STEP, b.z, 0.35, 1.2 - dy)) a.links.push([b, 2 - dy * 0.3]);
            }
          }
        for (const [di, dj] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          const level = (n) => Math.abs(n.y - a.y) <= STEP;
          if (!at(i + di, j).some(level) || !at(i, j + dj).some(level)) continue;
          for (const b of at(i + di, j + dj)) if (level(b)) a.links.push([b, 1.42]);
        }
      }
  keepMainland();
}

/** Forget nodes that can't be reached from the middle of the floor and back, so bots never get stranded. */
function keepMainland() {
  const flood = (next) => {
    const start = nearestNode(new V3(0, 0, 12));
    const seen = new Set([start]);
    const queue = [start];
    while (queue.length) for (const n of next(queue.pop())) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    return seen;
  };
  const back = nodes.map(() => []);
  for (const a of nodes) for (const [b] of a.links) back[b.id].push(a);
  const out = flood((n) => n.links.map((l) => l[0])),
    home = flood((n) => back[n.id]);
  const ok = (n) => out.has(n) && home.has(n);
  for (const n of nodes) n.links = n.links.filter(([b]) => ok(b));
  columns = columns.map((col) => col.filter(ok));
  const kept = nodes.filter(ok);
  nodes.length = 0;
  kept.forEach((n, i) => { n.id = i; nodes.push(n); });
}

/** Each map keeps its own graph; these swap it in and out. */
export const saveNav = () => ({ list: [...nodes], columns });
export function loadNav(s) {
  nodes.length = 0;
  nodes.push(...s.list);
  columns = s.columns;
}

export function nearestNode(p) {
  const ci = Math.floor(p.x + ROOM.x),
    cj = Math.floor(p.z + ROOM.z);
  let best = null,
    bd = Infinity;
  for (let r = 0; r < 8 && !best; r++)
    for (let j = cj - r; j <= cj + r; j++)
      for (let i = ci - r; i <= ci + r; i++) {
        if (i < 0 || j < 0 || i >= W || j >= D) continue;
        for (const n of columns[j * W + i]) {
          const dy = n.y - p.y;
          const d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(dy) * (dy > STEP ? 5 : 2);
          if (d < bd) { bd = d; best = n; }
        }
      }
  return best;
}

/** A* from one node to another. Returns a list of nodes, or null. */
export function findPath(start, goal) {
  if (!start || !goal) return null;
  const N = nodes.length;
  const g = new Float32Array(N).fill(Infinity),
    from = new Int32Array(N).fill(-1),
    done = new Uint8Array(N);
  const guess = (n) => Math.hypot(n.x - goal.x, n.z - goal.z) + Math.abs(n.y - goal.y) * 0.5;
  const heap = [[guess(start), start]];
  g[start.id] = 0;
  while (heap.length) {
    // pop the smallest
    const top = heap[0],
      end = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= end[0]) break;
        heap[i] = heap[k];
        i = k;
      }
      heap[i] = end;
    }
    const n = top[1];
    if (done[n.id]) continue;
    done[n.id] = 1;
    if (n === goal) {
      const path = [];
      for (let id = goal.id; id !== -1; id = from[id]) path.push(nodes[id]);
      return path.reverse();
    }
    for (const [m, cost] of n.links) {
      const c = g[n.id] + cost;
      if (c >= g[m.id]) continue;
      g[m.id] = c;
      from[m.id] = n.id;
      const item = [c + guess(m), m];
      let i = heap.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= item[0]) break;
        heap[i] = heap[up];
        i = up;
      }
      heap[i] = item;
    }
  }
  return null;
}
