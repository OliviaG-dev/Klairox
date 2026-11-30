/**
 * "Noël" overlays for the Selle Français silhouette. Each one is its own
 * optional layer in plugin.json, so they can all be enabled together:
 *  - stars: gold stars of different sizes scattered over the mane and the
 *    tail. Positions are picked on the black hair of the bay coat
 *    (left-facing profile, 1024 canvas shared by all Selle Français coats),
 *    so every star sits fully inside the mane or tail.
 *  - snowflakes: three white flakes on the croup, written in flat pie white;
 *    the renderer shades them from the coat, like a pie patch.
 *  - bow: ribbon, bow and bell around the neck, placed from
 *    tools/assets/selle-francais-christmas-bow.png.
 *
 *   node tools/generate-selle-francais-christmas.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 1024;
const MANE_SOURCE = 'plugins/horse/layers/coat-selle-francais/bay.png';
const PREVIEW_COAT = 'plugins/horse/layers/coat-selle-francais/bay-brun.png';
const CHRISTMAS_LAYER = 'christmas-selle-francais';
const STARS_OPTION_ID = 'stars';
const SNOWFLAKES_OPTION_ID = 'snowflakes';
const BOW_OPTION_ID = 'bow';
/** Cut-out ribbon, bow and bell, authored on the 1024 Selle Français canvas. */
const BOW_SOURCE = 'tools/assets/selle-francais-christmas-bow.png';
/** Top-left corner of the cut-out on the canvas (neck, behind the mane). */
const BOW_POSITION = { left: 222, top: 279 };
const LAYER_ROOTS = [
  'plugins/horse/layers',
  'apps/editor/public/plugins/horse/layers',
];
/** Pie clay white: the renderer shades it from the coat underneath. */
const CLAY_WHITE = [212, 207, 200];

/** Search box for the mane, behind the ears and above the withers. */
const MANE_BOX = { x0: 214, x1: 520, y0: 120, y1: 400 };
/**
 * Search box for the tail, from the dock down to the hocks. It starts right
 * of the rump and stops above the hind legs, which are also black.
 */
const TAIL_BOX = { x0: 836, x1: 935, y0: 410, y1: 640 };
/** First tail stars, in the upper half of the tail. */
const TAIL_STAR_SIZES = [10, 8.5, 7, 6, 5, 4.5];
/** Seed offset so the tail draw is independent from the mane one. */
const TAIL_SEED = 9000;
/** Second pass: more stars along the whole length of the tail. */
const TAIL_FULL_BOX = { x0: 836, x1: 940, y0: 410, y1: 872 };
const TAIL_MORE_STAR_SIZES = [
  9, 8.5, 8, 7.5, 7, 6.5, 6, 6, 5.5, 5.5, 5, 5, 4.5, 4.5, 4, 4,
];
const TAIL_MORE_SEED = 14000;
/** Third pass: the middle of the tail, which the random draw left sparse. */
const TAIL_MIDDLE_BOX = { x0: 840, x1: 930, y0: 540, y1: 740 };
const TAIL_MIDDLE_STAR_SIZES = [13, 10, 8, 7, 6, 5, 4.5, 4, 3.5, 3];
const TAIL_MIDDLE_SEED = 21000;
/** Last pass: a few big and a few tiny stars over the whole tail. */
const TAIL_DIVERSE_STAR_SIZES = [14, 12, 11, 3.5, 3.5, 3, 3, 3];
const TAIL_DIVERSE_SEED = 31000;
/** The tail is split into this many bands; each keeps at most 2 stars. */
const TAIL_BANDS = 10;
/** White snowflake marking on the croup (centre, size and tilt). */
/** Three flakes of different sizes, low on the croup towards the tail. */
const SNOWFLAKES = [
  { cx: 772, cy: 446, radius: 36, rotation: -82 },
  { cx: 803, cy: 512, radius: 27, rotation: -68 },
  { cx: 748, cy: 536, radius: 22, rotation: -90 },
];
const SNOWFLAKE_REFERENCE_RADIUS = 54;
const SNOWFLAKE_MIN_SCALE = 0.55;
const SNOWFLAKE_STEM_WIDTH = 2.4;
const SNOWFLAKE_BRANCH_WIDTH = 1.8;
const SNOWFLAKE_HUB_RADIUS = 6;
/**
 * Left edge of the tail as [y, x] points. The hind leg is black as well and
 * hangs in front of the lower tail, so hair left of this line is ignored.
 */
const TAIL_INNER_EDGE = [
  [410, 836],
  [640, 842],
  [700, 852],
  [800, 862],
  [872, 876],
];
/** Mane hair is near black; the bay neck and head are clearly brighter. */
const MANE_MAX_LUMA = 34;
/** Glossy strands are lighter but stay grey, unlike the reddish neck. */
const MANE_MAX_SHEEN_LUMA = 62;
const MANE_MAX_CHROMA = 26;
/**
 * The dark shading of the neck also passes the luma test, so a star must sit
 * within this depth under the crest silhouette, where the hair really hangs.
 */
const MANE_DEPTH = 90;
/** Mask values: 0 = not hair, 1 = mane hair, 2 = outside the silhouette. */
const HAIR = 1;
const OUTSIDE = 2;
/** Fraction of the ring around a star that must be mane hair. */
const MIN_HAIR_DENSITY = 0.9;
/** Star outer radii, placed largest first so big ones find room. */
const STAR_SIZES = [
  20, 18, 16, 14, 13, 12, 11, 10, 9, 9, 8, 8, 7, 7, 6, 6, 6, 5, 5, 5, 4.5, 4.5,
  4, 4,
];
const SPACING = 1.3;
/**
 * Inner edge of the mane next to the neck skin, as [y, x] points. Dark neck
 * shading can pass the hair test, so a star left of this line is dropped.
 */
const MANE_INNER_EDGE = [
  [150, 235],
  [195, 255],
  [232, 277],
  [300, 310],
];
const MAX_ATTEMPTS = 4000;

const r1 = (v) => Math.round(v * 10) / 10;

/** Deterministic pseudo-random in [0, 1). */
function rand(n) {
  let h = Math.imul(n + 1, 374761393);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Marks hair pixels inside a box of the bay coat. `depth` limits how far
 * under the top silhouette of each column hair is looked for.
 */
async function loadHairMask(box, depth) {
  const { data, info } = await sharp(path.join(ROOT, MANE_SOURCE))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(info.width * info.height);
  for (let x = box.x0; x <= box.x1; x++) {
    let crest = -1;
    for (let y = box.y0; y <= box.y1; y++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3] <= 200) {
        mask[y * info.width + x] = OUTSIDE;
        continue;
      }
      if (crest < 0) {
        crest = y;
      }
      if (y > crest + depth) {
        continue;
      }
      const luma =
        0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      const chroma =
        Math.max(data[i], data[i + 1], data[i + 2]) -
        Math.min(data[i], data[i + 1], data[i + 2]);
      if (
        luma < MANE_MAX_LUMA ||
        (luma < MANE_MAX_SHEEN_LUMA && chroma < MANE_MAX_CHROMA)
      ) {
        mask[y * info.width + x] = HAIR;
      }
    }
  }
  return { mask, width: info.width };
}

/**
 * True when a star of the given radius sits fully on mane hair: its own disc
 * must be all hair, and the ring around it mostly hair. Pixels outside the
 * silhouette do not count against it, so stars may reach the crest edge.
 */
function fitsInMane({ mask, width }, cx, cy, radius) {
  const core = radius * 1.1;
  const reach = Math.ceil(radius * 1.6);
  let hair = 0;
  let total = 0;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const dist = Math.hypot(dx, dy);
      if (dist > reach) {
        continue;
      }
      const value = mask[Math.round(cy + dy) * width + Math.round(cx + dx)];
      if (dist <= core && value !== HAIR) {
        return false;
      }
      if (value === OUTSIDE) {
        continue;
      }
      total++;
      hair += value;
    }
  }
  return total > 0 && hair / total >= MIN_HAIR_DENSITY;
}

/**
 * Scatters stars of the given sizes over the hair of one box. Stars from
 * `existing` are kept (not returned) but still block their surroundings.
 */
function placeStars(hairMask, box, sizes, seedStart, existing = []) {
  const stars = [];
  let seed = seedStart;
  for (const outer of sizes) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const cx = box.x0 + rand(seed++) * (box.x1 - box.x0);
      const cy = box.y0 + rand(seed++) * (box.y1 - box.y0);
      const clear = [...existing, ...stars].every(
        (s) => Math.hypot(s.cx - cx, s.cy - cy) > (s.outer + outer) * SPACING,
      );
      if (clear && fitsInMane(hairMask, cx, cy, outer * 1.15)) {
        stars.push({
          cx,
          cy,
          outer,
          inner: outer * 0.44,
          rotation: -25 + rand(seed++) * 50,
        });
        break;
      }
    }
  }
  return stars;
}

const DEFS = `
<defs>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#ffe9a0" stop-opacity="0.6"/>
    <stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/>
  </radialGradient>
  <filter id="shadow" x="-40%" y="-40%" width="180%" height="180%">
    <feDropShadow dx="1" dy="2" stdDeviation="1.6" flood-color="#000" flood-opacity="0.5"/>
  </filter>
</defs>`;

function starPoints({ cx, cy, outer, inner, rotation }) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = ((i * 36 - 90 + rotation) * Math.PI) / 180;
    const r = i % 2 === 0 ? outer : inner;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function star(spec) {
  const { cx, cy, outer } = spec;
  const pts = starPoints(spec);
  const facets = pts
    .map((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const fill = i % 2 === 0 ? '#ffe27a' : '#d89a14';
      return `<path d="M ${r1(cx)} ${r1(cy)} L ${r1(p[0])} ${r1(p[1])} L ${r1(q[0])} ${r1(q[1])} Z" fill="${fill}"/>`;
    })
    .join('');
  const outline = pts.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
  const stroke = outer > 10 ? 2 : 1;
  return `
  <circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(outer * 1.5)}" fill="url(#glow)"/>
  <g filter="url(#shadow)">
    <polygon points="${outline}" fill="#b07a0c" stroke="#8a5a0a" stroke-width="${stroke}" stroke-linejoin="round"/>
    ${facets}
    <polygon points="${outline}" fill="none" stroke="#fff1a8" stroke-opacity="0.8" stroke-width="${outer > 10 ? 1.2 : 0.7}" stroke-linejoin="round"/>
    ${outer > 9 ? `<circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(outer * 0.14)}" fill="#fff6c8"/>` : ''}
  </g>`;
}

/** X of a [y, x] polyline at the given y (clamped at both ends). */
function edgeX(points, y) {
  const first = points[0];
  const last = points[points.length - 1];
  if (y <= first[0]) {
    return first[1];
  }
  if (y >= last[0]) {
    return last[1];
  }
  for (let i = 1; i < points.length; i++) {
    const [y1, x1] = points[i];
    if (y <= y1) {
      const [y0, x0] = points[i - 1];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
  }
  return last[1];
}

/** Turns hair left of an edge line into "not hair" so no star lands there. */
function clipLeftOf({ mask, width }, box, edge) {
  for (let y = box.y0; y <= box.y1; y++) {
    const limit = edgeX(edge, y);
    for (let x = box.x0; x < limit; x++) {
      if (mask[y * width + x] === HAIR) {
        mask[y * width + x] = 0;
      }
    }
  }
}

/**
 * Thins the tail stars to the leftmost and the rightmost of each band along
 * its length. The tail stays evenly covered and the stars zigzag across its
 * width instead of lining up along one side.
 */
function thinAlongLength(tailStars, box) {
  const bandHeight = (box.y1 - box.y0) / TAIL_BANDS;
  const kept = [];
  for (let band = 0; band < TAIL_BANDS; band++) {
    const top = box.y0 + band * bandHeight;
    const inBand = tailStars
      .filter((s) => s.cy >= top && s.cy < top + bandHeight)
      .sort((a, b) => a.cx - b.cx);
    if (inBand.length === 0) {
      continue;
    }
    kept.push(inBand[0]);
    if (inBand.length > 1) {
      kept.push(inBand[inBand.length - 1]);
    }
  }
  return kept;
}

const maneMask = await loadHairMask(MANE_BOX, MANE_DEPTH);
const tailMask = await loadHairMask(TAIL_BOX, Infinity);
const tailFullMask = await loadHairMask(TAIL_FULL_BOX, Infinity);
clipLeftOf(tailFullMask, TAIL_FULL_BOX, TAIL_INNER_EDGE);

const maneStars = placeStars(maneMask, MANE_BOX, STAR_SIZES, 1).filter(
  (star) => star.cx - star.outer * 1.2 > edgeX(MANE_INNER_EDGE, star.cy),
);
const tailTopStars = placeStars(tailMask, TAIL_BOX, TAIL_STAR_SIZES, TAIL_SEED);
const tailMoreStars = placeStars(
  tailFullMask,
  TAIL_FULL_BOX,
  TAIL_MORE_STAR_SIZES,
  TAIL_MORE_SEED,
  tailTopStars,
);
const tailMiddleStars = placeStars(
  tailFullMask,
  TAIL_MIDDLE_BOX,
  TAIL_MIDDLE_STAR_SIZES,
  TAIL_MIDDLE_SEED,
  [...tailTopStars, ...tailMoreStars],
);
const tailDiverseStars = placeStars(
  tailFullMask,
  TAIL_FULL_BOX,
  TAIL_DIVERSE_STAR_SIZES,
  TAIL_DIVERSE_SEED,
  [...tailTopStars, ...tailMoreStars, ...tailMiddleStars],
);
const tailStars = thinAlongLength(
  [...tailTopStars, ...tailMoreStars, ...tailMiddleStars, ...tailDiverseStars],
  TAIL_FULL_BOX,
);
const stars = [...maneStars, ...tailStars];

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function valueNoise(x, y) {
  const hash = (ix, iy) =>
    rand(Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const sx = (x - x0) * (x - x0) * (3 - 2 * (x - x0));
  const sy = (y - y0) * (y - y0) * (3 - 2 * (y - y0));
  const a = hash(x0, y0);
  const b = hash(x0 + 1, y0);
  const c = hash(x0, y0 + 1);
  const d = hash(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y) {
  return (
    valueNoise(x, y) * 0.6 +
    valueNoise(x * 2.3, y * 2.3) * 0.28 +
    valueNoise(x * 5.1, y * 5.1) * 0.12
  );
}

/** Line segments [x0, y0, x1, y1, halfWidth] of a six-armed snowflake. */
function snowflakeSegments({ cx, cy, radius, rotation }, scale) {
  const stemWidth = SNOWFLAKE_STEM_WIDTH * scale;
  const branchWidth = SNOWFLAKE_BRANCH_WIDTH * scale;
  const segments = [];
  /** A side branch leaving the stem at `from`, pointing along `direction`. */
  const branch = (stem, direction, from, length, width) => {
    const bx = cx + Math.cos(stem) * from;
    const by = cy + Math.sin(stem) * from;
    segments.push([
      bx,
      by,
      bx + Math.cos(direction) * length,
      by + Math.sin(direction) * length,
      width,
    ]);
  };
  for (let k = 0; k < 6; k++) {
    const angle = ((rotation + k * 60) * Math.PI) / 180;
    const spread = (Math.PI * 55) / 180;
    segments.push([
      cx,
      cy,
      cx + Math.cos(angle) * radius,
      cy + Math.sin(angle) * radius,
      stemWidth,
    ]);
    for (const side of [-1, 1]) {
      const direction = angle + side * spread;
      branch(angle, direction, radius * 0.4, radius * 0.34, branchWidth);
      branch(angle, direction, radius * 0.68, radius * 0.24, branchWidth);
      branch(angle, direction, radius * 0.9, radius * 0.11, branchWidth * 0.85);
    }
  }
  return segments;
}

function distanceToSegment(px, py, [x0, y0, x1, y1]) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const t = clamp(((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t));
}

/**
 * Raw RGBA layer holding the snowflake. It is white hair: edges are broken up
 * by noise and the tone follows the light of the bay coat underneath.
 */
async function snowflakeLayer() {
  const { data: coat, info } = await sharp(path.join(ROOT, MANE_SOURCE))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (const flake of SNOWFLAKES) {
    paintSnowflake(flake, coat, out, info.width);
  }
  return { data: out, width: info.width, height: info.height };
}

/** Draws one flake into `out`, skipping pixels outside the horse silhouette. */
function paintSnowflake(flake, coat, out, width) {
  const scale = clamp(
    flake.radius / SNOWFLAKE_REFERENCE_RADIUS,
    SNOWFLAKE_MIN_SCALE,
    1,
  );
  const segments = snowflakeSegments(flake, scale);
  const hubRadius = SNOWFLAKE_HUB_RADIUS * scale;
  const reach = flake.radius + 12;
  for (let y = Math.floor(flake.cy - reach); y <= flake.cy + reach; y++) {
    for (let x = Math.floor(flake.cx - reach); x <= flake.cx + reach; x++) {
      const i = (y * width + x) * 4;
      if (coat[i + 3] < 200) {
        continue;
      }
      const jitterX = (fbm(x * 0.21, y * 0.13) - 0.5) * 3.2 * scale;
      const jitterY = (fbm(x * 0.17 + 40, y * 0.24) - 0.5) * 3.2 * scale;
      let nearest = Infinity;
      let strokeWidth = 1;
      for (const seg of segments) {
        const d = distanceToSegment(x + jitterX, y + jitterY, seg);
        if (d - seg[4] < nearest) {
          nearest = d - seg[4];
          strokeWidth = seg[4];
        }
      }
      const hub = Math.hypot(x - flake.cx, y - flake.cy) - hubRadius;
      const edge = Math.min(nearest, hub);
      const cover = 1 - smoothstep(-strokeWidth * 0.3, strokeWidth * 0.7, edge);
      if (cover <= 0.03) {
        continue;
      }
      const strand = 1 + (fbm(x * 0.06, y * 0.32) - 0.5) * 0.06;
      out[i] = Math.round(clamp(CLAY_WHITE[0] * strand, 0, 255));
      out[i + 1] = Math.round(clamp(CLAY_WHITE[1] * strand, 0, 255));
      out[i + 2] = Math.round(clamp(CLAY_WHITE[2] * strand, 0, 255));
      out[i + 3] = Math.round(clamp(cover * 0.96, 0, 1) * 255);
    }
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
${DEFS}
${stars.map(star).join('')}
</svg>`;

const snowflake = await snowflakeLayer();
const overlay = await sharp(Buffer.from(svg))
  .resize(SIZE, SIZE)
  .png({ compressionLevel: 9 })
  .toBuffer();
const snowflakePng = await sharp(snowflake.data, {
  raw: { width: snowflake.width, height: snowflake.height, channels: 4 },
})
  .png({ compressionLevel: 9 })
  .toBuffer();

const base = await sharp(path.join(ROOT, PREVIEW_COAT))
  .ensureAlpha()
  .png()
  .toBuffer();
const bowPng = await sharp({
  create: {
    width: SIZE,
    height: SIZE,
    channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
})
  .composite([{ input: path.join(ROOT, BOW_SOURCE), ...BOW_POSITION }])
  .png({ compressionLevel: 9 })
  .toBuffer();

const OPTION_OVERLAYS = [
  [STARS_OPTION_ID, overlay],
  [SNOWFLAKES_OPTION_ID, snowflakePng],
  [BOW_OPTION_ID, bowPng],
];

/** Plain composite on the bay-brun coat, only to eyeball each option. */
async function previewOn(input) {
  return sharp({
    create: { width: SIZE, height: SIZE, channels: 4, background: '#ffffff' },
  })
    .composite([{ input: base }, { input }])
    .png()
    .toBuffer();
}

for (const root of LAYER_ROOTS) {
  const dir = path.join(ROOT, root, CHRISTMAS_LAYER);
  await mkdir(path.join(dir, '_preview'), { recursive: true });
  for (const [optionId, input] of OPTION_OVERLAYS) {
    await sharp(input).toFile(path.join(dir, `${optionId}.png`));
    await sharp(await previewOn(input)).toFile(
      path.join(dir, '_preview', `${optionId}-on-bay-brun.png`),
    );
  }
}
console.log(
  `${CHRISTMAS_LAYER}: ${OPTION_OVERLAYS.length} options (${stars.length} stars) written to ${LAYER_ROOTS.length} folders`,
);
