/**
 * Every texture is painted onto a canvas at startup. No image files.
 * Tiling textures are light gray patterns that get tinted; pictures (rug, posters, screens) are full color.
 */
import * as THREE from 'three';

const cache = {};
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function grain(x, w, h, base, amount) {
  const im = x.getImageData(0, 0, w, h);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = base + (rnd() - 0.5) * amount;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
    im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
}

const TILES = {
  plain: (x, w, h) => grain(x, w, h, 244, 8),
  // floorboards, grain along u
  floor: (x, w, h) => {
    // six boards per tile, each its own shade, with cathedral grain, the odd knot and a dark seam
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const y = (r * h) / rows,
        rh = h / rows,
        off = rnd() * w;
      for (const part of [0, 1]) {
        const g = 196 + rnd() * 44;
        x.fillStyle = `rgb(${g},${g - 6},${g - 14})`;
        x.fillRect(part ? off : 0, y, part ? w - off : off, rh);
      }
      for (let i = 0; i < 46; i++) {
        x.strokeStyle = `rgba(70,35,10,${0.04 + rnd() * 0.09})`;
        x.lineWidth = 0.5 + rnd() * 1.4;
        const yy = y + rnd() * rh,
          bend = (rnd() - 0.5) * 7;
        x.beginPath();
        x.moveTo(0, yy);
        x.bezierCurveTo(w * 0.3, yy + bend, w * 0.6, yy - bend, w, yy);
        x.stroke();
      }
      // cathedral arches and knots
      for (let i = 0; i < 3; i++) {
        const cx = rnd() * w, cy = y + rh / 2;
        for (let k = 1; k < 9; k++) {
          x.strokeStyle = `rgba(80,40,14,${0.05 + rnd() * 0.05})`;
          x.lineWidth = 1;
          x.beginPath();
          x.ellipse(cx, cy, 30 + k * 18, rh * 0.06 * k, 0, 0, Math.PI * 2);
          x.stroke();
        }
      }
      if (rnd() < 0.5) {
        const kx = rnd() * w, ky = y + rh * (0.3 + rnd() * 0.4);
        const g = x.createRadialGradient(kx, ky, 0, kx, ky, 7);
        g.addColorStop(0, 'rgba(60,28,8,.7)');
        g.addColorStop(1, 'rgba(60,28,8,0)');
        x.fillStyle = g;
        x.fillRect(kx - 10, ky - 10, 20, 20);
      }
      const edge = x.createLinearGradient(0, y, 0, y + rh);
      edge.addColorStop(0, 'rgba(40,18,6,.18)');
      edge.addColorStop(0.08, 'rgba(40,18,6,0)');
      edge.addColorStop(0.92, 'rgba(40,18,6,0)');
      edge.addColorStop(1, 'rgba(40,18,6,.18)');
      x.fillStyle = edge;
      x.fillRect(0, y, w, rh);
      x.fillStyle = 'rgba(30,14,4,.75)';
      x.fillRect(0, y, w, 2);
      x.fillRect(off, y, 2, rh);
    }
  },
  wood: (x, w, h) => {
    x.fillStyle = '#eee5da';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) {
      x.strokeStyle = `rgba(90,50,20,${0.03 + rnd() * 0.1})`;
      x.lineWidth = 0.5 + rnd() * 2.2;
      const y = rnd() * h,
        b = (rnd() - 0.5) * 16;
      x.beginPath();
      x.moveTo(0, y);
      x.bezierCurveTo(w * 0.3, y + b, w * 0.7, y - b, w, y);
      x.stroke();
    }
  },
  // interlocking foam play-mat tiles, two by two, each its own color with a letter pressed in
  foam: (x, w, h) => {
    const colors = ['#e2483a', '#2f7fd6', '#f2c230', '#3aa75a'];
    const n = 2, t = w / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        x.fillStyle = colors[(i + j * 2) % 4];
        x.fillRect(i * t, j * t, t, t);
        x.fillStyle = 'rgba(255,255,255,.18)';
        x.font = `700 ${t * 0.55}px Arial, sans-serif`;
        x.textAlign = 'center';
        x.textBaseline = 'middle';
        x.fillText('ABCD'[(i + j * 2) % 4], i * t + t / 2, j * t + t / 2);
        // the puzzle edge: a dark seam with tabs
        x.strokeStyle = 'rgba(0,0,0,.35)';
        x.lineWidth = 3;
        x.beginPath();
        for (let k = 0; k <= 4; k++) {
          const p = (k / 4) * t;
          x.lineTo(i * t + p, j * t + (k % 2 ? 10 : 0));
        }
        x.stroke();
        x.beginPath();
        for (let k = 0; k <= 4; k++) {
          const p = (k / 4) * t;
          x.lineTo(i * t + (k % 2 ? 10 : 0), j * t + p);
        }
        x.stroke();
      }
    // speckle: foam is full of tiny dimples
    for (let k = 0; k < 4000; k++) {
      x.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
      x.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  },
  cloth: (x, w, h) => {
    grain(x, w, h, 226, 26);
    x.fillStyle = 'rgba(0,0,0,.06)';
    for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h);
    for (let j = 0; j < h; j += 4) x.fillRect(0, j, w, 1);
  },
  plaid: (x, w, h) => {
    x.fillStyle = '#fff';
    x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(20,25,70,.5)';
    x.fillRect(0, h * 0.15, w, h * 0.22);
    x.fillRect(w * 0.15, 0, w * 0.22, h);
    x.fillStyle = 'rgba(10,10,40,.55)';
    x.fillRect(0, h * 0.7, w, h * 0.05);
    x.fillRect(w * 0.7, 0, w * 0.05, h);
    x.fillStyle = 'rgba(255,220,90,.8)';
    x.fillRect(0, h * 0.55, w, h * 0.03);
    x.fillRect(w * 0.55, 0, w * 0.03, h);
  },
  pages: (x, w, h) => {
    x.fillStyle = '#f6efdc';
    x.fillRect(0, 0, w, h);
    for (let j = 0; j < h; j += 3) {
      x.fillStyle = `rgba(90,70,40,${0.08 + rnd() * 0.16})`;
      x.fillRect(0, j, w, 1);
    }
  },
  wall: (x, w, h) => {
    // textured paint with a faint wallpaper stripe and a scatter of tiny stars
    grain(x, w, h, 240, 12);
    for (let i = 0; i < w; i += 64) {
      x.fillStyle = 'rgba(255,255,255,.07)';
      x.fillRect(i, 0, 22, h);
      x.fillStyle = 'rgba(0,0,0,.025)';
      x.fillRect(i + 22, 0, 2, h);
    }
    x.fillStyle = 'rgba(255,255,255,.22)';
    for (let i = 0; i < 26; i++) {
      const px = rnd() * w, py = rnd() * h, s = 3 + rnd() * 3;
      x.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5, r = k % 2 ? s * 0.45 : s;
        x.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
      }
      x.fill();
    }
  },
  // carpet fuzz, used as a bump map
  fibers: (x, w, h) => {
    grain(x, w, h, 128, 120);
    x.globalAlpha = 0.5;
    x.filter = 'blur(0.6px)';
    x.drawImage(x.canvas, 0, 0);
  },
};

export function getTexture(name) {
  if (cache[name]) return cache[name];
  const size = name === 'floor' || name === 'wall' ? 1024 : 512;
  const t = canvas(size, size, TILES[name]);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (cache[name] = t);
}

/* ---------- pictures ---------- */
const text = (x, s, px, py, size, color, font = 'Black Ops One, Impact') => {
  x.font = `${size}px ${font}, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillStyle = color;
  x.fillText(s, px, py);
};

/** The road rug every kid had: streets, houses, a pond and a race track. */
export const rugTexture = () =>
  canvas(1024, 1408, (x, w, h) => {
    x.fillStyle = '#4f9a4a';
    x.fillRect(0, 0, w, h);
    const road = (pts) => {
      x.lineJoin = x.lineCap = 'round';
      for (const [width, color, dash] of [[96, '#e9e2cf', []], [80, '#5a5f68', []], [5, '#f4e9b8', [26, 22]]]) {
        x.lineWidth = width;
        x.strokeStyle = color;
        x.setLineDash(dash);
        x.beginPath();
        pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
        x.stroke();
      }
      x.setLineDash([]);
    };
    x.fillStyle = '#4aa3d8';
    x.beginPath();
    x.ellipse(770, 330, 130, 90, 0.3, 0, 7);
    x.fill();
    x.fillStyle = '#7cc4ea';
    x.beginPath();
    x.ellipse(750, 315, 70, 40, 0.3, 0, 7);
    x.fill();
    road([[120, 120], [900, 120], [900, 620], [520, 620], [520, 1000], [900, 1000], [900, 1290], [120, 1290], [120, 120]]);
    road([[120, 620], [520, 620]]);
    road([[520, 120], [520, 620]]);
    road([[120, 1000], [520, 1000]]);
    const house = (a, b, c, roof) => {
      x.fillStyle = 'rgba(0,0,0,.2)';
      x.fillRect(a + 8, b + 8, 110, 90);
      x.fillStyle = c;
      x.fillRect(a, b, 110, 90);
      x.fillStyle = roof;
      x.fillRect(a, b, 110, 34);
      x.fillStyle = '#fff6c9';
      x.fillRect(a + 14, b + 46, 24, 24);
      x.fillRect(a + 72, b + 46, 24, 24);
    };
    house(220, 230, '#f0b93a', '#c94a34');
    house(220, 420, '#e8e1d0', '#3f6fb5');
    house(230, 750, '#e46a50', '#6b3a2b');
    house(650, 760, '#8fc1e8', '#39518c');
    house(230, 1090, '#f2e4b0', '#58803b');
    house(650, 1100, '#e7a0b4', '#8a3355');
    x.fillStyle = '#2f7436';
    for (const [a, b] of [[420, 260], [410, 480], [420, 860], [660, 240], [800, 480], [780, 880], [420, 1150], [800, 1180]]) {
      x.beginPath();
      x.arc(a, b, 26, 0, 7);
      x.fill();
    }
    x.strokeStyle = '#c23b2d';
    x.lineWidth = 26;
    x.strokeRect(13, 13, w - 26, h - 26);
    // carpet pile
    for (let i = 0; i < 26000; i++) {
      x.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.09)';
      x.fillRect(rnd() * w, rnd() * h, 3, 3);
    }
  });

export const PICTURES = {
  calendar: () =>
    canvas(256, 360, (x, w, h) => {
      x.fillStyle = '#fbf7ec';
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#2b6fd0';
      x.fillRect(0, 0, w, 150);
      // a race car on the picture half
      x.fillStyle = '#9fd3f5';
      x.fillRect(10, 10, w - 20, 130);
      x.fillStyle = '#3f8f3a';
      x.fillRect(10, 100, w - 20, 40);
      x.fillStyle = '#d32a22';
      x.beginPath();
      x.roundRect(60, 78, 140, 30, 10);
      x.fill();
      x.fillStyle = '#222';
      for (const cx of [90, 172]) { x.beginPath(); x.arc(cx, 110, 14, 0, 7); x.fill(); }
      text(x, 'DECEMBER 2003', w / 2, 172, 22, '#d32a22');
      x.fillStyle = '#333';
      x.font = '14px Arial, sans-serif';
      x.textAlign = 'center';
      for (let d = 1; d <= 31; d++) {
        const col = (d + 0) % 7, row = Math.floor((d + 0) / 7);
        x.fillText(String(d), 22 + col * 35, 205 + row * 30);
        if (d === 25) { x.strokeStyle = '#d32a22'; x.lineWidth = 3; x.beginPath(); x.arc(22 + col * 35, 200 + row * 30, 13, 0, 7); x.stroke(); }
      }
    }),
  // beige PC, running something important
  desktop: () =>
    canvas(512, 384, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2a7fd0');
      g.addColorStop(0.62, '#bfe3f7');
      g.addColorStop(0.63, '#5fae3c');
      g.addColorStop(1, '#2f7a24');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
      x.fillStyle = '#e8e4d6';
      x.fillRect(120, 70, 290, 200);
      x.fillStyle = '#1c4fa8';
      x.fillRect(120, 70, 290, 26);
      text(x, 'homework_FINAL2', 235, 84, 15, '#fff', 'Tahoma');
      x.fillStyle = '#fff';
      x.fillRect(130, 104, 270, 156);
      text(x, 'my report on', 265, 150, 22, '#222', 'Tahoma');
      text(x, 'ARMY MEN', 265, 190, 34, '#2c6e2a');
      x.fillStyle = '#1c4fa8';
      x.fillRect(0, h - 30, w, 30);
      x.fillStyle = '#3c9a3a';
      x.fillRect(0, h - 30, 84, 30);
      text(x, 'begin', 42, h - 15, 17, '#fff', 'Tahoma');
      text(x, '3:47 PM', w - 44, h - 15, 14, '#fff', 'Tahoma');
    }),
  // the TV, paused mid game
  tv: () =>
    canvas(512, 384, (x, w, h) => {
      x.fillStyle = '#231a52';
      x.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        x.fillStyle = '#fff';
        x.fillRect((rnd() * w) & ~3, (rnd() * h * 0.6) & ~3, 4, 4);
      }
      x.fillStyle = '#e8632c';
      for (let i = 0; i < 16; i++) x.fillRect(i * 32, h - 64 - ((i * 37) % 5) * 16, 30, 200);
      x.fillStyle = '#5be07a';
      x.fillRect(150, 210, 32, 40);
      x.fillRect(142, 226, 48, 12);
      text(x, 'PAUSED', w / 2, 110, 56, '#ffe04a');
      text(x, 'P1 004200   x3', w / 2, 30, 24, '#fff', 'monospace');
      x.fillStyle = 'rgba(0,0,0,.22)';
      for (let j = 0; j < h; j += 4) x.fillRect(0, j, w, 2);
    }),
  posterSkate: () =>
    canvas(512, 700, (x, w, h) => {
      x.fillStyle = '#f2c11d';
      x.fillRect(0, 0, w, h);
      x.save();
      x.translate(w / 2, h / 2);
      x.rotate(-0.3);
      x.fillStyle = '#e23a2a';
      x.fillRect(-500, -70, 1000, 140);
      x.fillStyle = '#181818';
      x.fillRect(-500, 76, 1000, 14);
      text(x, 'SHRED', 0, 4, 130, '#fff');
      x.restore();
      text(x, 'SUMMER 2003', w / 2, 80, 48, '#181818');
      text(x, 'HALF PIPE OR NOTHING', w / 2, h - 60, 32, '#181818');
    }),
  posterSpace: () =>
    canvas(512, 700, (x, w, h) => {
      x.fillStyle = '#13204a';
      x.fillRect(0, 0, w, h);
      for (let i = 0; i < 130; i++) {
        x.fillStyle = `rgba(255,255,255,${rnd()})`;
        x.fillRect(rnd() * w, rnd() * h, 3, 3);
      }
      x.fillStyle = '#e88a3c';
      x.beginPath();
      x.arc(330, 250, 120, 0, 7);
      x.fill();
      x.strokeStyle = '#f5d9a0';
      x.lineWidth = 16;
      x.beginPath();
      x.ellipse(330, 250, 210, 46, -0.35, 0, 7);
      x.stroke();
      x.fillStyle = '#e8ecf2';
      x.beginPath();
      x.moveTo(150, 330);
      x.quadraticCurveTo(200, 420, 190, 540);
      x.lineTo(110, 540);
      x.quadraticCurveTo(100, 420, 150, 330);
      x.fill();
      x.fillStyle = '#e23a2a';
      x.fillRect(90, 500, 24, 60);
      x.fillRect(186, 500, 24, 60);
      text(x, 'BLAST OFF!', w / 2, 640, 64, '#ffd84a');
    }),
  drawing: () =>
    canvas(512, 384, (x, w, h) => {
      x.fillStyle = '#fbfaf4';
      x.fillRect(0, 0, w, h);
      x.lineWidth = 7;
      x.lineCap = 'round';
      const man = (a, c) => {
        x.strokeStyle = c;
        x.beginPath();
        x.arc(a, 150, 24, 0, 7);
        x.moveTo(a, 175);
        x.lineTo(a, 260);
        x.lineTo(a - 26, 320);
        x.moveTo(a, 260);
        x.lineTo(a + 26, 320);
        x.moveTo(a - 34, 210);
        x.lineTo(a + 60, 200);
        x.stroke();
      };
      man(110, '#3c8f35');
      man(230, '#3c8f35');
      man(400, '#b98a44');
      text(x, 'my army', w / 2, 60, 48, '#d33a2a', 'Comic Sans MS');
    }),
  ruler: () =>
    canvas(1024, 256, (x, w, h) => {
      x.fillStyle = '#f0c93f';
      x.fillRect(0, 0, w, h);
      for (let i = 0; i <= 96; i++) {
        x.fillStyle = '#2a2213';
        x.fillRect((i * w) / 96, 0, 3, i % 8 ? (i % 4 ? 34 : 56) : 84);
        if (i % 8 === 0 && i) text(x, String(i / 8), (i * w) / 96 - 26, 120, 52, '#2a2213', 'Arial');
      }
    }),
  handheld: () =>
    canvas(256, 256, (x) => {
      x.fillStyle = '#a9bd3a';
      x.fillRect(0, 0, 256, 256);
      x.fillStyle = '#33461a';
      for (let i = 0; i < 9; i++) x.fillRect(24 + i * 22, 200 - ((i * 53) % 90), 18, 80);
      text(x, 'LOW BATT', 128, 60, 34, '#33461a', 'monospace');
    }),
  sky: () =>
    canvas(64, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#8fc6ee');
      g.addColorStop(0.6, '#ffeccb');
      g.addColorStop(1, '#ffd08a');
      x.fillStyle = g;
      x.fillRect(0, 0, w, h);
    }),
  letter: (s, color) =>
    canvas(128, 128, (x) => {
      x.fillStyle = '#f3dfb8';
      x.fillRect(0, 0, 128, 128);
      x.strokeStyle = color;
      x.lineWidth = 14;
      x.strokeRect(9, 9, 110, 110);
      text(x, s, 64, 69, 84, color);
    }),
  label: (s, bg, fg) =>
    canvas(512, 256, (x, w, h) => {
      x.fillStyle = bg;
      x.fillRect(0, 0, w, h);
      x.strokeStyle = fg;
      x.lineWidth = 10;
      x.strokeRect(16, 16, w - 32, h - 32);
      text(x, s, w / 2, h / 2, Math.min(110, (820 / s.length) | 0), fg);
    }),
};
