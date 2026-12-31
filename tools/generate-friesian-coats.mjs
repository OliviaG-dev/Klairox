/**
 * Recolors the Friesian black cutout into the other coats.
 * Mane, tail and feathering stay dark on bay and bay-brun.
 *
 *   node tools/generate-friesian-coats.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'plugins/horse/layers/coat-friesian/black.png');
const OUT_DIR = path.join(ROOT, 'plugins/horse/layers/coat-friesian');
const PUBLIC_DIR = path.join(
  ROOT,
  'apps/editor/public/plugins/horse/layers/coat-friesian',
);

function lum(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function uhash(x, y) {
  let n = Math.imul(x ^ Math.imul(y, 374761), 1274126177);
  n = Math.imul(n ^ (n >>> 16), 668265263);
  return ((n ^ (n >>> 15)) >>> 0) / 4294967295;
}

function lift(l) {
  return Math.max(0, Math.min(1, (l - 4) / 78));
}

function isHoof(x, y, l) {
  return y > 959 && l > 40;
}

function hairWeight(x, y) {
  let mane = 0;
  if (y > 27 && y < 415 && x > 560 && x < 758) {
    const across = smoothstep(560, 600, x) * (1 - smoothstep(689, 758, x));
    const down = 1 - smoothstep(335, 415, y);
    mane = across * down;
  }
  if (y > 29 && y < 105 && x > 714 && x < 796) {
    const fx = smoothstep(714, 737, x) * (1 - smoothstep(773, 796, x));
    const fy = smoothstep(29, 48, y) * (1 - smoothstep(82, 105, y));
    mane = Math.max(mane, fx * fy);
  }
  const tail = (1 - smoothstep(213, 293, x)) * smoothstep(335, 426, y);
  const feather = smoothstep(845, 925, y);
  return Math.max(mane, tail, feather);
}

function paintBay(r, g, b, x, y, darkPoints) {
  const l = lum(r, g, b);
  if (isHoof(x, y, l)) return [r, g, b];
  const t = Math.pow(lift(l), 0.82);
  const body = [mix(42, 168, t), mix(22, 92, t), mix(12, 48, t)];
  const points = [mix(8, 38, t), mix(8, 34, t), mix(10, 36, t)];
  const hair = darkPoints ? hairWeight(x, y) : 0;
  return [
    clampByte(mix(body[0], points[0], hair)),
    clampByte(mix(body[1], points[1], hair)),
    clampByte(mix(body[2], points[2], hair)),
  ];
}

const paints = {
  bay: (r, g, b, x, y) => paintBay(r, g, b, x, y, true),
  'bay-brun': (r, g, b, x, y) => {
    const [br, bg, bb] = paintBay(r, g, b, x, y, true);
    return [clampByte(br * 0.62), clampByte(bg * 0.52), clampByte(bb * 0.48)];
  },
  chestnut: (r, g, b, x, y) => {
    const l = lum(r, g, b);
    if (isHoof(x, y, l)) return [120, 72, 42];
    const t = Math.pow(lift(l), 0.8);
    return [
      clampByte(mix(78, 214, t)),
      clampByte(mix(36, 118, t)),
      clampByte(mix(16, 58, t)),
    ];
  },
  grey: (r, g, b, x, y) => {
    const l = lum(r, g, b);
    if (isHoof(x, y, l)) return [r, g, b];
    const t = Math.pow(lift(l), 0.75);
    const hair = hairWeight(x, y);
    const body = mix(118, 236, t);
    const mane = mix(92, 210, t);
    const tone = mix(body, mane, hair * 0.55);
    return [clampByte(tone), clampByte(tone + 1), clampByte(tone + 3)];
  },
  roan: (r, g, b, x, y) => {
    const l = lum(r, g, b);
    if (isHoof(x, y, l)) return [r, g, b];
    const [br, bg, bb] = paintBay(r, g, b, x, y, true);
    if (hairWeight(x, y) > 0.55) return [br, bg, bb];
    const fine = uhash(x, y);
    const patch = uhash(x >> 2, y >> 2);
    if (fine > 0.84 && patch > 0.42) {
      const amount = 0.38 + (fine - 0.84) * 1.6;
      return [
        clampByte(mix(br, 236, amount)),
        clampByte(mix(bg, 226, amount)),
        clampByte(mix(bb, 214, amount)),
      ];
    }
    return [br, bg, bb];
  },
};

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({
  resolveWithObject: true,
});
const width = info.width;
const height = info.height;

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

for (const [name, paint] of Object.entries(paints)) {
  const out = Buffer.alloc(data.length);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const a = data[i + 3];
    out[i + 3] = a;
    if (a < 8) continue;
    const x = p % width;
    const y = Math.floor(p / width);
    const rgb = paint(data[i], data[i + 1], data[i + 2], x, y);
    out[i] = rgb[0];
    out[i + 1] = rgb[1];
    out[i + 2] = rgb[2];
  }
  const file = path.join(OUT_DIR, `${name}.png`);
  await sharp(out, { raw: { width, height, channels: 4 } })
    .png()
    .toFile(file);
  fs.copyFileSync(file, path.join(PUBLIC_DIR, `${name}.png`));
  console.log('wrote', name);
}

fs.copyFileSync(SRC, path.join(PUBLIC_DIR, 'black.png'));
console.log('wrote black');
