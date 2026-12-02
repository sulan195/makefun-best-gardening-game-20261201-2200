// Mallowmere — painterly 2.5D canvas renderer. One canvas, 1280x720, no external
// assets: every surface texture, atmospheric layer, light gradient and contact
// shadow is procedurally pre-rendered or drawn with deterministic primitives.
//
// R4 Painterly Art Pass:
// 1. Multi-scale painted textures pre-rendered at module load (grass regional
//    hue washes + two-scale grain, soil loam stipple + furrow-direction brush
//    flecks + per-plot value jitter, irregular grouted flagstones with rock
//    speckle, and per-plank wood grain across fences, stall, beds, belt & HUD).
// 2. Unified upper-left warm light source + cool lower-right shading across
//    every 2.5D form, soft radial-gradient elliptical contact shadows cast
//    lower-right, and a gentle upper-left warm wash over the garden.
// 3. Three-layer atmospheric horizon silhouettes (far hazed hills, mid woodland
//    treeline, near dark hedgerow) via haze() before the top fence, plus a
//    whole-frame subtle warm color grade and soft radial vignette.
// 4. Deepened 3-tone botanical shading (base + lower-right shade + upper-left
//    highlight) on every plant species & stage, deterministic per-plot jitter
//    (hue +-4 deg, scale 0.94..1.06, slight lean anchored at plant base), and
//    world-consistent 2-tone/3-tone modeling on the gardener.
// 5. Cohesive rain wetness: cooler/darker turf, darker stones & soaked loam
//    with upper-left specular streaks, and Moonmelon jade glow spilling onto
//    wet soil.

import { CROPS, CROP_KEYS, SEASON_DAYS, GOAL_COINS, cropStage, isMature, sellValue, daysLeft } from './state.js';

export const W = 1280;
export const H = 720;

// Garden geometry (the beds are the hero; HUD lives on the right).
export const GARDEN = { x: 24, y: 108, w: 832, h: 520 };
export const BED_W = 400;
export const BED_H = 244;
export const BED_GAP = 16;
export const HUD = { x: 872, y: 108, w: 384 };
export const BELT = { x: 24, y: 640, w: 1232, h: 64 };

export function bedRect(i) {
  const col = i % 2;
  const row = Math.floor(i / 2);
  return {
    x: GARDEN.x + col * (BED_W + BED_GAP),
    y: GARDEN.y + row * (BED_H + BED_GAP),
    w: BED_W, h: BED_H,
  };
}

export function plotRect(plotIdx) {
  const bed = Math.floor(plotIdx / 6);
  const within = plotIdx % 6;
  const col = within % 3;
  const row = Math.floor(within / 3);
  const b = bedRect(bed);
  const pw = (b.w - 28) / 3;
  const ph = (b.h - 28) / 2;
  return { x: b.x + 14 + col * pw, y: b.y + 14 + row * ph, w: pw - 6, h: ph - 6 };
}

// Where the gardener stands: on the stepping-stone path beside the bed of
// the hovered plot, at THAT plot's row.
export function gardenerPos(ui) {
  if (ui.hoverPlot != null) {
    const r = plotRect(ui.hoverPlot);
    const bed = Math.floor(ui.hoverPlot / 6);
    const col = bed % 2;
    const b = bedRect(bed);
    return {
      x: col === 0 ? b.x + BED_W + 14 : b.x - 14,
      y: r.y + r.h - 6,
      face: col === 0 ? -1 : 1,
    };
  }
  return { x: 436, y: 478, face: 1 };
}

// What the gardener holds, from the active tool and the weather.
export function heldItem(tool, weather) {
  if (tool === 'water') return weather === 'rain' ? 'umbrella' : 'can';
  if (tool === 'harvest') return 'basket';
  if (tool && tool.startsWith('seed-')) return 'pouch';
  if (tool === 'shovel') return 'shovel';
  if (tool === 'feed') return 'sack';
  return 'none';
}

// Sky configuration per weather — pure data so tests can prove cloudy and
// sunny are different skies.
export function skyConfig(weather) {
  if (weather === 'rain') {
    return {
      stops: [[0, '#6e7c90'], [1, '#49566a']],
      sun: false, birds: false, clouds: 4, cloudColor: 'rgba(52,62,78,0.9)',
      title: '#f5e9c8', subtitle: '#e8d9b0',
    };
  }
  if (weather === 'cloudy') {
    return {
      stops: [[0, '#b9c0c7'], [0.55, '#9aa5ae'], [1, '#7f8b96']],
      sun: false, birds: false, clouds: 6, cloudColor: 'rgba(226,232,236,0.9)',
      title: '#2e2018', subtitle: '#4a3423',
    };
  }
  if (weather === 'frost') {
    return {
      stops: [[0, '#b8c8e0'], [1, '#e8d9b0']],
      sun: false, birds: false, clouds: 3, cloudColor: 'rgba(255,244,220,0.85)',
      title: '#2e2018', subtitle: '#6b4a2a',
    };
  }
  return {
    stops: [[0, '#f7c873'], [0.55, '#eda06a'], [1, '#a86a7d']],
    sun: true, birds: true, clouds: 4, cloudColor: 'rgba(255,244,220,0.85)',
    title: '#2e2018', subtitle: '#6b4a2a',
  };
}

// HUD panel layout — one source of truth for the three right-hand cards.
export function hudPanels() {
  const x = HUD.x, w = HUD.w;
  return {
    calendar: { x, y: HUD.y, w, h: 218 },
    inventory: { x, y: HUD.y + 228, w, h: 140 },
    market: { x, y: HUD.y + 378, w, h: 146 },
  };
}

// Trader Bramble's stall stands at the garden GATE, on the horizon behind
// the top fence — outside every planting plot.
export function traderStallRect() {
  return { x: 566, y: 4, w: 168, h: 98 };
}

// Stall origin (awning top-left) for the drawing code.
export function traderStallOrigin() {
  return { x: 578, y: 26 };
}

// ---- Render-local deterministic PRNG & color helpers ----

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseHex(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v) {
  return Math.min(255, Math.max(0, Math.round(v)));
}

function rgbStr(r, g, b, a) {
  if (a !== undefined) return `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${a})`;
  return `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
}

function shade(hex, amt) {
  const [r, g, b] = parseHex(hex);
  return rgbStr(r + amt, g + amt, b + amt);
}

// Tint toward warm upper-left light (+) or cool lower-right shadow (-).
function lightShift(hex, warmAmt) {
  const [r, g, b] = parseHex(hex);
  if (warmAmt >= 0) {
    return rgbStr(r + warmAmt * 1.15, g + warmAmt * 0.95, b + warmAmt * 0.55);
  }
  const d = -warmAmt;
  return rgbStr(r - d * 1.05, g - d * 0.95, b - d * 0.65);
}

// Atmospheric perspective helper: lerp an RGB/hex color toward the current
// sky horizon color by `amount` in [0, 1].
function haze(colorHex, amount, horizonHex) {
  const [r1, g1, b1] = parseHex(colorHex);
  const [r2, g2, b2] = parseHex(horizonHex);
  const t = Math.max(0, Math.min(1, amount));
  return rgbStr(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

// Deterministic HSL hue/lightness adjustment for per-plot botanical variety.
function shiftColorHsl(hex, hueDeg, lightAdd = 0, satMul = 1) {
  let [r, g, b] = parseHex(hex);
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  let l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  h = (h + hueDeg / 360 + 1) % 1;
  s = Math.max(0, Math.min(1, s * satMul));
  l = Math.max(0.04, Math.min(0.95, l + lightAdd));
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let rr, gg, bb;
  if (s === 0) {
    rr = gg = bb = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    rr = hue2rgb(p, q, h + 1 / 3);
    gg = hue2rgb(p, q, h);
    bb = hue2rgb(p, q, h - 1 / 3);
  }
  return rgbStr(rr * 255, gg * 255, bb * 255);
}

function makeOffscreen(w, h) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---- Module-load precomputed data & offscreen texture tiles ----

// Bed soil base grain speckles.
const grain = (() => {
  const rng = mulberry(77);
  const pts = [];
  for (let i = 0; i < 900; i++) {
    pts.push({
      x: rng(), y: rng(),
      r: 0.55 + rng() * 1.55,
      a: 0.04 + rng() * 0.08,
      warm: rng() < 0.36,
    });
  }
  return pts;
})();

// Bed soil directional brush flecks (along horizontal furrow direction).
const bedFurrowFlecks = (() => {
  const rng = mulberry(177);
  const pts = [];
  for (let i = 0; i < 240; i++) {
    pts.push({
      x: rng(), y: rng(),
      len: 6 + rng() * 14,
      dy: (rng() - 0.5) * 1.8,
      w: 0.8 + rng() * 1.2,
      a: 0.045 + rng() * 0.065,
      light: rng() < 0.42,
    });
  }
  return pts;
})();

const grassTufts = (() => {
  const rng = mulberry(31);
  const pts = [];
  for (let i = 0; i < 90; i++) pts.push({ x: rng(), y: rng(), h: 6 + rng() * 10, lean: (rng() - 0.5) * 8 });
  return pts;
})();

// Broad ground tone patches + regional hue drifts so no large area of turf is uniform.
const groundPatches = (() => {
  const rng = mulberry(101);
  const pts = [];
  for (let i = 0; i < 32; i++) {
    const roll = rng();
    pts.push({
      x: rng(), y: rng(),
      rx: 65 + rng() * 150, ry: 24 + rng() * 48,
      kind: roll < 0.34 ? 'warm' : roll < 0.68 ? 'cool' : 'olive',
    });
  }
  return pts;
})();

// Multi-scale grass grain (two scales: medium painterly dabs + fine stipple)
// for environments without offscreen canvas and baked into offscreen tile when available.
const grassGrainCoarse = (() => {
  const rng = mulberry(307);
  const pts = [];
  for (let i = 0; i < 520; i++) {
    pts.push({
      x: rng(), y: rng(),
      rx: 2.4 + rng() * 4.2, ry: 1.2 + rng() * 2.2,
      rot: (rng() - 0.5) * 0.7,
      a: 0.04 + rng() * 0.055,
      tone: rng() < 0.48 ? 'sun' : rng() < 0.78 ? 'shade' : 'sage',
    });
  }
  return pts;
})();

const grassGrainFine = (() => {
  const rng = mulberry(311);
  const pts = [];
  for (let i = 0; i < 1800; i++) {
    pts.push({
      x: rng(), y: rng(),
      r: 0.65 + rng() * 1.15,
      a: 0.045 + rng() * 0.065,
      light: rng() < 0.45,
    });
  }
  return pts;
})();

const grassBlades = (() => {
  const rng = mulberry(57);
  const pts = [];
  for (let i = 0; i < 440; i++) pts.push({ x: rng(), y: rng(), h: 4 + rng() * 6, lean: (rng() - 0.5) * 5, dark: rng() < 0.5 });
  return pts;
})();

const cloverDrifts = (() => {
  const rng = mulberry(83);
  const pts = [];
  for (let i = 0; i < 130; i++) pts.push({ x: rng(), y: rng(), r: 1 + rng() * 1.8, flower: rng() < 0.22 });
  return pts;
})();

// Pre-rendered offscreen grass texture overlay (1280 x 624) — baked ONCE at module load.
const grassTextureCanvas = (() => {
  const gh = H - 96;
  const c = makeOffscreen(W, gh);
  if (!c) return null;
  const gctx = c.getContext('2d');
  // Subtle per-region hue washes (sunlit yellow-olive upper-left, sage-emerald lower-right, warm moss).
  for (const p of groundPatches) {
    const px = p.x * W, py = p.y * gh;
    const grad = gctx.createRadialGradient(px, py, 4, px, py, p.rx);
    const col = p.kind === 'warm'
      ? ['rgba(196,178,74,0.09)', 'rgba(196,178,74,0)']
      : p.kind === 'cool'
        ? ['rgba(32,84,54,0.095)', 'rgba(32,84,54,0)']
        : ['rgba(112,138,52,0.08)', 'rgba(112,138,52,0)'];
    grad.addColorStop(0, col[0]);
    grad.addColorStop(1, col[1]);
    gctx.save();
    gctx.translate(px, py);
    gctx.scale(1, p.ry / p.rx);
    gctx.fillStyle = grad;
    gctx.beginPath();
    gctx.arc(0, 0, p.rx, 0, Math.PI * 2);
    gctx.fill();
    gctx.restore();
  }
  // Scale 1: medium painterly brush dabs.
  for (const d of grassGrainCoarse) {
    gctx.save();
    gctx.translate(d.x * W, d.y * gh);
    gctx.rotate(d.rot);
    gctx.fillStyle = d.tone === 'sun'
      ? `rgba(205,192,102,${d.a.toFixed(3)})`
      : d.tone === 'shade'
        ? `rgba(24,52,22,${d.a.toFixed(3)})`
        : `rgba(74,126,78,${d.a.toFixed(3)})`;
    gctx.beginPath();
    gctx.ellipse(0, 0, d.rx, d.ry, 0, 0, Math.PI * 2);
    gctx.fill();
    gctx.restore();
  }
  // Scale 2: fine multi-scale stipple across the turf.
  const fineRng = mulberry(919);
  for (let i = 0; i < 3600; i++) {
    const fx = fineRng() * W;
    const fy = fineRng() * gh;
    const r = 0.55 + fineRng() * 1.15;
    const a = 0.04 + fineRng() * 0.065;
    gctx.fillStyle = fineRng() < 0.46
      ? `rgba(222,212,136,${a.toFixed(3)})`
      : `rgba(20,44,18,${a.toFixed(3)})`;
    gctx.beginPath();
    gctx.arc(fx, fy, r, 0, Math.PI * 2);
    gctx.fill();
  }
  return c;
})();

// Pre-rendered tileable soil texture overlay (256 x 256): fine loam grain +
// short furrow-direction painterly brush flecks.
const soilTextureTile = (() => {
  const tw = 256, th = 256;
  const c = makeOffscreen(tw, th);
  if (!c) return null;
  const sctx = c.getContext('2d');
  const rng = mulberry(503);
  // Directional stroke flecks along horizontal furrow axis.
  for (let i = 0; i < 280; i++) {
    const x = rng() * tw;
    const y = rng() * th;
    const len = 5 + rng() * 13;
    const dy = (rng() - 0.5) * 1.6;
    const a = 0.045 + rng() * 0.065;
    sctx.strokeStyle = rng() < 0.45
      ? `rgba(240,202,148,${a.toFixed(3)})`
      : `rgba(18,8,3,${(a * 1.05).toFixed(3)})`;
    sctx.lineWidth = 0.9 + rng() * 1.2;
    sctx.lineCap = 'round';
    for (const ox of [0, x + len > tw ? -tw : 9999]) {
      if (ox === 9999) continue;
      sctx.beginPath();
      sctx.moveTo(x + ox, y);
      sctx.lineTo(x + ox + len, y + dy);
      sctx.stroke();
    }
  }
  // Fine mineral/humus stipple.
  for (let i = 0; i < 950; i++) {
    const x = rng() * tw;
    const y = rng() * th;
    const r = 0.5 + rng() * 1.1;
    const a = 0.04 + rng() * 0.07;
    sctx.fillStyle = rng() < 0.42
      ? `rgba(246,214,168,${a.toFixed(3)})`
      : `rgba(16,7,2,${a.toFixed(3)})`;
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }
  return c;
})();

// Per-plot precomputed soil variation, crumbs, directional flecks, dry cracks, and rain sheen streaks.
const PLOT_SOIL_DATA = (() => {
  const arr = [];
  for (let idx = 0; idx < 24; idx++) {
    const rng = mulberry((idx * 131 + 17) >>> 0);
    // Subtle value & warmth variation keyed by plot index.
    const valShift = (rng() * 2 - 1) * 9;
    const warmShift = (rng() * 2 - 1) * 5;
    const tileOx = Math.floor(rng() * 120);
    const tileOy = Math.floor(rng() * 120);

    const crumbs = [];
    for (let i = 0; i < 22; i++) {
      crumbs.push({
        x: 0.05 + rng() * 0.90,
        y: 0.06 + rng() * 0.88,
        r: 0.7 + rng() * 1.4,
        dark: rng() < 0.52,
        a: 0.06 + rng() * 0.09,
      });
    }

    const flecks = [];
    for (let i = 0; i < 18; i++) {
      flecks.push({
        x: 0.06 + rng() * 0.80,
        y: 0.08 + rng() * 0.84,
        len: 5 + rng() * 11,
        dy: (rng() - 0.5) * 1.5,
        w: 0.85 + rng() * 1.0,
        light: rng() < 0.46,
        a: 0.05 + rng() * 0.065,
      });
    }

    const crng = mulberry(idx * 7 + 3);
    const cracks = [];
    for (let i = 0; i < 3; i++) {
      const segs = [{ x: 0.10 + crng() * 0.76, y: 0.12 + crng() * 0.70 }];
      for (let s = 0; s < 3; s++) {
        const prev = segs[segs.length - 1];
        segs.push({
          x: Math.max(0.06, Math.min(0.94, prev.x + (crng() - 0.5) * 0.20)),
          y: Math.min(0.92, prev.y + crng() * 0.11),
        });
      }
      cracks.push(segs);
    }

    // Wet specular streaks aligned upper-left for rain scenes.
    const rainStreaks = [];
    for (let i = 0; i < 3; i++) {
      rainStreaks.push({
        x: 0.18 + rng() * 0.52,
        y: 0.16 + i * 0.28 + (rng() - 0.5) * 0.06,
        rx: 10 + rng() * 14,
        ry: 1.5 + rng() * 1.2,
        a: 0.065 + rng() * 0.045,
      });
    }

    arr.push({ valShift, warmShift, tileOx, tileOy, crumbs, flecks, cracks, rainStreaks });
  }
  return arr;
})();

// Precomputed bank of 64 wood-plank grain patterns (normalized [0..1] coords)
// so every plank in the fences, stall, beds, belt and HUD panels has distinct,
// zero-allocation wood grain streaks with zero per-frame RNG.
const WOOD_PLANK_BANK = (() => {
  const bank = [];
  for (let k = 0; k < 64; k++) {
    const rng = mulberry((k * 7919 + 43) >>> 0);
    const streaks = [];
    const count = 4 + Math.floor(rng() * 4);
    for (let i = 0; i < count; i++) {
      const pos = 0.10 + ((i + rng() * 0.75) / count) * 0.80;
      const start = rng() * 0.18;
      const end = 0.78 + rng() * 0.22;
      const amp = (rng() - 0.5) * 0.09;
      const freq = 1.5 + rng() * 2.5;
      const phase = rng() * Math.PI * 2;
      const light = rng() < 0.38;
      const alpha = 0.05 + rng() * 0.065;
      const width = 0.7 + rng() * 0.85;
      streaks.push({ pos, start, end, amp, freq, phase, light, alpha, width });
    }
    const hasKnot = rng() < 0.28;
    const knot = hasKnot ? { u: 0.22 + rng() * 0.56, v: 0.28 + rng() * 0.44, r: 0.06 + rng() * 0.06 } : null;
    bank.push({ streaks, knot });
  }
  return bank;
})();

// Stepping-stone cross path precomputed data: fitted irregular flagstone
// clusters with per-stone value jitter, darker grout lines, and mineral speckles.
const PATH_STONES = (() => {
  const rng = mulberry(613);
  const stones = [];
  const basePalette = ['#bba98b', '#a39680', '#c4b598', '#988c79', '#b39d7c', '#aba18d', '#b8ab95'];

  const makeCluster = (cx, cy, isHoriz, idx) => {
    // Each stepping station is 2-3 fitted cobble slabs separated by dark grout seams.
    const subCount = rng() < 0.45 ? 3 : 2;
    const slabs = [];
    for (let s = 0; s < subCount; s++) {
      const baseHex = basePalette[Math.floor(rng() * basePalette.length)];
      const valJitter = (rng() * 2 - 1) * 18;
      const dryCol = shade(baseHex, valJitter);
      const wetCol = shade(baseHex, valJitter - 26);
      let ox = 0, oy = 0, rx = 5, ry = 4;
      if (subCount === 2) {
        if (isHoriz) {
          ox = (s === 0 ? -4.2 : 4.2) + (rng() - 0.5) * 0.9;
          oy = (rng() - 0.5) * 1.4;
          rx = 4.6 + rng() * 1.1;
          ry = 4.4 + rng() * 0.9;
        } else {
          ox = (rng() - 0.5) * 1.4;
          oy = (s === 0 ? -4.2 : 4.2) + (rng() - 0.5) * 0.9;
          rx = 4.5 + rng() * 0.9;
          ry = 4.6 + rng() * 1.1;
        }
      } else if (isHoriz) {
        ox = [-5.0, 1.2, 5.4][s] + (rng() - 0.5) * 0.7;
        oy = [0.2, -1.7, 1.8][s] + (rng() - 0.5) * 0.6;
        rx = [4.2, 3.6, 3.5][s] + rng() * 0.7;
        ry = [4.3, 2.8, 2.8][s] + rng() * 0.5;
      } else {
        ox = [0.2, -1.8, 1.8][s] + (rng() - 0.5) * 0.6;
        oy = [-5.0, 1.2, 5.2][s] + (rng() - 0.5) * 0.7;
        rx = [4.4, 2.9, 2.9][s] + rng() * 0.5;
        ry = [4.1, 3.5, 3.5][s] + rng() * 0.7;
      }
      const rot = (rng() - 0.5) * 0.24;
      const specks = [];
      for (let k = 0; k < 4; k++) {
        const a = rng() * Math.PI * 2;
        const d = rng() * 0.65;
        specks.push({
          dx: Math.cos(a) * rx * d,
          dy: Math.sin(a) * ry * d,
          r: 0.5 + rng() * 0.75,
          light: rng() < 0.45,
          alpha: 0.075 + rng() * 0.065,
        });
      }
      slabs.push({ ox, oy, rx, ry, rot, dryCol, wetCol, specks });
    }
    return { cx, cy, slabs, idx };
  };

  for (let i = 0; i < 14; i++) {
    stones.push(makeCluster(432 + (i % 2) * 1.6 - 0.8, 120 + i * 37, false, i));
  }
  for (let i = 0; i < 15; i++) {
    const sx = 46 + i * 56;
    if (Math.abs(sx - 432) < 16) continue;
    stones.push(makeCluster(sx, 360 + (i % 2) * 1.4 - 0.7, true, 20 + i));
  }
  return stones;
})();

// Atmospheric horizon silhouette layers beyond the top fence:
// Layer 0 = far rolling hills (lightest, most hazed)
// Layer 1 = mid woodland treeline
// Layer 2 = nearer dark hedgerow/bush row just behind the fence (framing the gate)
const HORIZON_SILHOUETTES = (() => {
  // Far hills control points (kept low on left x<240 so title & subtitle stay on clean sky).
  const hills = [
    [0, 82], [95, 78], [190, 80], [285, 66], [390, 58], [495, 70],
    [590, 76], [685, 72], [790, 56], [910, 64], [1035, 58], [1165, 68], [1280, 74],
  ];

  // Mid treeline soft crown domes.
  const midRng = mulberry(1201);
  const midCrowns = [];
  for (let x = -10; x <= W + 20; x += 26) {
    // Dip gently behind title banner on far left and behind gate stall.
    const inTitle = x < 225;
    const inGate = x > 555 && x < 745;
    const rx = 16 + midRng() * 14;
    const ry = (inTitle ? 7 : inGate ? 8 : 12) + midRng() * (inTitle ? 5 : 10);
    const cy = (inTitle ? 90 : inGate ? 91 : 85) + (midRng() - 0.5) * 5;
    midCrowns.push({ x: x + (midRng() - 0.5) * 8, y: cy, rx, ry, lit: midRng() < 0.6 });
  }

  // Nearer darker tree/bush silhouette row sitting right behind the fence line (y ~ 80..98).
  const nearRng = mulberry(1409);
  const nearBushes = [];
  for (let x = 6; x <= W + 10; x += 20) {
    // Leave an inviting gate opening at x = 568..732 for Trader Bramble's stall!
    if (x > 572 && x < 728) continue;
    const nearGateEdge = (x >= 542 && x <= 572) || (x >= 728 && x <= 758);
    const inHud = x > 868;
    const rx = 11 + nearRng() * 9;
    const ry = (nearGateEdge ? 13 : inHud ? 8 : 9) + nearRng() * (inHud ? 5 : 8);
    const cy = 96 - ry * 0.38 + (nearRng() - 0.5) * 3;
    nearBushes.push({ x: x + (nearRng() - 0.5) * 6, y: cy, rx, ry, tuft: nearRng() < 0.5 });
  }

  return { hills, midCrowns, nearBushes };
})();

// Per-plot deterministic plant variation + pre-shifted multi-tone palettes
// (hue +-6 deg, scale 0.90..1.12, rotation +-8 deg combined with lean, ~50%
// horizontal flip, 3 cycled layout variants per species, and per-(plot,species)
// deterministic mulberry streams).
const PLOT_PLANT_DATA = (() => {
  const data = [];
  const layoutRng = mulberry(0x51f2a9c3);
  const flipFlags = new Array(24).fill(false);
  for (let group = 0; group < 8; group++) {
    // 8 three-plot rows across the 4 beds: half flip 1 plot, half flip 2 -> 12/24 mirrored.
    const baseIdx = group * 3;
    const pick = Math.floor(layoutRng() * 3);
    const twoFlipped = group % 2 === 1;
    for (let c = 0; c < 3; c++) {
      flipFlags[baseIdx + c] = twoFlipped ? (c !== pick) : (c === pick);
    }
  }

  // Cycled 0/1/2 arrangement variants per (plot, species) so horizontal and
  // vertical neighbours in the same bed never share an arrangement variant.
  const variantTable = {};
  for (let spIdx = 0; spIdx < CROP_KEYS.length; spIdx++) {
    const key = CROP_KEYS[spIdx];
    const vArr = new Array(24);
    const vRng = mulberry(((spIdx + 1) * 0x85ebca6b) >>> 0);
    for (let bed = 0; bed < 4; bed++) {
      const start0 = Math.floor(vRng() * 3);
      const step0 = vRng() < 0.5 ? 1 : 2;
      const rowShift = 1 + Math.floor(vRng() * 2);
      for (let col = 0; col < 3; col++) {
        const v0 = (start0 + col * step0) % 3;
        const v1 = (v0 + rowShift) % 3;
        vArr[bed * 6 + col] = v0;
        vArr[bed * 6 + 3 + col] = v1;
      }
    }
    variantTable[key] = vArr;
  }

  const DEG_TO_RAD = Math.PI / 180;
  for (let idx = 0; idx < 24; idx++) {
    const rng = mulberry(((idx + 1) * 0x9e3779b1) >>> 0);
    const hueShift = (rng() * 2 - 1) * 6;                   // +-6 degrees
    const scale = 0.90 + rng() * 0.22;                      // 0.90..1.12
    const lean = (rng() * 2 - 1) * 0.048;                   // subtle base lean
    const rotation = (rng() * 2 - 1) * (8 * DEG_TO_RAD);    // +-8 degrees in radians
    const totalTilt = Math.max(-0.165, Math.min(0.165, lean + rotation * 0.82));
    const flip = flipFlags[idx];

    const palettes = {};
    const species = {};
    for (let spIdx = 0; spIdx < CROP_KEYS.length; spIdx++) {
      const key = CROP_KEYS[spIdx];
      const c = CROPS[key];
      const spRng = mulberry((((idx + 1) * 2654435761) ^ ((spIdx + 1) * 374761393)) >>> 0);
      const r = [];
      for (let k = 0; k < 64; k++) r.push(spRng());
      const spHue = hueShift + (r[63] * 2 - 1) * 1.4;
      species[key] = {
        variant: variantTable[key][idx],
        r,
      };

      palettes[key] = {
        sproutBase: shiftColorHsl(c.sprout, spHue, 0, 1),
        sproutShade: shiftColorHsl(c.sprout, spHue - 6, -0.15, 1.06),
        sproutLight: shiftColorHsl(c.sprout, spHue + 5, 0.16, 0.94),

        leafBase: shiftColorHsl(c.leaf, spHue, 0, 1),
        leafAlt: shiftColorHsl(c.leaf, spHue + 3.5, 0.055, 1.03),
        leafBack: shiftColorHsl(c.leaf, spHue - 4.5, -0.095, 1.04),
        leafShade: shiftColorHsl(c.leaf, spHue - 7, -0.155, 1.08),
        leafDeep: shiftColorHsl(c.leaf, spHue - 9, -0.21, 1.06),
        leafLight: shiftColorHsl(c.leaf, spHue + 5.5, 0.165, 0.92),

        fruitBase: shiftColorHsl(c.fruit, spHue, 0, 1),
        fruitShade: shiftColorHsl(c.fruit, spHue - 6, -0.17, 1.08),
        fruitLight: shiftColorHsl(c.fruit, spHue + 4.5, 0.17, 0.94),
      };
    }
    data.push({ hueShift, scale, lean, rotation, totalTilt, flip, palettes, species });
  }
  return data;
})();

// ---- Shared painterly primitives ----

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Soft radial-gradient elliptical contact shadow, consistently offset toward
// the LOWER-RIGHT (ox > 0, oy > 0) to match the upper-left light source.
function drawContactShadow(ctx, cx, cy, rx, ry, alpha = 0.24, ox = 3.5, oy = 2.5) {
  if (rx <= 0 || ry <= 0) return;
  ctx.save();
  ctx.translate(cx + ox, cy + oy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
  g.addColorStop(0, `rgba(14,11,20,${alpha.toFixed(3)})`);
  g.addColorStop(0.55, `rgba(18,14,24,${(alpha * 0.48).toFixed(3)})`);
  g.addColorStop(1, 'rgba(18,14,24,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Long thin semi-transparent darker & lighter wood grain strokes along the
// plank direction ('h' or 'v'), keyed deterministically per plank.
function drawWoodGrain(ctx, x, y, w, h, dir, plankId, alphaMul = 1) {
  if (w <= 2 || h <= 2) return;
  const entry = WOOD_PLANK_BANK[(plankId >>> 0) & 63];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  for (const s of entry.streaks) {
    const a = Math.min(0.12, s.alpha * alphaMul);
    ctx.strokeStyle = s.light
      ? `rgba(244,212,158,${a.toFixed(3)})`
      : `rgba(18,8,3,${(a * 1.1).toFixed(3)})`;
    ctx.lineWidth = s.width;
    ctx.beginPath();
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = s.start + (s.end - s.start) * (i / steps);
      const wave = Math.sin(t * Math.PI * s.freq + s.phase) * s.amp;
      if (dir === 'h') {
        const px = x + t * w;
        const py = y + Math.max(0.05, Math.min(0.95, s.pos + wave)) * h;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      } else {
        const px = x + Math.max(0.05, Math.min(0.95, s.pos + wave)) * w;
        const py = y + t * h;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }
  if (entry.knot && w > 18 && h > 10) {
    const kx = x + entry.knot.u * w;
    const ky = y + entry.knot.v * h;
    const krx = dir === 'h' ? Math.min(6, w * entry.knot.r) : Math.min(3.2, w * 0.25);
    const kry = dir === 'h' ? Math.min(2.8, h * 0.22) : Math.min(6, h * entry.knot.r);
    ctx.strokeStyle = `rgba(18,8,3,${(0.08 * alphaMul).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(kx, ky, Math.max(1.2, krx), Math.max(1.0, kry), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// 3-tone cylindrical stem/cane/vine: base tone, cool lower-right shade, warm upper-left highlight.
function drawPaintedStem(ctx, x0, y0, cpx, cpy, x1, y1, width, baseCol, shadeCol, lightCol) {
  const prevCap = ctx.lineCap;
  ctx.lineCap = 'round';
  ctx.strokeStyle = baseCol;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cpx, cpy, x1, y1);
  ctx.stroke();

  ctx.strokeStyle = shadeCol;
  ctx.lineWidth = Math.max(0.9, width * 0.42);
  ctx.beginPath();
  ctx.moveTo(x0 + 0.8, y0 + 0.5);
  ctx.quadraticCurveTo(cpx + 0.9, cpy + 0.7, x1 + 0.7, y1 + 0.6);
  ctx.stroke();

  ctx.strokeStyle = lightCol;
  ctx.lineWidth = Math.max(0.8, width * 0.36);
  ctx.beginPath();
  ctx.moveTo(x0 - 0.7, y0 - 0.4);
  ctx.quadraticCurveTo(cpx - 0.8, cpy - 0.6, x1 - 0.6, y1 - 0.5);
  ctx.stroke();
  ctx.lineCap = prevCap;
}

// Botanical leaf with world-consistent 3-tone shading: base fill, cool lower-right
// shade mass, warm upper-left highlight mass, midrib + soft edge stroke.
function leafAt(ctx, x, y, rx, ry, angle, fill, shadeFill, lightFill) {
  // Transform upper-left world light vector (-3pi/4) into the rotated leaf frame.
  const lightAng = -Math.PI * 0.75 - angle;
  const ulx = Math.cos(lightAng), uly = Math.sin(lightAng);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Base leaf silhouette (softly pointed botanical oval).
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.bezierCurveTo(-rx * 0.55, -ry * 1.08, rx * 0.45, -ry * 1.02, rx * 1.06, 0);
  ctx.bezierCurveTo(rx * 0.45, ry * 1.02, -rx * 0.55, ry * 1.08, -rx, 0);
  ctx.closePath();
  ctx.fill();

  // Lower-right cool shade mass.
  ctx.fillStyle = shadeFill || 'rgba(12,32,14,0.30)';
  ctx.beginPath();
  ctx.ellipse(-ulx * rx * 0.22, -uly * ry * 0.36, rx * 0.66, ry * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Upper-left warm sunlit highlight mass.
  ctx.fillStyle = lightFill || 'rgba(255,250,214,0.28)';
  ctx.beginPath();
  ctx.ellipse(ulx * rx * 0.22, uly * ry * 0.36, rx * 0.58, ry * 0.40, 0, 0, Math.PI * 2);
  ctx.fill();

  // Midrib + delicate lateral veins + outline.
  ctx.strokeStyle = 'rgba(18,38,12,0.48)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.82, 0);
  ctx.lineTo(rx * 0.84, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,252,224,0.18)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.15, 0); ctx.lineTo(rx * 0.15, -ry * 0.48);
  ctx.moveTo(rx * 0.15, 0); ctx.lineTo(rx * 0.42, ry * 0.44);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(18,38,12,0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.bezierCurveTo(-rx * 0.55, -ry * 1.08, rx * 0.45, -ry * 1.02, rx * 1.06, 0);
  ctx.bezierCurveTo(rx * 0.45, ry * 1.02, -rx * 0.55, ry * 1.08, -rx, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

// Small leaf sprig (two leaves on a stem) — the botanical motif of the UI skin.
function leafSprig(ctx, x, y, s, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x, y + 6 * s); ctx.quadraticCurveTo(x + 2 * s, y, x + 8 * s, y - 4 * s); ctx.stroke();
  leafAt(ctx, x + 2 * s, y + 1 * s, 5 * s, 2.4 * s, -0.7, color);
  leafAt(ctx, x + 6 * s, y - 2 * s, 5 * s, 2.4 * s, 0.5, color);
}

// World upper-left light vector (-3pi/4) mapped into a plant's local tilted & flipped frame.
function plantLightVec(pinfo) {
  const flipSign = pinfo && pinfo.flip ? -1 : 1;
  const tilt = pinfo ? pinfo.totalTilt : 0;
  const ang = -Math.PI * 0.75 - tilt;
  return { lx: flipSign * Math.cos(ang), ly: Math.sin(ang), flipSign };
}

// Tapered 2-tone/3-tone curved volume for organic stems, woody branches, vines, and character limbs.
function drawTaperedVolume(ctx, x0, y0, w0, cpx, cpy, x1, y1, w1, baseCol, shadeCol, lightCol, lv) {
  const unitPerp = (dx, dy) => {
    const len = Math.hypot(dx, dy) || 1;
    return { x: -dy / len, y: dx / len };
  };
  let dx0 = cpx - x0, dy0 = cpy - y0;
  if (Math.hypot(dx0, dy0) < 0.01) { dx0 = x1 - x0; dy0 = y1 - y0; }
  let dx1 = x1 - cpx, dy1 = y1 - cpy;
  if (Math.hypot(dx1, dy1) < 0.01) { dx1 = x1 - x0; dy1 = y1 - y0; }
  const n0 = unitPerp(dx0, dy0);
  const nm = unitPerp(x1 - x0, y1 - y0);
  const n1 = unitPerp(dx1, dy1);
  const r0 = w0 * 0.5, rm = (w0 + w1) * 0.25, r1 = w1 * 0.5;

  const traceFull = () => {
    ctx.beginPath();
    ctx.moveTo(x0 + n0.x * r0, y0 + n0.y * r0);
    ctx.quadraticCurveTo(cpx + nm.x * rm, cpy + nm.y * rm, x1 + n1.x * r1, y1 + n1.y * r1);
    ctx.quadraticCurveTo(x1 + dy1 * 0.06, y1 + dy1 * 0.06, x1 - n1.x * r1, y1 - n1.y * r1);
    ctx.quadraticCurveTo(cpx - nm.x * rm, cpy - nm.y * rm, x0 - n0.x * r0, y0 - n0.y * r0);
    ctx.closePath();
  };

  const lx = lv ? lv.lx : -0.707;
  const ly = lv ? lv.ly : -0.707;
  const posLit = (nm.x * lx + nm.y * ly) >= 0;
  const sgnS = posLit ? -1 : 1;
  const sgnL = posLit ? 1 : -1;

  ctx.save();
  traceFull();
  ctx.fillStyle = baseCol;
  ctx.fill();
  ctx.clip();

  // Cool shaded longitudinal half along the lower-right side.
  ctx.fillStyle = shadeCol;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cpx, cpy, x1, y1);
  ctx.lineTo(x1 + n1.x * r1 * 1.4 * sgnS, y1 + n1.y * r1 * 1.4 * sgnS);
  ctx.quadraticCurveTo(cpx + nm.x * rm * 1.5 * sgnS, cpy + nm.y * rm * 1.5 * sgnS, x0 + n0.x * r0 * 1.4 * sgnS, y0 + n0.y * r0 * 1.4 * sgnS);
  ctx.closePath();
  ctx.fill();

  // Warm sunlit highlight ribbon along the upper-left side.
  if (lightCol) {
    ctx.fillStyle = lightCol;
    ctx.beginPath();
    ctx.moveTo(x0 + n0.x * r0 * 0.18 * sgnL, y0 + n0.y * r0 * 0.18 * sgnL);
    ctx.quadraticCurveTo(cpx + nm.x * rm * 0.22 * sgnL, cpy + nm.y * rm * 0.22 * sgnL, x1 + n1.x * r1 * 0.18 * sgnL, y1 + n1.y * r1 * 0.18 * sgnL);
    ctx.lineTo(x1 + n1.x * r1 * 1.15 * sgnL, y1 + n1.y * r1 * 1.15 * sgnL);
    ctx.quadraticCurveTo(cpx + nm.x * rm * 1.2 * sgnL, cpy + nm.y * rm * 1.2 * sgnL, x0 + n0.x * r0 * 1.15 * sgnL, y0 + n0.y * r0 * 1.15 * sgnL);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Round end caps so joints and tips never look clipped.
  ctx.fillStyle = shadeCol;
  ctx.beginPath(); ctx.arc(x0 - lx * r0 * 0.15, y0 - ly * r0 * 0.15, r0 * 0.88, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = baseCol;
  ctx.beginPath(); ctx.arc(x0 + lx * r0 * 0.12, y0 + ly * r0 * 0.12, r0 * 0.80, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x1, y1, r1 * 0.86, 0, Math.PI * 2); ctx.fill();
}

// Species-specific organic leaf blade anchored at petiole (x, y), extending along `angle`
// to length `len` with half-width `wid` and tip bend `curl`.
// Shapes: 'broad' (Sunbean), 'round' (Dewberry bramble), 'lance' (Pepper), 'lobed' (Moonmelon), 'cotyledon' (sprout).
function drawOrganicLeaf(ctx, x, y, len, wid, angle, curl, fill, shadeCol, lightCol, shape, alpha, lv, notch) {
  if (len <= 1 || wid <= 0.5) return;
  ctx.save();
  const baseAlpha = alpha !== undefined ? alpha : 1;
  if (baseAlpha < 0.999) ctx.globalAlpha *= baseAlpha;
  ctx.translate(x, y);
  ctx.rotate(angle);

  const ca = Math.cos(-angle), sa = Math.sin(-angle);
  const lx = lv ? (lv.lx * ca - lv.ly * sa) : -0.7;
  const ly = lv ? (lv.lx * sa + lv.ly * ca) : -0.7;
  const litSide = ly <= 0 ? -1 : 1;

  const traceBlade = () => {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    if (shape === 'lobed') {
      ctx.quadraticCurveTo(-len * 0.12, -wid * 0.62, len * 0.18, -wid * 0.98 + curl * 0.15);
      ctx.quadraticCurveTo(len * 0.42, -wid * 1.14 + curl * 0.30, len * 0.56, -wid * 0.62 + curl * 0.46);
      ctx.quadraticCurveTo(len * 0.78, -wid * 0.80 + curl * 0.72, len, curl);
      ctx.quadraticCurveTo(len * 0.76, wid * 0.76 + curl * 0.74, len * 0.54, wid * 0.58 + curl * 0.48);
      ctx.quadraticCurveTo(len * 0.40, wid * 1.08 + curl * 0.32, len * 0.16, wid * 0.92 + curl * 0.16);
      ctx.quadraticCurveTo(-len * 0.12, wid * 0.58, 0, 0);
    } else if (shape === 'round') {
      ctx.quadraticCurveTo(len * 0.14, -wid * 0.94, len * 0.42, -wid * 1.02 + curl * 0.22);
      ctx.quadraticCurveTo(len * 0.54, -wid * 0.78 + curl * 0.36, len * 0.70, -wid * 0.84 + curl * 0.54);
      ctx.quadraticCurveTo(len * 0.88, -wid * 0.50 + curl * 0.78, len, curl);
      ctx.quadraticCurveTo(len * 0.86, wid * 0.52 + curl * 0.80, len * 0.66, wid * 0.78 + curl * 0.56);
      ctx.quadraticCurveTo(len * 0.50, wid * 0.72 + curl * 0.38, len * 0.38, wid * 0.94 + curl * 0.24);
      ctx.quadraticCurveTo(len * 0.12, wid * 0.86, 0, 0);
    } else if (shape === 'lance') {
      ctx.quadraticCurveTo(len * 0.26, -wid * 1.08 + curl * 0.12, len * 0.62, -wid * 0.58 + curl * 0.48);
      ctx.quadraticCurveTo(len * 0.85, -wid * 0.22 + curl * 0.78, len, curl);
      ctx.quadraticCurveTo(len * 0.82, wid * 0.28 + curl * 0.82, len * 0.58, wid * 0.66 + curl * 0.52);
      ctx.quadraticCurveTo(len * 0.24, wid * 0.96 + curl * 0.15, 0, 0);
    } else if (shape === 'cotyledon') {
      ctx.quadraticCurveTo(len * 0.30, -wid * 1.05 + curl * 0.18, len * 0.78, -wid * 0.72 + curl * 0.65);
      ctx.quadraticCurveTo(len * 1.04, -wid * 0.16 + curl * 0.95, len, curl);
      ctx.quadraticCurveTo(len * 0.96, wid * 0.44 + curl * 1.05, len * 0.62, wid * 0.86 + curl * 0.58);
      ctx.quadraticCurveTo(len * 0.22, wid * 0.90 + curl * 0.20, 0, 0);
    } else {
      // 'broad': asymmetric heart-ovate bean blade with acuminate curved tip.
      ctx.quadraticCurveTo(len * 0.15, -wid * 1.12 + curl * 0.10, len * 0.54, -wid * 0.86 + curl * 0.38);
      ctx.quadraticCurveTo(len * 0.82, -wid * 0.42 + curl * 0.74, len, curl);
      ctx.quadraticCurveTo(len * 0.80, wid * 0.46 + curl * 0.78, len * 0.50, wid * 0.80 + curl * 0.42);
      ctx.quadraticCurveTo(len * 0.14, wid * 0.98 + curl * 0.12, 0, 0);
    }
    ctx.closePath();
  };

  ctx.save();
  traceBlade();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.clip();

  // Underside / lower-right half-blade shadow split along the curved midrib.
  if (shadeCol) {
    ctx.fillStyle = shadeCol;
    ctx.globalAlpha = baseAlpha * 0.64;
    ctx.beginPath();
    ctx.moveTo(-len * 0.15, 0);
    ctx.quadraticCurveTo(len * 0.5, curl * 0.44, len * 1.05, curl);
    ctx.lineTo(len * 1.05, curl - litSide * wid * 1.6);
    ctx.lineTo(-len * 0.2, -litSide * wid * 1.6);
    ctx.closePath();
    ctx.fill();
  }

  // Sunlit upper-left blade sheen & tip catch-light.
  if (lightCol) {
    ctx.fillStyle = lightCol;
    ctx.globalAlpha = baseAlpha * (lx > -0.1 ? 0.56 : 0.34);
    ctx.beginPath();
    ctx.moveTo(len * 0.12, litSide * wid * 0.06 + curl * 0.05);
    ctx.quadraticCurveTo(len * 0.52, litSide * wid * 0.92 + curl * 0.42, len * 0.98, curl + litSide * wid * 0.05);
    ctx.quadraticCurveTo(len * 0.55, litSide * wid * 0.18 + curl * 0.44, len * 0.12, litSide * wid * 0.06 + curl * 0.05);
    ctx.closePath();
    ctx.fill();
  }

  // Curved midrib + delicate lateral veins.
  ctx.globalAlpha = baseAlpha;
  ctx.strokeStyle = 'rgba(16,36,12,0.34)';
  ctx.lineWidth = Math.max(0.65, wid * 0.11);
  ctx.beginPath();
  ctx.moveTo(len * 0.04, 0);
  ctx.quadraticCurveTo(len * 0.52, curl * 0.44, len * 0.88, curl * 0.88);
  ctx.stroke();

  if (shape === 'lobed') {
    ctx.lineWidth = Math.max(0.55, wid * 0.08);
    ctx.beginPath();
    ctx.moveTo(len * 0.10, 0.2);
    ctx.quadraticCurveTo(len * 0.24, -wid * 0.42, len * 0.38, -wid * 0.74 + curl * 0.25);
    ctx.moveTo(len * 0.10, 0.2);
    ctx.quadraticCurveTo(len * 0.24, wid * 0.40, len * 0.36, wid * 0.70 + curl * 0.26);
    ctx.stroke();
  } else if (wid >= 3.6) {
    ctx.strokeStyle = 'rgba(248,252,216,0.20)';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(len * 0.32, curl * 0.18);
    ctx.lineTo(len * 0.50, litSide * wid * 0.46 + curl * 0.36);
    ctx.moveTo(len * 0.54, curl * 0.44);
    ctx.lineTo(len * 0.70, litSide * wid * 0.36 + curl * 0.62);
    ctx.stroke();
  }
  ctx.restore();

  // Soft botanical edge stroke + optional tiny marginal serration tick.
  traceBlade();
  ctx.strokeStyle = 'rgba(14,32,10,0.26)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  if (notch) {
    ctx.strokeStyle = 'rgba(14,32,10,0.32)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(len * 0.46, litSide * wid * 0.82 + curl * 0.30);
    ctx.lineTo(len * 0.40, litSide * wid * 0.58 + curl * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

function woodPanel(ctx, x, y, w, h, title) {
  // Subtle panel drop shadow toward lower-right.
  ctx.fillStyle = 'rgba(12,8,4,0.26)';
  roundRect(ctx, x + 3, y + 4, w, h, 10);
  ctx.fill();

  // Dark walnut panel lit subtly from upper-left to lower-right.
  const g = ctx.createLinearGradient(x, y, x + w * 0.35, y + h);
  g.addColorStop(0, '#433020');
  g.addColorStop(0.5, '#312113');
  g.addColorStop(1, '#211508');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();

  // Plank seams + per-plank wood grain streaks across the walnut board.
  const plankCount = Math.max(2, Math.round(h / 46));
  const ph = (h - 12) / plankCount;
  ctx.save();
  roundRect(ctx, x + 4, y + 4, w - 8, h - 8, 8);
  ctx.clip();
  for (let p = 0; p < plankCount; p++) {
    const py = y + 6 + p * ph;
    drawWoodGrain(ctx, x + 6, py, w - 12, ph, 'h', ((x * 7 + y * 13 + p * 19) >>> 0), 0.95);
    if (p > 0) {
      ctx.strokeStyle = 'rgba(12,6,2,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 8, py); ctx.lineTo(x + w - 8, py); ctx.stroke();
    }
  }
  ctx.restore();

  // Upper-left warm bevel highlight & lower-right cool recess.
  ctx.strokeStyle = 'rgba(246,222,152,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 10, y + 1.5); ctx.lineTo(x + w - 10, y + 1.5);
  ctx.moveTo(x + 1.5, y + 10); ctx.lineTo(x + 1.5, y + h - 10);
  ctx.stroke();

  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2;
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(201,162,39,0.45)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, 6);
  ctx.stroke();
  for (const [rx, ry] of [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]]) {
    ctx.fillStyle = '#9a781c';
    ctx.beginPath(); ctx.arc(rx + 0.6, ry + 0.7, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e5c55a';
    ctx.beginPath(); ctx.arc(rx - 0.3, ry - 0.3, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  if (title) {
    ctx.fillStyle = '#f0d98c';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 18, y + 26);
    leafSprig(ctx, x + w - 34, y + 16, 1, '#7fae4c');
    ctx.strokeStyle = 'rgba(201,162,39,0.6)';
    ctx.beginPath(); ctx.moveTo(x + 18, y + 33); ctx.lineTo(x + w - 18, y + 33); ctx.stroke();
  }
}

// Tiny drawn weather glyph (sun / cloud / rain / frost star) — never an emoji.
function weatherGlyph(ctx, kind, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'sunny') {
    ctx.fillStyle = '#f2c230';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * s * 0.8, Math.sin(a) * s * 0.8);
      ctx.lineTo(Math.cos(a) * s * 1.1, Math.sin(a) * s * 1.1);
      ctx.stroke();
    }
  } else if (kind === 'cloudy') {
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath(); ctx.arc(-s * 0.3, 0, s * 0.5, 0, Math.PI * 2); ctx.arc(s * 0.3, -s * 0.1, s * 0.55, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'rain') {
    ctx.fillStyle = '#9aa8b8';
    ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.15, s * 0.5, 0, Math.PI * 2); ctx.arc(s * 0.3, -s * 0.2, s * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7fb8e8'; ctx.lineWidth = 1.4;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath(); ctx.moveTo(i * s * 0.45, s * 0.35); ctx.lineTo(i * s * 0.45 - s * 0.15, s * 0.8); ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#b8d9ff';
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.25, -s * 0.25); ctx.lineTo(s, 0); ctx.lineTo(s * 0.25, s * 0.25);
    ctx.lineTo(0, s); ctx.lineTo(-s * 0.25, s * 0.25); ctx.lineTo(-s, 0); ctx.lineTo(-s * 0.25, -s * 0.25);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// ---- Atmospheric horizon depth beyond the top fence ----

function drawHorizonLayers(ctx, weather) {
  const cfg = skyConfig(weather);
  const horizonHex = cfg.stops[cfg.stops.length - 1][1];
  const dreary = weather === 'rain' || weather === 'cloudy';
  const rain = weather === 'rain';

  // Haze factors decrease from back to front; overcast/rain increases haze and flattens contrast.
  const farHaze = rain ? 0.86 : dreary ? 0.82 : 0.74;
  const midHaze = rain ? 0.72 : dreary ? 0.66 : 0.50;
  const nearHaze = rain ? 0.52 : dreary ? 0.45 : 0.24;

  // 1. Far hills (lightest, most hazed toward sky horizon).
  const hills = HORIZON_SILHOUETTES.hills;
  ctx.fillStyle = haze('#3c5348', farHaze, horizonHex);
  ctx.beginPath();
  ctx.moveTo(0, 102);
  ctx.lineTo(hills[0][0], hills[0][1]);
  for (let i = 0; i < hills.length - 1; i++) {
    const mx = (hills[i][0] + hills[i + 1][0]) / 2;
    const my = (hills[i][1] + hills[i + 1][1]) / 2;
    ctx.quadraticCurveTo(hills[i][0], hills[i][1], mx, my);
  }
  const last = hills[hills.length - 1];
  ctx.lineTo(last[0], last[1]);
  ctx.lineTo(W, 102);
  ctx.closePath();
  ctx.fill();

  // Gentle sunlit ridge rim on far hills when sunny.
  if (weather === 'sunny') {
    ctx.strokeStyle = 'rgba(255,232,188,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(hills[0][0], hills[0][1]);
    for (let i = 0; i < hills.length - 1; i++) {
      const mx = (hills[i][0] + hills[i + 1][0]) / 2;
      const my = (hills[i][1] + hills[i + 1][1]) / 2;
      ctx.quadraticCurveTo(hills[i][0], hills[i][1], mx, my);
    }
    ctx.stroke();
  }

  // 2. Mid woodland treeline (medium haze).
  const midBase = haze('#314c33', midHaze, horizonHex);
  const midLit = haze('#5a7a4a', Math.min(0.92, midHaze + 0.06), horizonHex);
  ctx.fillStyle = midBase;
  ctx.fillRect(0, 90, W, 12);
  for (const c of HORIZON_SILHOUETTES.midCrowns) {
    ctx.fillStyle = midBase;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.rx, c.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    if (c.lit && !rain) {
      ctx.fillStyle = midLit;
      ctx.globalAlpha = dreary ? 0.22 : 0.42;
      ctx.beginPath();
      ctx.ellipse(c.x - c.rx * 0.24, c.y - c.ry * 0.26, c.rx * 0.56, c.ry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Soft valley mist band between mid treeline and near hedgerow.
  const mist = ctx.createLinearGradient(0, 82, 0, 100);
  mist.addColorStop(0, 'rgba(255,255,255,0)');
  mist.addColorStop(1, haze(horizonHex, 0, horizonHex).replace('rgb(', 'rgba(').replace(')', dreary ? ',0.22)' : ',0.14)'));
  ctx.fillStyle = mist;
  ctx.fillRect(0, 82, W, 18);

  // 3. Nearer darker tree/bush silhouette row sitting right behind the top fence line.
  const nearBase = haze('#21391f', nearHaze, horizonHex);
  const nearShade = haze('#142514', nearHaze * 0.85, horizonHex);
  const nearLit = haze('#4d7038', Math.min(0.85, nearHaze + 0.08), horizonHex);
  for (const b of HORIZON_SILHOUETTES.nearBushes) {
    ctx.fillStyle = nearBase;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    // Lower-right cool foliage depth.
    ctx.fillStyle = nearShade;
    ctx.globalAlpha = dreary ? 0.25 : 0.40;
    ctx.beginPath();
    ctx.ellipse(b.x + b.rx * 0.22, b.y + b.ry * 0.22, b.rx * 0.62, b.ry * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
    // Upper-left warm canopy dabs.
    ctx.fillStyle = nearLit;
    ctx.globalAlpha = dreary ? 0.16 : 0.36;
    ctx.beginPath();
    ctx.ellipse(b.x - b.rx * 0.26, b.y - b.ry * 0.28, b.rx * 0.50, b.ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawSky(ctx, time, weather, heavy) {
  const cfg = skyConfig(weather);
  const g = ctx.createLinearGradient(0, 0, 0, 120);
  for (const [stop, color] of cfg.stops) g.addColorStop(stop, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 120);

  // Sun with soft multi-ring golden halo positioned in the upper-left sky
  // (clear of both the Mallowmere title and drifting cloud tracks) so sky,
  // shadows, and object highlights all share the single upper-left light source.
  const sx = 432, sy = 30;
  if (cfg.sun) {
    const cornerWarmth = ctx.createRadialGradient(80, 10, 10, 140, 20, 480);
    cornerWarmth.addColorStop(0, 'rgba(255,238,184,0.28)');
    cornerWarmth.addColorStop(1, 'rgba(255,224,150,0)');
    ctx.fillStyle = cornerWarmth;
    ctx.fillRect(0, 0, 660, 120);

    const wideGlow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 180);
    wideGlow.addColorStop(0, 'rgba(255,246,200,0.36)');
    wideGlow.addColorStop(0.5, 'rgba(255,224,150,0.12)');
    wideGlow.addColorStop(1, 'rgba(255,224,150,0)');
    ctx.fillStyle = wideGlow;
    ctx.fillRect(sx - 180, 0, 360, 120);

    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 54);
    halo.addColorStop(0, 'rgba(255,244,190,0.95)');
    halo.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 54, sy - 54, 108, 108);
    ctx.fillStyle = '#fff2c2';
    ctx.beginPath(); ctx.arc(sx, sy, 20, 0, Math.PI * 2); ctx.fill();
  }

  // Drifting painterly clouds — layered puffs with soft lower-right belly shading
  // and warm upper-left sunlit tops.
  for (let i = 0; i < cfg.clouds; i++) {
    const cx = ((time * 0.008 + i * 340) % 1400) - 60;
    const cy = 22 + i * 14;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 50, 12.5, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 28, cy + 3.5, 36, 9.5, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 24, cy + 2.5, 29, 8.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = cfg.cloudColor;
    ctx.fill();
    ctx.clip();

    const bellyGrad = ctx.createLinearGradient(cx - 40, cy - 12, cx + 40, cy + 14);
    if (weather === 'rain') {
      bellyGrad.addColorStop(0, 'rgba(130,148,172,0.18)');
      bellyGrad.addColorStop(0.55, 'rgba(52,62,78,0)');
      bellyGrad.addColorStop(1, 'rgba(22,30,44,0.42)');
    } else if (weather === 'cloudy') {
      bellyGrad.addColorStop(0, 'rgba(255,255,255,0.28)');
      bellyGrad.addColorStop(0.55, 'rgba(200,208,216,0)');
      bellyGrad.addColorStop(1, 'rgba(116,128,142,0.28)');
    } else {
      bellyGrad.addColorStop(0, 'rgba(255,252,238,0.45)');
      bellyGrad.addColorStop(0.55, 'rgba(255,236,205,0)');
      bellyGrad.addColorStop(1, 'rgba(186,132,138,0.24)');
    }
    ctx.fillStyle = bellyGrad;
    ctx.fillRect(cx - 60, cy - 16, 132, 34);
    ctx.restore();
  }

  // Birds — sunny mornings only.
  if (cfg.birds) {
    ctx.strokeStyle = 'rgba(60,40,30,0.68)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const bx = ((time * 0.03 + i * 420) % 1400) - 60;
      const by = 48 + i * 9 + Math.sin(time * 0.002 + i) * 4;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by); ctx.quadraticCurveTo(bx - 3, by - 6, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 6, bx + 8, by);
      ctx.stroke();
    }
  }

  // Layered distant hills, mid treeline, and near bush silhouettes BEFORE fence & ground.
  drawHorizonLayers(ctx, weather);

  if (weather === 'rain') {
    const n = heavy ? 170 : 90;
    ctx.strokeStyle = 'rgba(200,220,255,0.46)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < n; i++) {
      const rx = (i * 53 + time * 0.9) % W;
      const ry = (i * 97 + time * 1.6) % 108;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 15); ctx.stroke();
    }
  }

  // Title banner — crisp over the upper-left sky.
  ctx.fillStyle = cfg.title;
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Mallowmere', 28, 44);
  ctx.fillStyle = cfg.subtitle;
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText('a garden before the Frost Moon', 28, 64);
}

function drawGround(ctx, time, weather) {
  const rain = weather === 'rain';
  const cloudy = weather === 'cloudy';
  const g = ctx.createLinearGradient(0, 96, W * 0.35, H);
  if (rain) {
    g.addColorStop(0, '#5c7c48');
    g.addColorStop(0.45, '#4b6b3a');
    g.addColorStop(1, '#3b562e');
  } else if (cloudy) {
    g.addColorStop(0, '#708e4e');
    g.addColorStop(0.45, '#5f7d41');
    g.addColorStop(1, '#4c6735');
  } else {
    g.addColorStop(0, '#82a055');
    g.addColorStop(0.42, '#6b8b44');
    g.addColorStop(1, '#526d38');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 96, W, H - 96);

  // Pre-rendered offscreen multi-scale grain + regional hue washes (or fallback arrays).
  if (grassTextureCanvas) {
    ctx.drawImage(grassTextureCanvas, 0, 96);
  } else {
    for (const p of groundPatches) {
      const x = p.x * W, y = 100 + p.y * (H - 110);
      ctx.fillStyle = p.kind === 'warm'
        ? 'rgba(190,170,80,0.09)'
        : p.kind === 'cool'
          ? 'rgba(30,78,48,0.10)'
          : 'rgba(110,136,52,0.08)';
      ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const d of grassGrainCoarse) {
      ctx.fillStyle = d.tone === 'sun' ? `rgba(205,192,102,${d.a})` : `rgba(24,52,22,${d.a})`;
      ctx.beginPath(); ctx.ellipse(d.x * W, 96 + d.y * (H - 96), d.rx, d.ry, d.rot, 0, Math.PI * 2); ctx.fill();
    }
    for (const f of grassGrainFine) {
      ctx.fillStyle = f.light ? `rgba(222,212,136,${f.a})` : `rgba(20,44,18,${f.a})`;
      ctx.beginPath(); ctx.arc(f.x * W, 96 + f.y * (H - 96), f.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Wet rain sheen glints across open grass margins.
  if (rain) {
    ctx.fillStyle = 'rgba(196,220,245,0.06)';
    ctx.beginPath(); ctx.ellipse(432, 230, 12, 95, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(260, 628, 140, 6, -0.04, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(660, 630, 130, 5, -0.03, 0, Math.PI * 2); ctx.fill();
  }

  // Dense short grass blades over the ground band.
  ctx.lineWidth = 1.1;
  for (const b of grassBlades) {
    const x = 8 + b.x * (W - 16);
    const y = 104 + b.y * (H - 112);
    ctx.strokeStyle = b.dark
      ? (rain ? 'rgba(26,56,22,0.55)' : 'rgba(38,74,26,0.52)')
      : (rain ? 'rgba(110,150,90,0.42)' : 'rgba(146,182,92,0.48)');
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + b.lean, y - b.h);
    ctx.stroke();
  }

  // Clover drifts along the open margins.
  for (const c of cloverDrifts) {
    const x = 10 + c.x * (W - 20);
    const y = 106 + c.y * (H - 116);
    if (x > 14 && x < 866 && y > 98 && y < 640) continue;
    if (x > 862 && y < 640) continue;
    ctx.fillStyle = c.flower ? (rain ? '#dce4e8' : '#f5f0dc') : 'rgba(150,194,104,0.55)';
    ctx.beginPath(); ctx.arc(x, y, c.r, 0, Math.PI * 2); ctx.fill();
  }

  // Grass tufts along perimeter.
  ctx.strokeStyle = rain ? 'rgba(34,70,28,0.78)' : 'rgba(46,90,32,0.78)';
  ctx.lineWidth = 1.4;
  for (const t of grassTufts) {
    const x = 20 + t.x * (W - 40);
    const y = 110 + t.y * 600;
    if (x > 16 && x < 864 && y > 100 && y < 636) continue;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + t.lean, y - t.h);
    ctx.moveTo(x + 4, y); ctx.lineTo(x + 4 + t.lean * 0.5, y - t.h * 0.8);
    ctx.moveTo(x - 4, y); ctx.lineTo(x - 4 + t.lean * 0.5, y - t.h * 0.7);
    ctx.stroke();
  }

  // Wildflowers along the edges (with subtle 2-tone petals).
  const cols = ['#e86a8a', '#f2c230', '#b07ad8', '#f5f0dc'];
  for (let i = 0; i < 26; i++) {
    const x = 30 + (i * 47) % 1220;
    const y = i % 2 === 0 ? 640 + (i % 3) * 18 : 100 + (i % 4) * 4;
    if (x > 860 && x < 1260 && y < 640) continue;
    ctx.fillStyle = cols[i % cols.length];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#d9a420';
    ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
  }

  // Two butterflies drifting over the grass on dry days.
  if (!rain) {
    for (let i = 0; i < 2; i++) {
      const bx = 100 + ((time * 0.02 + i * 560) % 1050);
      const by = 640 + Math.sin(time * 0.003 + i * 3) * 14 + (i % 2) * 30;
      const flap = Math.sin(time * 0.02 + i) * 0.6;
      ctx.fillStyle = i === 0 ? '#e8a0c0' : '#f2c230';
      ctx.beginPath(); ctx.ellipse(bx - 4, by, 5, 3 + flap * 2, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + 4, by, 5, 3 + flap * 2, 0.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Subtle worn earth & mortar bed along the cross gap under the fitted flagstones.
  ctx.fillStyle = rain ? 'rgba(28,22,16,0.36)' : 'rgba(68,52,32,0.24)';
  ctx.fillRect(425, 112, 14, 496);
  ctx.fillRect(28, 353, 824, 14);

  // Stepping-stone CROSS path: fitted multi-stone cobble clusters with dark
  // grout joints, per-stone value jitter, rock grain speckle, and rain sheen.
  for (const cluster of PATH_STONES) {
    // Dark recessed mortar/grout bed under the fitted stone group.
    ctx.fillStyle = rain ? 'rgba(16,12,12,0.62)' : 'rgba(38,28,16,0.48)';
    for (const sl of cluster.slabs) {
      ctx.save();
      ctx.translate(cluster.cx + sl.ox + 0.8, cluster.cy + sl.oy + 1.1);
      ctx.rotate(sl.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, sl.rx + 1.0, sl.ry + 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Individual stones inside the cluster, separated by visible dark grout lines.
    for (const sl of cluster.slabs) {
      ctx.save();
      ctx.translate(cluster.cx + sl.ox, cluster.cy + sl.oy);
      ctx.rotate(sl.rot);

      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1.8, sl.rx - 0.35), Math.max(1.6, sl.ry - 0.35), 0, 0, Math.PI * 2);
      ctx.fillStyle = rain ? sl.wetCol : sl.dryCol;
      ctx.fill();

      ctx.save();
      ctx.clip();

      // Lower-right cool bevel shade.
      ctx.fillStyle = 'rgba(22,16,14,0.28)';
      ctx.beginPath();
      ctx.ellipse(sl.rx * 0.36, sl.ry * 0.38, sl.rx * 0.75, sl.ry * 0.60, 0, 0, Math.PI * 2);
      ctx.fill();

      // Upper-left warm sunlit bevel (or cool sky-lit sheen in rain).
      ctx.fillStyle = rain ? 'rgba(210,230,252,0.22)' : 'rgba(255,248,228,0.30)';
      ctx.beginPath();
      ctx.ellipse(-sl.rx * 0.30, -sl.ry * 0.34, sl.rx * 0.58, sl.ry * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fine rock mineral speckles.
      for (const sp of sl.specks) {
        ctx.fillStyle = sp.light
          ? `rgba(250,244,228,${sp.alpha.toFixed(3)})`
          : `rgba(26,18,12,${(sp.alpha * 1.15).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sp.dx, sp.dy, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (rain) {
        ctx.fillStyle = 'rgba(222,240,255,0.24)';
        ctx.beginPath();
        ctx.ellipse(-sl.rx * 0.22, -sl.ry * 0.24, sl.rx * 0.44, 1.15, -0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Crisp dark grout outline around each fitted slab.
      ctx.strokeStyle = rain ? 'rgba(14,10,10,0.68)' : 'rgba(38,26,15,0.55)';
      ctx.lineWidth = 0.95;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawBed(ctx, bedIdx, state) {
  const b = bedRect(bedIdx);
  const rain = state.weather === 'rain';

  // Soft multi-layer lower-right contact & cast shadow grounding the raised timber bed.
  drawContactShadow(ctx, b.x + b.w * 0.5, b.y + b.h * 0.5, b.w * 0.54, b.h * 0.56, 0.22, 7, 8);
  ctx.fillStyle = 'rgba(14,16,12,0.14)';
  roundRect(ctx, b.x + 5, b.y + 7, b.w + 3, b.h + 3, 14); ctx.fill();
  ctx.fillStyle = 'rgba(12,10,16,0.22)';
  roundRect(ctx, b.x + 3, b.y + 4, b.w, b.h, 12); ctx.fill();

  // Outer timber frame with diagonal upper-left warm light -> lower-right cool shade.
  const outerGrad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  outerGrad.addColorStop(0, rain ? '#583b24' : '#6e4728');
  outerGrad.addColorStop(0.5, rain ? '#432b19' : '#52341d');
  outerGrad.addColorStop(1, rain ? '#2a1a10' : '#362113');
  ctx.fillStyle = outerGrad;
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();

  // Inner raised timber bevel: lit upper-left, shaded lower-right.
  const innerGrad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  innerGrad.addColorStop(0, rain ? '#704b2d' : '#8b5c34');
  innerGrad.addColorStop(0.48, rain ? '#593a21' : '#6c4525');
  innerGrad.addColorStop(1, rain ? '#3c2516' : '#4b2f1a');
  ctx.fillStyle = innerGrad;
  roundRect(ctx, b.x + 3.5, b.y + 3.5, b.w - 7, b.h - 7, 9); ctx.fill();

  // Wood grain streaks along the 4 timber frame planks (top/bottom horizontal, left/right vertical).
  drawWoodGrain(ctx, b.x + 8, b.y + 1, b.w - 16, 7, 'h', bedIdx * 4 + 1, 1);
  drawWoodGrain(ctx, b.x + 8, b.y + b.h - 8, b.w - 16, 7, 'h', bedIdx * 4 + 2, 1);
  drawWoodGrain(ctx, b.x + 1, b.y + 8, 7, b.h - 16, 'v', bedIdx * 4 + 3, 1);
  drawWoodGrain(ctx, b.x + b.w - 8, b.y + 8, 7, b.h - 16, 'v', bedIdx * 4 + 4, 1);

  // Crisp upper-left sunlit timber lip & lower-right cool shadow rim.
  ctx.strokeStyle = rain ? 'rgba(205,224,248,0.16)' : 'rgba(255,224,168,0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(b.x + 10, b.y + 2); ctx.lineTo(b.x + b.w - 12, b.y + 2);
  ctx.moveTo(b.x + 2, b.y + 10); ctx.lineTo(b.x + 2, b.y + b.h - 12);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(14,8,12,0.36)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(b.x + 12, b.y + b.h - 1.5); ctx.lineTo(b.x + b.w - 10, b.y + b.h - 1.5);
  ctx.moveTo(b.x + b.w - 1.5, b.y + 12); ctx.lineTo(b.x + b.w - 1.5, b.y + b.h - 10);
  ctx.stroke();

  // Recessed interior loam + wood dividers.
  const soil = ctx.createLinearGradient(b.x, b.y, b.x + b.w * 0.5, b.y + b.h);
  soil.addColorStop(0, rain ? '#4d2f1a' : '#6c4327');
  soil.addColorStop(1, rain ? '#321d0f' : '#482b16');
  ctx.fillStyle = soil;
  roundRect(ctx, b.x + 8, b.y + 8, b.w - 16, b.h - 16, 7); ctx.fill();

  // Interior shadow cast onto the soil from the upper-left raised timber lip.
  ctx.save();
  roundRect(ctx, b.x + 8, b.y + 8, b.w - 16, b.h - 16, 7);
  ctx.clip();
  ctx.strokeStyle = 'rgba(12,6,2,0.34)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(b.x + 8, b.y + 10); ctx.lineTo(b.x + b.w - 8, b.y + 10);
  ctx.moveTo(b.x + 10, b.y + 8); ctx.lineTo(b.x + 10, b.y + b.h - 8);
  ctx.stroke();

  // Furrows + precomputed loam grain + directional brush flecks.
  ctx.strokeStyle = 'rgba(36,18,6,0.32)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    const fy = b.y + 8 + (i * (b.h - 16)) / 6;
    ctx.beginPath();
    ctx.moveTo(b.x + 10, fy);
    ctx.lineTo(b.x + b.w - 10, fy);
    ctx.stroke();
  }
  for (const f of bedFurrowFlecks) {
    const fx = b.x + 10 + f.x * (b.w - 24);
    const fy = b.y + 10 + f.y * (b.h - 20);
    ctx.strokeStyle = f.light
      ? `rgba(232,192,138,${f.a.toFixed(3)})`
      : `rgba(20,10,4,${f.a.toFixed(3)})`;
    ctx.lineWidth = f.w;
    ctx.beginPath();
    ctx.moveTo(fx, fy); ctx.lineTo(fx + f.len, fy + f.dy);
    ctx.stroke();
  }
  for (const p of grain) {
    const gx = b.x + 10 + p.x * (b.w - 20);
    const gy = b.y + 10 + p.y * (b.h - 20);
    ctx.fillStyle = p.warm ? 'rgba(235,196,142,1)' : 'rgba(20,10,4,1)';
    ctx.globalAlpha = p.a;
    ctx.beginPath(); ctx.arc(gx, gy, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Bed label, drawn AFTER the per-plot soil patches so no corner plot covers it.
function drawBedLabel(ctx, bedIdx) {
  const b = bedRect(bedIdx);
  ctx.fillStyle = 'rgba(22,12,4,0.55)';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`BED ${bedIdx + 1}`, b.x + 15, b.y + 23);
  ctx.fillStyle = '#e8d9b0';
  ctx.fillText(`BED ${bedIdx + 1}`, b.x + 14, b.y + 22);
}

// Per-plot soil: wet soil is dark, rich and glossy; dry soil is pale, dusty
// and cracked — plus per-plot value variation, fine grain, directional furrow
// stroke flecks, and rain-consistent wet specular streaks.
function drawSoilPatch(ctx, plot, plotIdx, rect, weather) {
  const wet = plot.moisture >= 50;
  const rain = weather === 'rain';
  const pdata = PLOT_SOIL_DATA[plotIdx];

  // Base plot earth with slight per-plot value & warmth variation + upper-left->lower-right modeling.
  const baseHex = wet ? (rain ? '#2a190c' : '#33200f') : '#8a5f38';
  const [br, bg, bb] = parseHex(baseHex);
  const dv = wet ? pdata.valShift * 0.55 : pdata.valShift;
  const topLeftCol = rgbStr(br + dv + pdata.warmShift + 5, bg + dv + 3, bb + dv);
  const botRightCol = rgbStr(br + dv - 6, bg + dv - 5, bb + dv - 3);
  const pg = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
  pg.addColorStop(0, topLeftCol);
  pg.addColorStop(1, botRightCol);
  ctx.fillStyle = pg;
  roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
  ctx.fill();

  ctx.save();
  roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
  ctx.clip();

  // Tilled furrows: lit upper ridge + dark groove below.
  for (let i = 0; i < 4; i++) {
    const fy = rect.y + 16 + i * ((rect.h - 26) / 3);
    ctx.strokeStyle = wet ? 'rgba(214,168,116,0.13)' : 'rgba(244,210,156,0.22)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(rect.x + 5, fy - 2.4);
    ctx.quadraticCurveTo(rect.x + rect.w / 2, fy - 0.6, rect.x + rect.w - 5, fy - 2.4);
    ctx.stroke();
    ctx.strokeStyle = wet ? 'rgba(6,3,1,0.44)' : 'rgba(70,40,18,0.38)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(rect.x + 5, fy + 1.6);
    ctx.quadraticCurveTo(rect.x + rect.w / 2, fy + 3.4, rect.x + rect.w - 5, fy + 1.6);
    ctx.stroke();
  }

  // Pre-rendered soil texture tile (fine stipple + furrow flecks) + per-plot directional flecks.
  if (soilTextureTile) {
    ctx.globalAlpha = wet ? 0.65 : 0.85;
    ctx.drawImage(
      soilTextureTile,
      pdata.tileOx, pdata.tileOy, rect.w, rect.h,
      rect.x, rect.y, rect.w, rect.h
    );
    ctx.globalAlpha = 1;
  }
  for (const fl of pdata.flecks) {
    const fx = rect.x + fl.x * rect.w;
    const fy = rect.y + fl.y * rect.h;
    ctx.strokeStyle = fl.light
      ? `rgba(242,206,154,${(wet ? fl.a * 0.7 : fl.a).toFixed(3)})`
      : `rgba(16,8,2,${fl.a.toFixed(3)})`;
    ctx.lineWidth = fl.w;
    ctx.beginPath();
    ctx.moveTo(fx, fy); ctx.lineTo(fx + fl.len, fy + fl.dy);
    ctx.stroke();
  }
  for (const cr of pdata.crumbs) {
    const gx = rect.x + cr.x * rect.w;
    const gy = rect.y + cr.y * rect.h;
    ctx.fillStyle = cr.dark
      ? `rgba(10,4,1,${(cr.a * 1.3).toFixed(3)})`
      : `rgba(255,222,172,${(wet ? cr.a * 0.75 : cr.a).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(gx, gy, cr.r, 0, Math.PI * 2); ctx.fill();
  }

  if (wet) {
    // Soft gradient wet-earth moisture pool & upper-left sky sheen (feathered, never a hard saucer).
    const poolX = rect.x + rect.w * 0.5, poolY = rect.y + rect.h - 11;
    ctx.save();
    ctx.translate(poolX, poolY);
    ctx.scale(1, 9 / (rect.w * 0.46));
    const poolGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rect.w * 0.46);
    poolGrad.addColorStop(0, 'rgba(22,30,58,0.26)');
    poolGrad.addColorStop(0.6, 'rgba(28,38,72,0.12)');
    poolGrad.addColorStop(1, 'rgba(28,38,72,0)');
    ctx.fillStyle = poolGrad;
    ctx.beginPath(); ctx.arc(0, 0, rect.w * 0.46, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Upper-left soft wet highlight sheen.
    const sheenX = rect.x + rect.w * 0.32, sheenY = rect.y + 13;
    ctx.save();
    ctx.translate(sheenX, sheenY);
    ctx.scale(1, 6 / (rect.w * 0.34));
    const shG = ctx.createRadialGradient(0, 0, 1, 0, 0, rect.w * 0.34);
    shG.addColorStop(0, rain ? 'rgba(218,236,255,0.14)' : 'rgba(228,240,255,0.10)');
    shG.addColorStop(1, 'rgba(228,240,255,0)');
    ctx.fillStyle = shG;
    ctx.beginPath(); ctx.arc(0, 0, rect.w * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (rain) {
      // Soft low-alpha white-blue specular streaks aligned toward upper-left along wet furrows.
      for (const rs of pdata.rainStreaks) {
        ctx.fillStyle = `rgba(212,232,255,${rs.a.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(rect.x + rs.x * rect.w, rect.y + rs.y * rect.h, rs.rx, rs.ry, -0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Sun-baked cracks on dry plots (dark crevice + faint lit dust lip).
    for (const segs of pdata.cracks) {
      ctx.strokeStyle = 'rgba(56,32,14,0.52)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(rect.x + segs[0].x * rect.w, rect.y + segs[0].y * rect.h);
      for (let s = 1; s < segs.length; s++) {
        ctx.lineTo(rect.x + segs[s].x * rect.w, rect.y + segs[s].y * rect.h);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---- Per-species organic silhouettes: layered clusters, 3 variants + per-plot RNG ----
// All plant geometry below draws in local coordinates anchored at (0, 0) = plant base.

function drawSprout(ctx, crop, pal, pinfo, spec, sway) {
  const lv = plantLightVec(pinfo);
  const r = spec.r;
  const v = spec.variant;
  const j = (k, amp) => (r[k] * 2 - 1) * amp;
  const leafKind = crop.key === 'pepper' ? 'lance' : crop.key === 'dewberry' ? 'round' : 'cotyledon';
  const widMul = crop.key === 'pepper' ? 0.34 : crop.key === 'moonmelon' ? 0.56 : 0.48;

  // Tiny dark earth-emergence collar at root base.
  ctx.fillStyle = 'rgba(20,10,4,0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 4.2, 1.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (v === 0) {
    // Variant 0: left-arching tender shoot + short low side-stem, 3 uneven leaves.
    const topX = -3.4 + j(0, 1.4) + sway * 0.18;
    const topY = -14.5 - r[1] * 2.8;
    drawTaperedVolume(ctx, 0, 0.5, 2.8, -1.2 + j(2, 1), topY * 0.52, topX, topY, 1.3, pal.sproutBase, pal.sproutShade, pal.sproutLight, lv);
    drawTaperedVolume(ctx, 0.4, -1.5, 2.0, 2.2, -5.5, 3.8 + j(3, 1), -9.2 - r[4] * 2, 1.1, pal.sproutBase, pal.sproutShade, pal.sproutLight, lv);

    // Back smaller leaf, large primary left cotyledon, medium right leaf, tiny unfurling bud.
    drawOrganicLeaf(ctx, 3.6 + j(3, 1), -9.0 - r[4] * 2, 7.6 + r[5] * 2.2, (7.6 + r[5] * 2.2) * widMul, -0.42 + j(6, 0.16), 1.4, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 0.92, lv);
    drawOrganicLeaf(ctx, topX, topY + 0.6, 10.8 + r[7] * 2.4, (10.8 + r[7] * 2.4) * widMul, -2.58 + j(8, 0.18), -1.8, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 1, lv);
    drawOrganicLeaf(ctx, topX + 0.5, topY, 6.2 + r[9] * 1.8, (6.2 + r[9] * 1.8) * widMul * 0.85, -0.95 + j(10, 0.18), 0.9, pal.sproutLight, pal.sproutBase, '#f7fad2', leafKind, 1, lv);
  } else if (v === 1) {
    // Variant 1: taller graceful S-curved seedling with 3 staggered uneven leaves + plumule tip.
    const topX = 2.6 + j(0, 1.5) + sway * 0.2;
    const topY = -16.2 - r[1] * 3.0;
    drawTaperedVolume(ctx, 0, 0.5, 2.9, -2.4 + j(2, 1.1), topY * 0.48, topX, topY, 1.2, pal.sproutBase, pal.sproutShade, pal.sproutLight, lv);

    const midX = -1.2 + j(3, 0.8), midY = topY * 0.58;
    drawOrganicLeaf(ctx, midX, midY, 8.8 + r[4] * 2.2, (8.8 + r[4] * 2.2) * widMul, -2.68 + j(5, 0.16), -1.5, pal.sproutShade, 'rgba(14,36,14,0.45)', pal.sproutBase, leafKind, 0.90, lv);
    drawOrganicLeaf(ctx, topX - 0.6, topY + 2.4, 11.2 + r[6] * 2.4, (11.2 + r[6] * 2.4) * widMul, -0.35 + j(7, 0.18), 1.8, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 1, lv);
    drawOrganicLeaf(ctx, topX, topY, 7.8 + r[8] * 2.0, (7.8 + r[8] * 2.0) * widMul, -2.18 + j(9, 0.16), -1.0, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 1, lv);
    drawOrganicLeaf(ctx, topX + 0.3, topY - 0.4, 4.8 + r[10] * 1.4, 2.1, -1.35 + j(11, 0.15), 0.7, pal.sproutLight, pal.sproutBase, '#fafde0', leafKind, 1, lv);
  } else {
    // Variant 2: clumped twin-shoot seedling with 4 uneven asymmetric leaves.
    const xA = -3.8 + j(0, 1.2) + sway * 0.16, yA = -13.4 - r[1] * 2.6;
    const xB = 3.6 + j(2, 1.2) + sway * 0.14, yB = -10.8 - r[3] * 2.4;
    drawTaperedVolume(ctx, -0.4, 0.5, 2.6, -2.2, yA * 0.55, xA, yA, 1.2, pal.sproutBase, pal.sproutShade, pal.sproutLight, lv);
    drawTaperedVolume(ctx, 1.4, 0.6, 2.2, 2.8, yB * 0.55, xB, yB, 1.1, pal.sproutBase, pal.sproutShade, pal.sproutLight, lv);

    drawOrganicLeaf(ctx, xB, yB + 0.8, 6.8 + r[4] * 1.8, (6.8 + r[4] * 1.8) * widMul, 0.12 + j(5, 0.16), 1.3, pal.sproutShade, 'rgba(14,36,14,0.45)', pal.sproutBase, leafKind, 0.86, lv);
    drawOrganicLeaf(ctx, xB - 0.4, yB, 9.4 + r[6] * 2.0, (9.4 + r[6] * 2.0) * widMul, -0.58 + j(7, 0.16), 1.4, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 1, lv);
    drawOrganicLeaf(ctx, xA, yA + 0.6, 11.4 + r[8] * 2.2, (11.4 + r[8] * 2.2) * widMul, -2.52 + j(9, 0.18), -1.7, pal.sproutBase, pal.sproutShade, pal.sproutLight, leafKind, 1, lv);
    drawOrganicLeaf(ctx, xA + 0.6, yA - 0.3, 7.2 + r[10] * 1.8, (7.2 + r[10] * 1.8) * widMul * 0.88, -1.12 + j(11, 0.16), 0.9, pal.sproutLight, pal.sproutBase, '#fafde0', leafKind, 1, lv);
  }
}

// Curved scimitar-shaped Sunbean pod with 3 seed swellings, calyx cap & world-consistent 3-tone shading.
function drawSunbeanPod(ctx, px, py, len, wid, bend, pal, lv) {
  // Delicate pedicel stem attaching pod into leaf axil.
  drawTaperedVolume(ctx, px - bend * 0.25, py - 6.5, 1.8, px - bend * 0.1, py - 3.2, px, py, 1.3, '#4a7a2e', '#264718', '#86b858', lv);

  const tipX = px + bend;
  const tipY = py + len;
  const tracePod = () => {
    ctx.beginPath();
    ctx.moveTo(px, py);
    // Concave dorsal seam + convex 3-seed ventral belly tapering to a tiny curved beak.
    ctx.bezierCurveTo(px - wid * 1.05 + bend * 0.15, py + len * 0.28, px - wid * 0.85 + bend * 0.55, py + len * 0.76, tipX, tipY);
    ctx.quadraticCurveTo(tipX + wid * 0.32, tipY - len * 0.08, px + wid * 0.92 + bend * 0.62, py + len * 0.70);
    ctx.bezierCurveTo(px + wid * 1.18 + bend * 0.38, py + len * 0.44, px + wid * 0.95 + bend * 0.12, py + len * 0.16, px, py);
    ctx.closePath();
  };

  ctx.save();
  tracePod();
  ctx.fillStyle = pal.fruitBase;
  ctx.fill();
  ctx.clip();

  // Lower-right cool amber-ochre shadow along the shaded longitudinal side.
  const shX = -lv.lx * wid * 0.65, shY = -lv.ly * 2.2;
  ctx.fillStyle = pal.fruitShade;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.ellipse(px + bend * 0.44 + shX * 0.9, py + len * 0.54 + shY, wid * 0.95, len * 0.48, -bend * 0.03, 0, Math.PI * 2);
  ctx.fill();

  // Warm sunlit golden highlight ribbon & subtle plump bean-seed swells.
  ctx.fillStyle = pal.fruitLight;
  ctx.globalAlpha = 0.68;
  ctx.beginPath();
  ctx.ellipse(px + bend * 0.34 + lv.lx * wid * 0.45, py + len * 0.42 + lv.ly * 1.2, wid * 0.56, len * 0.36, -bend * 0.03, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.38;
  ctx.fillStyle = '#fffbe0';
  for (const frac of [0.27, 0.50, 0.72]) {
    const sx = px + bend * frac * 0.75 + lv.lx * wid * 0.28;
    const sy = py + len * frac;
    ctx.beginPath();
    ctx.ellipse(sx, sy, wid * 0.36, len * 0.085, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  tracePod();
  ctx.strokeStyle = 'rgba(56,32,6,0.38)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // 2-tone green calyx hood cradling the top of the pod.
  ctx.fillStyle = '#2f581b';
  ctx.beginPath();
  ctx.moveTo(px - 3.4, py + 1.2);
  ctx.quadraticCurveTo(px, py - 2.6, px + 3.4, py + 1.2);
  ctx.quadraticCurveTo(px + 1.2, py + 2.8, px, py + 0.8);
  ctx.quadraticCurveTo(px - 1.2, py + 2.8, px - 3.4, py + 1.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#82b650';
  ctx.beginPath();
  ctx.arc(px + lv.lx * 1.1, py - 0.3, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

// Winged papilionaceous bean blossom (never a plain circle).
function drawBeanBlossom(ctx, bx, by, pal, lv, tilt) {
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(tilt);
  // Shaded keel & lower wing petals.
  ctx.fillStyle = pal.fruitShade;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-5.2, 1.2, -3.6, 4.4);
  ctx.quadraticCurveTo(0, 3.2, 3.8, 4.2);
  ctx.quadraticCurveTo(5.2, 1.0, 0, 0);
  ctx.fill();
  // Upper banner petal (lit warm butter-gold).
  ctx.fillStyle = pal.fruitBase;
  ctx.beginPath();
  ctx.moveTo(-4.4, 0.8);
  ctx.quadraticCurveTo(-5.4, -5.2, 0, -5.6);
  ctx.quadraticCurveTo(5.4, -5.2, 4.4, 0.8);
  ctx.quadraticCurveTo(0, 2.2, -4.4, 0.8);
  ctx.fill();
  ctx.fillStyle = pal.fruitLight;
  ctx.beginPath();
  ctx.ellipse(lv.lx * 1.4, -2.4, 2.8, 2.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8c5e14';
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 1.5, 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSunbean(ctx, stage, sway, plot, time, pal, pinfo, spec) {
  const lv = plantLightVec(pinfo);
  const r = spec.r;
  const v = spec.variant;
  const j = (k, amp) => (r[k] * 2 - 1) * amp;

  const h = (stage === 1 ? 26 : stage === 2 ? 46 : 61) + r[0] * 4.5;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    const rg = ctx.createRadialGradient(-2 * lv.flipSign, -h * 0.58, 4, 0, -h * 0.56, 36);
    rg.addColorStop(0, `rgba(248,206,68,${(0.14 + pulse * 0.10).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(248,206,68,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, -h * 0.56, 36, 0, Math.PI * 2); ctx.fill();
  }

  // Variant stalk skeletons:
  // v0 = main stalk + shorter left companion shoot (left-heavy cluster)
  // v1 = tall S-curved central spire + high upper-right lateral branch
  // v2 = low-forking twin-crown stalks
  const mainTopX = (v === 0 ? 2.5 : v === 1 ? -1.8 : -7.5) + j(1, 2.2) + sway * 0.65;
  const mainMidX = (v === 0 ? -3.5 : v === 1 ? 4.2 : -5.0) + j(2, 1.8) + sway * 0.32;
  const secBaseY = v === 1 ? -h * 0.44 : v === 2 ? -11 : -5;
  const secTopX = (v === 0 ? -10.5 : v === 1 ? 11.5 : 9.5) + j(3, 2.0) + sway * 0.52;
  const secTopY = v === 0 ? -h * 0.68 : v === 1 ? -h * 0.78 : -h * 0.84;

  // 1. Back/deep foliage cluster (asymmetric, with soft edge variation).
  const backCount = stage === 1 ? 3 : stage === 2 ? 6 : 8;
  for (let i = 0; i < backCount; i++) {
    const t = (i + 0.4) / backCount;
    const by = -7 - t * (h - 10) + j(4 + i, 2.4);
    const bx = mainMidX * t + (i % 2 === 0 ? -4.5 : 4.2) + (v === 0 ? -2.5 : v === 1 ? 1.5 : 0);
    const side = (i + v) % 2 === 0 ? -1 : 1;
    const ang = (side < 0 ? -Math.PI + 0.42 : -0.42) + side * t * 0.25 + j(12 + i, 0.22);
    const len = (stage === 1 ? 11 : 14.5) * (1.06 - t * 0.24) + r[20 + i] * 3.2;
    const edgeSoft = i === 0 || i === backCount - 1 ? 0.78 : 0.94;
    drawOrganicLeaf(
      ctx, bx, by, len, len * 0.50, ang, side * 1.8,
      i % 2 === 0 ? pal.leafBack : pal.leafShade, pal.leafDeep, pal.leafBase,
      'broad', edgeSoft, lv
    );
  }

  // 2. Upright 3-tone tapered stalks.
  drawTaperedVolume(ctx, 0, 0.5, stage === 1 ? 3.4 : 4.3, mainMidX, -h * 0.52, mainTopX, -h, 1.6, '#4c7d2f', '#254517', '#8ec05d', lv);
  if (stage >= 2 || v === 2) {
    const sx0 = v === 1 ? mainMidX * 0.75 : (v === 0 ? -1.2 : 1.0);
    drawTaperedVolume(
      ctx, sx0, secBaseY, stage === 1 ? 2.4 : 3.1,
      (sx0 + secTopX) * 0.52, (secBaseY + secTopY) * 0.52,
      secTopX, secTopY, 1.4, '#46742b', '#223f15', '#82b454', lv
    );
  }

  // 3. Mid-canopy broad alternating & clustered leaves along both stalks.
  const midCount = stage === 1 ? 4 : stage === 2 ? 7 : 9;
  for (let i = 0; i < midCount; i++) {
    const t = i / Math.max(1, midCount - 1);
    const onSec = stage >= 2 && i % 3 === 1;
    const stemX = onSec
      ? secTopX * (0.45 + 0.5 * t)
      : (1 - t) * (1 - t) * 0 + 2 * (1 - t) * t * mainMidX + t * t * mainTopX;
    const stemY = onSec
      ? secBaseY + (secTopY - secBaseY) * (0.35 + 0.6 * t)
      : -8 - t * (h - 11);
    const bias = v === 0 ? -1 : v === 1 ? 1 : (i % 2 === 0 ? -1 : 1);
    const side = i % 2 === 0 ? -1 : (i % 4 === 3 ? bias : 1);
    const ang = (side < 0 ? -2.62 : -0.52) + j(28 + i, 0.24) + (t > 0.75 ? side * 0.35 : 0);
    const len = (stage === 1 ? 12.2 : 15.6) * (1.08 - t * 0.26) + r[37 + i] * 2.8;
    const fill = side * lv.flipSign < 0 ? pal.leafAlt : pal.leafBase;
    drawOrganicLeaf(ctx, stemX, stemY, len, len * 0.52, ang, side * -1.9, fill, pal.leafShade, pal.leafLight, 'broad', 1, lv, i % 3 === 0);
  }

  // 4. Blossoms (stage 2) or hanging curved bean pods (stage 3) NESTLED inside foliage.
  const podAnchors = v === 0
    ? [[-11 + sway * 0.4, -h * 0.56, 17.5, -2.6], [-4 + sway * 0.45, -h * 0.46, 19.0, -1.8], [5 + sway * 0.5, -h * 0.68, 16.5, 2.2], [-1 + sway * 0.55, -h * 0.76, 15.0, -1.5]]
    : v === 1
      ? [[10 + sway * 0.5, -h * 0.66, 18.0, 2.5], [4 + sway * 0.52, -h * 0.56, 19.2, 1.6], [-7 + sway * 0.42, -h * 0.44, 17.0, -2.4], [1 + sway * 0.58, -h * 0.80, 14.8, 1.8], [13 + sway * 0.48, -h * 0.52, 15.5, 2.8]]
      : [[-10 + sway * 0.48, -h * 0.64, 18.2, -2.4], [-2 + sway * 0.45, -h * 0.50, 18.8, -1.2], [8 + sway * 0.46, -h * 0.60, 17.6, 2.4], [12 + sway * 0.44, -h * 0.46, 15.8, 2.6]];

  if (stage === 2) {
    const nBlossoms = 3 + (r[48] > 0.5 ? 1 : 0);
    for (let i = 0; i < nBlossoms; i++) {
      const a = podAnchors[i];
      drawBeanBlossom(ctx, a[0] + j(49 + i, 2), a[1] - 4 + j(53 + i, 2), pal, lv, j(57 + i, 0.35));
    }
  } else if (stage === 3) {
    for (let i = 0; i < podAnchors.length; i++) {
      const a = podAnchors[i];
      const px = a[0] + j(49 + i, 1.8);
      const py = a[1] + j(54 + i, 2.2);
      const plen = a[2] + (r[58 + i] - 0.5) * 2.6;
      drawSunbeanPod(ctx, px, py, plen, 4.6 + r[i] * 0.7, a[3], pal, lv);
    }
  }

  // 5. Front overlapping sunlit leaves draping partially across pod crowns/stems & crown tip!
  const frontSpots = stage === 1
    ? [[mainTopX, -h + 1, 10.5, -2.15, -1.2], [mainTopX, -h + 0.5, 9.6, -0.95, 1.2]]
    : v === 0
      ? [[-9 + sway * 0.42, -h * 0.60, 13.8, -2.45, -1.8], [1 + sway * 0.46, -h * 0.52, 13.2, -0.45, 1.9], [3 + sway * 0.52, -h * 0.72, 12.2, -0.62, 1.5], [mainTopX, -h + 1, 11.0, -2.18, -1.3], [mainTopX + 0.5, -h, 9.8, -0.92, 1.1]]
      : v === 1
        ? [[8 + sway * 0.50, -h * 0.70, 13.6, -0.42, 1.8], [-2 + sway * 0.44, -h * 0.48, 14.0, -2.55, -1.8], [6 + sway * 0.48, -h * 0.56, 12.6, -0.25, 2.0], [mainTopX, -h + 1, 11.2, -2.12, -1.2], [mainTopX + 0.6, -h, 9.6, -0.88, 1.2]]
        : [[-8 + sway * 0.48, -h * 0.68, 13.5, -2.48, -1.7], [0 + sway * 0.45, -h * 0.55, 13.0, -1.85, -1.4], [9 + sway * 0.46, -h * 0.64, 13.2, -0.48, 1.8], [secTopX, secTopY + 1, 10.4, -0.85, 1.2], [mainTopX, -h + 1, 10.8, -2.15, -1.2]];

  for (let i = 0; i < frontSpots.length; i++) {
    const [fx, fy, flen, fang, fcurl] = frontSpots[i];
    const isTop = i >= frontSpots.length - 2;
    drawOrganicLeaf(
      ctx, fx + j(16 + i, 1.2), fy + j(22 + i, 1.2),
      flen + r[30 + i] * 1.8, (flen + r[30 + i] * 1.8) * 0.50,
      fang + j(35 + i, 0.14), fcurl,
      isTop ? pal.leafAlt : pal.leafBase, pal.leafShade, pal.leafLight,
      'broad', 1, lv, i === 0
    );
  }
}

// Tight cluster of small 3-tone round dewberry drupelets tucked inside a shaded leaf pocket.
function drawDewberryCluster(ctx, cx, cy, scaleMul, pal, lv, r, rOff) {
  // Deep foliage cave shadow behind the berry cluster so berries sit tucked in shade.
  ctx.fillStyle = pal.leafDeep;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.ellipse(cx, cy - 0.5, 8.8 * scaleMul, 7.2 * scaleMul, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const offsets = [
    [-3.6, -2.2, 3.3], [3.5, -2.0, 3.2], [0.2, -3.6, 3.1],
    [-4.2, 2.0, 3.7], [4.0, 2.2, 3.6], [-0.2, 1.2, 4.1], [0.4, 5.0, 3.5],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const jx = cx + (offsets[i][0] + (r[(rOff + i) % 64] - 0.5) * 1.3) * scaleMul;
    const jy = cy + (offsets[i][1] + (r[(rOff + i + 9) % 64] - 0.5) * 1.2) * scaleMul;
    const jr = offsets[i][2] * scaleMul * (0.92 + r[(rOff + i + 17) % 64] * 0.18);
    const backBerry = i < 3;

    ctx.fillStyle = backBerry ? pal.fruitShade : pal.fruitBase;
    ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.fill();

    // Lower-right cool plum-indigo shadow crescent.
    ctx.fillStyle = 'rgba(26,6,46,0.56)';
    ctx.beginPath();
    ctx.arc(jx - lv.lx * jr * 0.34, jy - lv.ly * jr * 0.34, jr * 0.74, 0, Math.PI * 2);
    ctx.fill();

    if (!backBerry) {
      ctx.fillStyle = pal.fruitBase;
      ctx.beginPath();
      ctx.arc(jx + lv.lx * jr * 0.16, jy + lv.ly * jr * 0.16, jr * 0.70, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(226,178,255,0.55)';
      ctx.beginPath();
      ctx.arc(jx + lv.lx * jr * 0.38, jy + lv.ly * jr * 0.38, jr * 0.40, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,250,255,0.68)';
      ctx.beginPath();
      ctx.arc(jx + lv.lx * jr * 0.46, jy + lv.ly * jr * 0.46, Math.max(0.85, jr * 0.24), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(22,5,38,0.38)';
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawBrambleBlossom(ctx, fx, fy, lv) {
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - 0.3;
    const px = fx + Math.cos(a) * 4.0, py = fy + Math.sin(a) * 3.7;
    const lit = (Math.cos(a) * lv.lx + Math.sin(a) * lv.ly) > -0.1;
    ctx.fillStyle = lit ? '#faf5e8' : '#d8cfc0';
    ctx.beginPath();
    ctx.ellipse(px, py, 2.9, 2.3, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#bd8616';
  ctx.beginPath(); ctx.arc(fx - lv.lx * 0.4, fy - lv.ly * 0.4, 2.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fae060';
  ctx.beginPath(); ctx.arc(fx + lv.lx * 0.4, fy + lv.ly * 0.4, 1.4, 0, Math.PI * 2); ctx.fill();
}

function drawDewberry(ctx, stage, sway, plot, time, pal, pinfo, spec) {
  // Low mounding bramble bush: dense asymmetric dome of small rounded serrated leaves
  // + clusters of small round berries tucked in the dome's shade.
  const lv = plantLightVec(pinfo);
  const r = spec.r;
  const v = spec.variant;
  const j = (k, amp) => (r[k] * 2 - 1) * amp;

  const rx = (stage === 1 ? 17 : stage === 2 ? 26 : 34) + r[0] * 3;
  const ry = (stage === 1 ? 16 : stage === 2 ? 25 : 32) + r[1] * 3;
  // Asymmetric mound profile per variant:
  // v0 = left-crested cushion sloping into low right runner
  // v1 = right-peaked bramble hummock with low creeping left flank
  // v2 = wide low double-humped saddle mat
  const peakShiftX = v === 0 ? -9.5 : v === 1 ? 8.5 : -1.5;
  const domeProfile = (frac) => {
    if (v === 0) return 1.18 - frac * 0.50;
    if (v === 1) return 0.68 + frac * 0.52;
    return 0.96 - 0.26 * Math.exp(-Math.pow((frac - 0.5) * 4.2, 2)) + 0.14;
  };

  // 1. Short arching woody bramble canes glimpsed at the base of the mound.
  const caneEnds = v === 0
    ? [[-rx * 0.68, -ry * 0.56], [-6, -ry * 0.78], [rx * 0.90, -ry * 0.24]]
    : v === 1
      ? [[-rx * 0.88, -ry * 0.26], [6, -ry * 0.78], [rx * 0.68, -ry * 0.54]]
      : [[-rx * 0.86, -ry * 0.42], [2, -ry * 0.56], [rx * 0.84, -ry * 0.40]];
  const nCanes = stage === 1 ? 2 : 3;
  for (let c = 0; c < nCanes; c++) {
    const [tx, ty] = caneEnds[c];
    drawTaperedVolume(ctx, (c - 1) * 2, 0.5, 3.0, tx * 0.48, ty * 0.85, tx + sway * 0.25, ty, 1.3, '#633e2c', '#351d13', '#96664a', lv);
  }

  // Soft interior shadow cushion so the mound reads as a dense, solid leafy dome (never bare sticks).
  ctx.fillStyle = pal.leafDeep;
  ctx.globalAlpha = 0.86;
  ctx.beginPath();
  ctx.ellipse(peakShiftX * 0.55 + sway * 0.15, -ry * 0.40, rx * 0.78, ry * 0.42, v === 0 ? -0.10 : v === 1 ? 0.10 : 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // 2. Back & outer-fringe rounded bramble leaves (with reduced-alpha edge leaves).
  const backLeaves = stage === 1 ? 6 : stage === 2 ? 10 : 14;
  for (let i = 0; i < backLeaves; i++) {
    const frac = i / Math.max(1, backLeaves - 1);
    const a = Math.PI * (1.02 - frac * 1.04);
    const stretchX = (v === 0 && frac > 0.70) || (v === 1 && frac < 0.30) ? 1.16 : v === 2 ? 1.10 : 1.0;
    const hMul = domeProfile(frac);
    const lx = Math.cos(a) * rx * 0.84 * stretchX + peakShiftX * Math.sin(a) * 0.55 + sway * 0.2 + j(2 + i, 2.2);
    const ly = -Math.sin(a) * ry * 0.86 * hMul - 3 + j(16 + i, 2.0);
    const outAng = Math.atan2(ly + 6, lx - peakShiftX * 0.3) + j(30 + i, 0.28);
    const len = (stage === 1 ? 9.5 : 11.8) + r[(44 + i) % 64] * 3.0;
    const alpha = (i === 0 || i === backLeaves - 1 || i % 5 === 2) ? 0.78 : 0.95;
    drawOrganicLeaf(
      ctx, lx * 0.65, ly * 0.74 - 2, len, len * 0.58, outAng, (frac - 0.5) * 2.2,
      i % 2 === 0 ? pal.leafBack : pal.leafShade, pal.leafDeep, pal.leafBase,
      'round', alpha, lv, i % 3 === 0
    );
  }

  // 3. Mid-dome dense cushion of small rounded bramble leaves.
  const midLeaves = stage === 1 ? 5 : stage === 2 ? 9 : 12;
  for (let i = 0; i < midLeaves; i++) {
    const ring = i < midLeaves * 0.55 ? 0.58 : 0.28;
    const frac = (i % Math.ceil(midLeaves * 0.55)) / Math.max(1, Math.ceil(midLeaves * 0.55) - 1);
    const a = Math.PI * (0.96 - frac * 0.92) + j(8 + i, 0.18);
    const hMul = domeProfile(frac);
    const lx = Math.cos(a) * rx * ring + peakShiftX * 0.55 + sway * 0.22 + j(20 + i, 2.4);
    const ly = -Math.sin(a) * ry * (ring + 0.18) * hMul - 5 + j(34 + i, 2.0);
    const ang = -Math.PI * 0.5 + (0.5 - frac) * -1.35 + j(48 + i, 0.25);
    const len = (stage === 1 ? 9.0 : 11.2) + r[(11 + i) % 64] * 2.6;
    const lit = (lx * lv.lx + ly * lv.ly) > 0;
    drawOrganicLeaf(
      ctx, lx, ly, len, len * 0.58, ang, (0.5 - frac) * -1.5,
      lit ? pal.leafAlt : pal.leafBase, pal.leafShade, pal.leafLight,
      'round', 1, lv, i % 2 === 0
    );
  }

  // 4. Blossoms (stage 2) or shaded berry clusters (stage 3) tucked into dome hollows.
  const pockets = v === 0
    ? [[-16 + sway * 0.22, -18, 1.0], [-2 + sway * 0.24, -22, 0.92], [18 + sway * 0.20, -10, 0.86]]
    : v === 1
      ? [[-19 + sway * 0.20, -10, 0.86], [2 + sway * 0.24, -22, 0.95], [16 + sway * 0.22, -17, 0.98]]
      : [[-21 + sway * 0.20, -14, 0.90], [-6 + sway * 0.24, -15, 0.94], [9 + sway * 0.24, -14, 0.92], [22 + sway * 0.20, -13, 0.88]];

  if (stage === 2) {
    for (let i = 0; i < pockets.length; i++) {
      drawBrambleBlossom(ctx, pockets[i][0] + j(5 + i, 2), pockets[i][1] - 3 + j(9 + i, 2), lv);
    }
  } else if (stage === 3) {
    if (isMature(plot)) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
      const rg = ctx.createRadialGradient(peakShiftX, -ry * 0.52, 3, peakShiftX, -ry * 0.5, 28);
      rg.addColorStop(0, `rgba(142,78,184,${(0.16 + pulse * 0.09).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(142,78,184,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(peakShiftX, -ry * 0.5, 28, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < pockets.length; i++) {
      const [px, py, sc] = pockets[i];
      drawDewberryCluster(ctx, px + j(40 + i, 1.6), py + j(45 + i, 1.5), sc, pal, lv, r, i * 11);
    }
  }

  // 5. Front overhanging sunlit bramble leaves partly hooding each berry/blossom pocket!
  for (let i = 0; i < pockets.length; i++) {
    const [px, py] = pockets[i];
    const lenA = (stage === 1 ? 8.2 : 10.6) + r[50 + i] * 2.0;
    const lenB = (stage === 1 ? 7.8 : 9.8) + r[55 + i] * 1.8;
    drawOrganicLeaf(
      ctx, px - 2 + j(58 + i, 1.2), py - (stage === 1 ? 2 : 5.2),
      lenA, lenA * 0.58, -2.35 + j(14 + i, 0.2), -1.4,
      pal.leafAlt, pal.leafShade, pal.leafLight, 'round', 1, lv, true
    );
    drawOrganicLeaf(
      ctx, px + 2 + j(25 + i, 1.2), py - (stage === 1 ? 2 : 4.8),
      lenB, lenB * 0.56, -0.68 + j(29 + i, 0.2), 1.4,
      pal.leafBase, pal.leafShade, pal.leafLight, 'round', 1, lv, false
    );
  }
  // Extra sunlit crown tuft leaves at top of mound.
  drawOrganicLeaf(ctx, peakShiftX + sway * 0.25, -ry * 0.82, stage === 1 ? 8.8 : 11.0, (stage === 1 ? 8.8 : 11.0) * 0.56, -2.05 + j(60, 0.2), -1.1, pal.leafAlt, pal.leafShade, pal.leafLight, 'round', 1, lv, true);
  drawOrganicLeaf(ctx, peakShiftX + 3 + sway * 0.25, -ry * 0.80, stage === 1 ? 8.2 : 10.2, (stage === 1 ? 8.2 : 10.2) * 0.56, -0.95 + j(61, 0.2), 1.1, pal.leafLight, pal.leafBase, '#eef8d2', 'round', 0.94, lv, false);
}

// Elongated glossy Ember Pepper hanging DOWNWARD from a branch underside, with curved pedicel & calyx crown.
function drawHangingPepper(ctx, bx, by, len, wid, curve, pal, lv) {
  // Curved green pedicel stem drooping down from the woody branch to the pepper's top shoulder.
  const topX = bx + curve * 0.18;
  const topY = by + 4.5;
  drawTaperedVolume(ctx, bx, by, 1.9, bx + curve * 0.08, by + 2.4, topX, topY, 1.5, '#3d5a24', '#1f3312', '#78a64c', lv);

  const tipX = topX + curve;
  const tipY = topY + len;
  const tracePepper = () => {
    ctx.beginPath();
    // Broad rounded upper shoulders below calyx, tapering and curving gracefully to a pointed lower tip.
    ctx.moveTo(topX - wid * 0.88, topY + 1.4);
    ctx.quadraticCurveTo(topX, topY - 1.2, topX + wid * 0.88, topY + 1.4);
    ctx.bezierCurveTo(
      topX + wid * 1.08 + curve * 0.15, topY + len * 0.32,
      topX + wid * 0.56 + curve * 0.65, topY + len * 0.74,
      tipX, tipY
    );
    ctx.bezierCurveTo(
      topX - wid * 0.48 + curve * 0.60, topY + len * 0.76,
      topX - wid * 1.08 + curve * 0.12, topY + len * 0.34,
      topX - wid * 0.88, topY + 1.4
    );
    ctx.closePath();
  };

  ctx.save();
  tracePepper();
  ctx.fillStyle = pal.fruitBase;
  ctx.fill();
  ctx.clip();

  // Lower-right cool burgundy-crimson shade half.
  ctx.fillStyle = 'rgba(74,8,14,0.56)';
  ctx.beginPath();
  ctx.ellipse(topX + curve * 0.42 - lv.lx * wid * 0.72, topY + len * 0.52 - lv.ly * 1.8, wid * 0.95, len * 0.52, -curve * 0.03, 0, Math.PI * 2);
  ctx.fill();

  // Upper-left warm fiery amber-orange highlight + glossy skin specular streak.
  ctx.fillStyle = 'rgba(255,194,96,0.58)';
  ctx.beginPath();
  ctx.ellipse(topX + curve * 0.28 + lv.lx * wid * 0.46, topY + len * 0.36 + lv.ly * 1.2, wid * 0.52, len * 0.34, -curve * 0.03, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,244,214,0.62)';
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(topX + lv.lx * wid * 0.44, topY + len * 0.16);
  ctx.quadraticCurveTo(topX + curve * 0.25 + lv.lx * wid * 0.40, topY + len * 0.40, topX + curve * 0.48 + lv.lx * wid * 0.22, topY + len * 0.62);
  ctx.stroke();
  ctx.restore();

  tracePepper();
  ctx.strokeStyle = 'rgba(44,10,4,0.42)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // 3-pointed green calyx cap hugging the top shoulder of the hanging pepper.
  ctx.fillStyle = '#2d4e19';
  ctx.beginPath();
  ctx.moveTo(topX - wid * 0.92, topY + 2.2);
  ctx.quadraticCurveTo(topX, topY - 1.8, topX + wid * 0.92, topY + 2.2);
  ctx.lineTo(topX + wid * 0.42, topY + 0.8);
  ctx.lineTo(topX, topY + 2.8);
  ctx.lineTo(topX - wid * 0.42, topY + 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#78ab4a';
  ctx.beginPath();
  ctx.ellipse(topX + lv.lx * wid * 0.32, topY + 0.3, wid * 0.38, 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPepperBlossom(ctx, bx, by, lv) {
  // Small nodding creamy bell-star pepper flower hanging beneath a branch fork.
  drawTaperedVolume(ctx, bx, by, 1.4, bx, by + 2.2, bx, by + 4.2, 1.1, '#3d5a24', '#1f3312', '#78a64c', lv);
  const fy = by + 5.2;
  ctx.fillStyle = '#d6ceba';
  ctx.beginPath();
  ctx.moveTo(bx - 4.2, fy + 1.5); ctx.lineTo(bx, fy - 2.2); ctx.lineTo(bx + 4.2, fy + 1.5);
  ctx.lineTo(bx + 1.8, fy + 3.8); ctx.lineTo(bx - 1.8, fy + 3.8); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fcf8ee';
  ctx.beginPath();
  ctx.moveTo(bx + lv.lx * 0.5, fy - 2.0);
  ctx.lineTo(bx + lv.lx * 3.8, fy + 1.4);
  ctx.lineTo(bx, fy + 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2c230';
  ctx.beginPath(); ctx.arc(bx, fy + 2.2, 1.4, 0, Math.PI * 2); ctx.fill();
}

function drawPepper(ctx, stage, sway, plot, time, pal, pinfo, spec) {
  // Upright branching woody-green shrub with narrower pointed lance leaves +
  // elongated scarlet-ember peppers hanging downward from branch undersides, partly behind leaves.
  const lv = plantLightVec(pinfo);
  const r = spec.r;
  const v = spec.variant;
  const j = (k, amp) => (r[k] * 2 - 1) * amp;

  const h = (stage === 1 ? 25 : stage === 2 ? 39 : 51) + r[0] * 4;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    const rg = ctx.createRadialGradient(0, -h * 0.55, 3, 0, -h * 0.52, 33);
    rg.addColorStop(0, `rgba(224,82,34,${(0.14 + pulse * 0.09).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(224,82,34,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, -h * 0.52, 33, 0, Math.PI * 2); ctx.fill();
  }

  // Branching skeleton per variant:
  // v0 = left-swept high canopy + lower right bough
  // v1 = tall Y-forked tiered shrub (high right leader + mid-left fork + low right twig)
  // v2 = 3-limbed asymmetric spreading crown
  const forkY = -h * (stage === 1 ? 0.45 : 0.34);
  const forkX = (v === 0 ? -1.5 : v === 1 ? 1.2 : 0) + sway * 0.2;
  const limbs = stage === 1
    ? [[-8 + j(1, 1.5), -h * 0.88], [7 + j(2, 1.5), -h * 0.78]]
    : v === 0
      ? [[-16 + j(1, 2), -h * 0.90], [-3 + j(2, 2), -h * 0.98], [15 + j(3, 2), -h * 0.66]]
      : v === 1
        ? [[-15 + j(1, 2), -h * 0.76], [8 + j(2, 2), -h * 1.0], [16 + j(3, 2), -h * 0.56]]
        : [[-18 + j(1, 2), -h * 0.82], [-1 + j(2, 2), -h * 0.98], [17 + j(3, 2), -h * 0.74]];

  // 1. Back/underside narrow lance foliage mass (softened outer edges).
  for (let b = 0; b < limbs.length; b++) {
    const bx = limbs[b][0] + sway * 0.45;
    const by = limbs[b][1];
    const nBack = stage === 1 ? 3 : 4;
    for (let k = 0; k < nBack; k++) {
      const a = -Math.PI * 0.88 + (k / Math.max(1, nBack - 1)) * Math.PI * 0.76 + (bx < 0 ? -0.22 : 0.22) + j(6 + b * 4 + k, 0.2);
      const len = (stage === 1 ? 12 : 16.5) + r[(10 + b * 5 + k) % 64] * 3.5;
      const edgeAlpha = k === 0 || k === nBack - 1 ? 0.78 : 0.94;
      drawOrganicLeaf(
        ctx, bx * 0.78, by + 4 + k * 1.5, len, len * 0.27, a, (bx < 0 ? -2.2 : 2.2),
        k % 2 === 0 ? pal.leafBack : pal.leafShade, pal.leafDeep, pal.leafBase,
        'lance', edgeAlpha, lv
      );
    }
  }

  // 2. Woody-olive upright trunk & forked branches.
  drawTaperedVolume(ctx, 0, 0.5, stage === 1 ? 3.8 : 5.0, forkX * 0.6, forkY * 0.55, forkX, forkY, stage === 1 ? 2.4 : 3.4, '#476129', '#233414', '#799c4b', lv);
  for (let b = 0; b < limbs.length; b++) {
    const lx = limbs[b][0] + sway * 0.45;
    const ly = limbs[b][1];
    const startY = b === 2 && v === 1 ? forkY + 4 : forkY;
    drawTaperedVolume(ctx, forkX, startY, stage === 1 ? 2.3 : 3.0, (forkX + lx) * 0.55, startY + (ly - startY) * 0.58, lx, ly, 1.3, '#435d26', '#213112', '#749846', lv);
  }

  // 3. Mid-canopy clusters of narrow pointed drooping lance leaves along branches.
  for (let b = 0; b < limbs.length; b++) {
    const lx = limbs[b][0] + sway * 0.45;
    const ly = limbs[b][1];
    const nMid = stage === 1 ? 3 : stage === 2 ? 4 : 5;
    for (let k = 0; k < nMid; k++) {
      const frac = k / Math.max(1, nMid - 1);
      const ox = forkX + (lx - forkX) * (0.45 + 0.55 * frac) + j(22 + b * 5 + k, 1.8);
      const oy = forkY + (ly - forkY) * (0.45 + 0.55 * frac) + j(28 + b * 5 + k, 1.6);
      const fanAng = -Math.PI * 0.95 + frac * Math.PI * 0.90 + (lx < -4 ? -0.28 : lx > 4 ? 0.28 : 0) + j(34 + b * 4 + k, 0.22);
      const len = (stage === 1 ? 12.5 : 16.0) + r[(40 + b * 5 + k) % 64] * 3.4;
      const curl = Math.cos(fanAng) >= 0 ? 2.6 : -2.6;
      const lit = (ox * lv.lx + oy * lv.ly) > 0;
      drawOrganicLeaf(
        ctx, ox, oy, len, len * 0.26, fanAng, curl,
        lit ? pal.leafAlt : pal.leafBase, pal.leafShade, pal.leafLight,
        'lance', 1, lv
      );
    }
  }

  // 4. Nodding blossoms (stage 2) or elongated downward-hanging peppers (stage 3) under branches!
  const hangSpots = v === 0
    ? [[-14 + sway * 0.4, -h * 0.72, 16.5, -2.4], [-6 + sway * 0.38, -h * 0.62, 17.8, -1.5], [2 + sway * 0.4, -h * 0.76, 15.2, 1.8], [12 + sway * 0.35, -h * 0.56, 16.0, 2.5]]
    : v === 1
      ? [[-12 + sway * 0.38, -h * 0.64, 16.8, -2.2], [-2 + sway * 0.40, -h * 0.54, 17.5, -1.2], [7 + sway * 0.44, -h * 0.78, 16.2, 2.0], [13 + sway * 0.35, -h * 0.50, 15.4, 2.6]]
      : [[-15 + sway * 0.4, -h * 0.68, 16.4, -2.5], [-6 + sway * 0.4, -h * 0.56, 17.6, -1.4], [3 + sway * 0.42, -h * 0.74, 16.0, 1.5], [10 + sway * 0.38, -h * 0.54, 17.0, 2.2], [16 + sway * 0.36, -h * 0.62, 14.5, 2.8]];

  if (stage === 2) {
    for (let i = 0; i < Math.min(4, hangSpots.length); i++) {
      const s = hangSpots[i];
      drawPepperBlossom(ctx, s[0] + j(48 + i, 1.5), s[1] + j(52 + i, 1.5), lv);
    }
  } else if (stage === 3) {
    for (let i = 0; i < hangSpots.length; i++) {
      const s = hangSpots[i];
      drawHangingPepper(
        ctx, s[0] + j(48 + i, 1.5), s[1] + j(52 + i, 1.6),
        s[2] + (r[56 + i] - 0.5) * 2.4, 4.3 + r[i] * 0.6, s[3], pal, lv
      );
    }
  }

  // 5. Front overlapping pointed lance leaves sweeping partly across upper pepper shoulders & crown!
  if (stage >= 2) {
    for (let i = 0; i < hangSpots.length; i++) {
      const s = hangSpots[i];
      const side = s[0] <= 0 ? -1 : 1;
      const len = (stage === 2 ? 14.2 : 16.4) + r[18 + i] * 2.8;
      const ang = (side < 0 ? -2.35 : -0.78) + j(24 + i, 0.24);
      drawOrganicLeaf(
        ctx, s[0] - side * 1.5, s[1] + 2.2, len, len * 0.25, ang, side * 2.5,
        side * lv.flipSign < 0 ? pal.leafAlt : pal.leafBase, pal.leafShade, pal.leafLight,
        'lance', 1, lv, i % 2 === 0
      );
    }
    // Sunlit crown tip lance pair.
    const topLimb = limbs[1];
    drawOrganicLeaf(ctx, topLimb[0] + sway * 0.45, topLimb[1], 13.5, 3.4, -2.1 + j(60, 0.2), -1.8, pal.leafAlt, pal.leafShade, pal.leafLight, 'lance', 1, lv);
    drawOrganicLeaf(ctx, topLimb[0] + 1 + sway * 0.45, topLimb[1], 12.2, 3.1, -0.95 + j(61, 0.2), 1.8, pal.leafLight, pal.leafBase, '#f0fad2', 'lance', 0.95, lv);
  }
}

// Plump slightly-oblate gourd/melon resting on soil, with R4 jade glow + 3D meridian ribs.
function drawMoonmelonFruit(ctx, mx, my, rx, ry, withGlow, plot, time, pal, lv) {
  // World-aligned elliptical contact shadow directly beneath the melon on the soil.
  drawContactShadow(ctx, mx, my + ry - 0.8, rx * 1.08, ry * 0.36, 0.26, 2.8 * lv.flipSign, 1.8);

  // Exact R4 ripe-stage jade glow around mature Moonmelon.
  if (withGlow && isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    const glow = ctx.createRadialGradient(mx - 2 * lv.flipSign, my - 2, 2, mx, my, 35);
    glow.addColorStop(0, `rgba(154,236,144,${(0.36 + pulse * 0.24).toFixed(3)})`);
    glow.addColorStop(1, 'rgba(154,236,144,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(mx, my, 35, 0, Math.PI * 2); ctx.fill();
  }

  // Organic gourd silhouette: slightly flattened heavy belly on soil + subtle stem-crown dimple.
  const traceGourd = () => {
    ctx.beginPath();
    ctx.moveTo(mx, my - ry * 0.94);
    ctx.bezierCurveTo(mx + rx * 0.72, my - ry * 1.04, mx + rx * 1.08, my - ry * 0.32, mx + rx * 1.02, my + ry * 0.24);
    ctx.bezierCurveTo(mx + rx * 0.96, my + ry * 0.88, mx + rx * 0.48, my + ry * 1.02, mx, my + ry);
    ctx.bezierCurveTo(mx - rx * 0.48, my + ry * 1.02, mx - rx * 0.96, my + ry * 0.88, mx - rx * 1.02, my + ry * 0.24);
    ctx.bezierCurveTo(mx - rx * 1.08, my - ry * 0.32, mx - rx * 0.72, my - ry * 1.04, mx, my - ry * 0.94);
    ctx.closePath();
  };

  ctx.save();
  traceGourd();
  ctx.fillStyle = pal.fruitBase;
  ctx.fill();
  ctx.clip();

  // 3D sunlit upper-left to cool jade-forest lower-right spherical shading.
  const shGrad = ctx.createRadialGradient(
    mx + lv.lx * rx * 0.48, my + lv.ly * ry * 0.48, rx * 0.18,
    mx - lv.lx * rx * 0.32, my - lv.ly * ry * 0.35, rx * 1.32
  );
  shGrad.addColorStop(0, 'rgba(244,255,214,0.56)');
  shGrad.addColorStop(0.50, 'rgba(160,206,108,0)');
  shGrad.addColorStop(1, 'rgba(26,64,34,0.58)');
  ctx.fillStyle = shGrad;
  ctx.fillRect(mx - rx * 1.2, my - ry * 1.2, rx * 2.4, ry * 2.4);

  // Botanical pale celadon rind meridians curving with the gourd's contour.
  for (const off of [-0.54, -0.18, 0.18, 0.54]) {
    const litRib = (off * lv.lx) > -0.1;
    ctx.strokeStyle = litRib ? 'rgba(236,252,202,0.80)' : 'rgba(182,214,146,0.48)';
    ctx.lineWidth = rx > 10 ? 1.35 : 1.0;
    ctx.beginPath();
    ctx.moveTo(mx + off * rx * 0.28, my - ry * 0.92);
    ctx.quadraticCurveTo(mx + off * rx * 1.08, my + ry * 0.08, mx + off * rx * 0.36, my + ry * 0.96);
    ctx.stroke();
  }

  // Upper-left warm moonlit dome highlight + specular catch-light.
  ctx.fillStyle = 'rgba(248,255,228,0.48)';
  ctx.beginPath();
  ctx.ellipse(mx + lv.lx * rx * 0.42, my + lv.ly * ry * 0.42, rx * 0.34, ry * 0.25, lv.flipSign * -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,248,0.62)';
  ctx.beginPath();
  ctx.arc(mx + lv.lx * rx * 0.48, my + lv.ly * ry * 0.48, Math.max(1.3, rx * 0.15), 0, Math.PI * 2);
  ctx.fill();

  // Subtle foliage cast-shadow arc along the upper edge where front vine leaves tuck over the melon.
  ctx.fillStyle = 'rgba(18,46,20,0.28)';
  ctx.beginPath();
  ctx.ellipse(mx + rx * 0.18, my - ry * 0.78, rx * 0.72, ry * 0.28, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  traceGourd();
  ctx.strokeStyle = 'rgba(30,54,20,0.48)';
  ctx.lineWidth = 0.95;
  ctx.stroke();

  // Thick curled vine peduncle anchored in the crown dimple.
  drawTaperedVolume(ctx, mx, my - ry * 0.90, 2.3, mx - 2.2, my - ry - 3.2, mx + 2.8, my - ry - 4.2, 1.2, '#3d6b2f', '#1e3c17', '#84b85c', lv);
}

function drawMelonBlossom(ctx, fx, fy, lv) {
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - 0.2;
    const px = fx + Math.cos(a) * 5.8, py = fy + Math.sin(a) * 4.8;
    const isLit = (Math.cos(a) * lv.lx + Math.sin(a) * lv.ly) > 0;
    ctx.fillStyle = isLit ? '#f8d654' : '#d6a020';
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(px + Math.cos(a + 0.5) * 3.5, py + Math.sin(a + 0.5) * 3, fx + Math.cos(a) * 10.2, fy + Math.sin(a) * 8.4);
    ctx.quadraticCurveTo(px + Math.cos(a - 0.5) * 3.5, py + Math.sin(a - 0.5) * 3, fx, fy);
    ctx.fill();
  }
  ctx.fillStyle = '#8a6216';
  ctx.beginPath(); ctx.arc(fx - lv.lx * 0.5, fy - lv.ly * 0.5, 2.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c84b';
  ctx.beginPath(); ctx.arc(fx + lv.lx * 0.5, fy + lv.ly * 0.5, 1.9, 0, Math.PI * 2); ctx.fill();
}

function drawVineTendril(ctx, x, y, dir, lv) {
  ctx.strokeStyle = '#26481c';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x + dir * 6, y - 6, x + dir * 9, y + 1, x + dir * 5, y + 1.5);
  ctx.bezierCurveTo(x + dir * 2.5, y + 1.5, x + dir * 4.5, y - 3, x + dir * 7.5, y - 1.5);
  ctx.stroke();
  ctx.strokeStyle = '#84b858';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(x + lv.lx * 0.4, y + lv.ly * 0.4);
  ctx.bezierCurveTo(x + dir * 5.8, y - 6.3, x + dir * 8.6, y + 0.6, x + dir * 5, y + 1.2);
  ctx.stroke();
}

function drawMoonmelon(ctx, stage, time, sway, plot, pal, pinfo, spec) {
  // Sprawling ground-hugging vine: sinuous runners creeping along the soil,
  // large palmate lobed leaves, and plump round jade melon(s) sitting on the
  // soil half-tucked under overlapping leaves (preserving exact R4 jade glow).
  const lv = plantLightVec(pinfo);
  const r = spec.r;
  const v = spec.variant;
  const j = (k, amp) => (r[k] * 2 - 1) * amp;

  const span = (stage === 1 ? 22 : stage === 2 ? 34 : 39) + r[0] * 3;
  // Ground-hugging S-curved runners per variant.
  const leftEnd = [-span * (v === 1 ? 0.95 : 0.88) + j(1, 2), v === 0 ? -5 : v === 1 ? -14 : -9];
  const rightEnd = [span * (v === 0 ? 0.94 : 0.86) + j(2, 2), v === 0 ? -12 : v === 1 ? -6 : -16];
  const midArchY = (v === 0 ? -16 : v === 1 ? -12 : -18) + sway * 0.25;

  // 1. Soft vine contact shadows along the soil bed.
  ctx.strokeStyle = 'rgba(14,10,16,0.24)';
  ctx.lineWidth = stage === 1 ? 2.8 : 3.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(leftEnd[0] + lv.flipSign * 1.5, leftEnd[1] + 2.2);
  ctx.quadraticCurveTo(-8, midArchY + 2.2, 0, -3 + 2.2);
  ctx.quadraticCurveTo(14, midArchY * 0.75 + 2.2, rightEnd[0] + lv.flipSign * 1.5, rightEnd[1] + 2.2);
  ctx.stroke();

  // 2. Back/outer lobed cucurbit leaves hugging the ground (with soft edge variation).
  const backSpots = stage === 1
    ? [[-12, -8, -2.5, 13], [3, -11, -1.4, 14], [14, -7, -0.5, 12]]
    : v === 0
      ? [[-28, -9, -2.65, 16.5], [-16, -19, -2.15, 18.5], [-2, -21, -1.55, 19.0], [13, -18, -0.95, 17.5], [27, -13, -0.45, 15.5]]
      : v === 1
        ? [[-29, -14, -2.55, 16.0], [-13, -18, -2.05, 18.0], [3, -22, -1.50, 19.2], [19, -19, -0.85, 18.0], [30, -9, -0.35, 15.5]]
        : [[-26, -11, -2.60, 16.8], [-11, -22, -1.95, 19.5], [6, -21, -1.35, 18.5], [22, -21, -0.78, 17.2], [31, -15, -0.38, 15.0]];

  for (let i = 0; i < backSpots.length; i++) {
    const [bx, by, bang, blen] = backSpots[i];
    const sc = stage === 2 ? 0.88 : 1.0;
    const len = blen * sc + r[6 + i] * 2.4;
    const edgeSoft = i === 0 || i === backSpots.length - 1 ? 0.80 : 0.95;
    drawOrganicLeaf(
      ctx, bx * sc + sway * 0.18 + j(12 + i, 1.8), by * sc + j(18 + i, 1.6),
      len, len * 0.64, bang + j(24 + i, 0.18), (i % 2 === 0 ? -1.6 : 1.6),
      i % 2 === 0 ? pal.leafBack : pal.leafShade, pal.leafDeep, pal.leafBase,
      'lobed', edgeSoft, lv
    );
  }

  // 3. Sprawling S-curved 3-tone vines + curling tendrils.
  drawTaperedVolume(ctx, 0, -2, stage === 1 ? 3.0 : 4.0, -span * 0.45, midArchY, leftEnd[0], leftEnd[1], 1.5, '#3d6b2f', '#1d3a16', '#7eb25a', lv);
  drawTaperedVolume(ctx, 0, -2, stage === 1 ? 3.0 : 3.9, span * 0.42, midArchY * 0.72, rightEnd[0], rightEnd[1], 1.4, '#3d6b2f', '#1d3a16', '#7eb25a', lv);
  if (stage >= 2) {
    drawTaperedVolume(ctx, -4, -6, 2.8, (v === 1 ? 8 : -10), midArchY - 6, (v === 1 ? 16 : -19), midArchY - 3, 1.2, '#3a662c', '#1b3614', '#78ab54', lv);
    drawVineTendril(ctx, rightEnd[0] - 1, rightEnd[1], 1, lv);
    drawVineTendril(ctx, leftEnd[0] + 1, leftEnd[1], -1, lv);
  } else {
    drawVineTendril(ctx, rightEnd[0], rightEnd[1], 1, lv);
  }

  // 4. Mid-layer broad palmate lobed leaves mounding asymmetrically over the runners.
  const midSpots = stage === 1
    ? [[-16, -4, -2.8, 13.5], [-3, -6, -1.85, 15.0], [10, -4, -0.65, 13.8]]
    : v === 0
      ? [[-23, -6, -2.75, 17.8], [-12, -13, -2.18, 19.2], [3, -13, -1.15, 18.0], [16, -9, -0.58, 16.8]]
      : v === 1
        ? [[-21, -8, -2.65, 17.2], [-6, -13, -1.95, 18.4], [11, -14, -1.05, 19.4], [24, -7, -0.45, 16.5]]
        : [[-19, -7, -2.68, 18.2], [-5, -15, -1.82, 19.6], [11, -12, -0.92, 18.0], [25, -12, -0.48, 16.2]];

  for (let i = 0; i < midSpots.length; i++) {
    const [mx, my, mang, mlen] = midSpots[i];
    const sc = stage === 2 ? 0.88 : 1.0;
    const len = mlen * sc + r[30 + i] * 2.2;
    const lit = (mx * lv.lx + my * lv.ly) > 0;
    drawOrganicLeaf(
      ctx, mx * sc + sway * 0.22 + j(35 + i, 1.6), my * sc + j(40 + i, 1.4),
      len, len * 0.65, mang + j(45 + i, 0.16), (mx < 0 ? -1.8 : 1.8),
      lit ? pal.leafAlt : pal.leafBase, pal.leafShade, pal.leafLight,
      'lobed', 1, lv
    );
  }

  // 5. Golden fluted vine blossoms (stage 2) OR heavy soil-resting Moonmelons (stage 3).
  if (stage === 2) {
    const bx = v === 1 ? 8 : -11;
    const by = -16 + j(50, 2);
    drawMelonBlossom(ctx, bx + sway * 0.2, by, lv);
    if (r[51] > 0.35) {
      drawMelonBlossom(ctx, -bx * 1.2 + sway * 0.18, -11 + j(52, 1.8), lv);
    }
    // Front leaf half-tucking the blossom base.
    drawOrganicLeaf(ctx, bx + 3, by + 5, 14.5, 9.4, -2.1 + j(53, 0.2), -1.4, pal.leafAlt, pal.leafShade, pal.leafLight, 'lobed', 1, lv);
  } else if (stage === 3) {
    // Primary big melon + secondary companion melon sitting right on the soil!
    const melons = v === 0
      ? [[-9 + j(50, 1.5), -14.5, 14.2, 12.6, true], [19 + j(51, 1.5), -10.5, 8.6, 7.6, false]]
      : v === 1
        ? [[7 + j(50, 1.5), -15.0, 13.8, 12.2, true], [-16 + j(51, 1.5), -9.8, 9.5, 8.4, false]]
        : [[-4 + j(50, 1.5), -13.8, 14.8, 13.0, true], [21 + j(51, 1.5), -16.5, 8.2, 7.2, false]];

    // Draw secondary melon first (further/smaller), then primary glowing melon.
    drawMoonmelonFruit(ctx, melons[1][0], melons[1][1], melons[1][2], melons[1][3], melons[1][4], plot, time, pal, lv);
    drawMoonmelonFruit(ctx, melons[0][0], melons[0][1], melons[0][2], melons[0][3], melons[0][4], plot, time, pal, lv);

    // 6. Asymmetric per-variant front palmate leaves half-tucking the melons from one side/flank!
    const [pmx, pmy, prx, pry] = melons[0];
    const [smx, smy, srx, sry] = melons[1];
    if (v === 0) {
      drawOrganicLeaf(
        ctx, pmx - prx * 0.92, pmy - pry * 0.30,
        16.8 + r[54] * 2.0, 10.8, -0.24 + j(55, 0.14), 1.8,
        pal.leafAlt, pal.leafShade, pal.leafLight, 'lobed', 1, lv
      );
      drawOrganicLeaf(
        ctx, pmx - prx * 0.35, pmy - pry * 0.92,
        13.2 + r[56] * 1.8, 8.6, -2.25 + j(57, 0.14), -1.4,
        pal.leafBase, pal.leafShade, pal.leafLight, 'lobed', 0.96, lv
      );
    } else if (v === 1) {
      drawOrganicLeaf(
        ctx, pmx + prx * 0.88, pmy - pry * 0.42,
        16.4 + r[54] * 2.0, 10.6, -2.72 + j(55, 0.14), -1.8,
        pal.leafBase, pal.leafShade, pal.leafLight, 'lobed', 1, lv
      );
      drawOrganicLeaf(
        ctx, pmx - prx * 0.78, pmy + pry * 0.28,
        12.8 + r[56] * 1.6, 8.2, -0.55 + j(57, 0.14), 1.3,
        pal.leafAlt, pal.leafShade, pal.leafLight, 'lobed', 0.94, lv
      );
    } else {
      drawOrganicLeaf(
        ctx, pmx - prx * 0.72, pmy - pry * 0.68,
        16.0 + r[54] * 2.0, 10.4, -0.45 + j(55, 0.14), 1.7,
        pal.leafAlt, pal.leafShade, pal.leafLight, 'lobed', 1, lv
      );
      drawOrganicLeaf(
        ctx, pmx + prx * 0.72, pmy + pry * 0.22,
        13.0 + r[56] * 1.8, 8.4, -2.42 + j(57, 0.14), -1.3,
        pal.leafBase, pal.leafShade, pal.leafLight, 'lobed', 0.95, lv
      );
    }
    drawOrganicLeaf(
      ctx, smx + (smx > 0 ? 3.2 : -3.2), smy - sry * 0.68,
      13.2 + r[58] * 1.8, 8.6, (smx > 0 ? -2.55 : -0.55) + j(59, 0.16), smx > 0 ? -1.4 : 1.4,
      pal.leafLight, pal.leafBase, '#eefad0', 'lobed', 0.95, lv
    );
  }
}

function drawPlant(ctx, plot, plotIdx, rect, time) {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h - 8;
  const crop = CROPS[plot.crop];
  const stage = cropStage(plot);
  const worldSway = Math.sin(time * 0.0016 + rect.x * 0.05 + plotIdx * 0.23) * 2;
  const pinfo = PLOT_PLANT_DATA[plotIdx];
  const pal = pinfo.palettes[crop.key];
  const spec = pinfo.species[crop.key];

  // Soft radial-gradient elliptical contact shadow cast toward lower-right.
  const shadowAlpha = plot.moisture >= 50 ? 0.28 : 0.21;
  const wideFactor = (crop.key === 'dewberry' || crop.key === 'moonmelon') && stage >= 2 ? 1.18 : 1.0;
  drawContactShadow(
    ctx, cx, base + 1.5,
    (18 + Math.max(0, stage) * 4.5) * pinfo.scale * wideFactor,
    5.2 + Math.max(0, stage) * 0.9,
    shadowAlpha, 4.2, 2.4
  );

  if (plot.wilted) {
    const lv = plantLightVec(pinfo);
    ctx.save();
    ctx.translate(cx, base);
    if (pinfo.flip) ctx.scale(-1, 1);
    drawTaperedVolume(ctx, 0, 0, 2.8, -3, -12, -7, -20, 1.2, '#8a6b3a', '#4d381b', '#b8965c', lv);
    drawTaperedVolume(ctx, 0, 0, 2.5, 3, -10, 6, -16, 1.1, '#8a6b3a', '#4d381b', '#b8965c', lv);
    drawOrganicLeaf(ctx, -7, -20, 8.5, 2.8, -2.35, 1.8, '#7e6033', '#4d381b', '#ad8b55', 'lance', 0.92, lv);
    drawOrganicLeaf(ctx, 6, -16, 7.5, 2.5, -0.75, 1.8, '#74572d', '#463217', '#9e7d4a', 'lance', 0.92, lv);
    ctx.restore();
    return;
  }

  // Deterministic per-plot combined tilt (lean + +-8 deg rotation), ~50% horizontal
  // mirror, and 0.90..1.12 scale, anchored strictly at the plant base (cx, base).
  const sway = pinfo.flip ? -worldSway : worldSway;
  ctx.save();
  ctx.translate(cx, base);
  ctx.rotate(pinfo.totalTilt);
  if (pinfo.flip) ctx.scale(-1, 1);
  ctx.scale(pinfo.scale, pinfo.scale);

  if (stage === 0) {
    drawSprout(ctx, crop, pal, pinfo, spec, sway);
  } else if (crop.key === 'sunbean') {
    drawSunbean(ctx, stage, sway, plot, time, pal, pinfo, spec);
  } else if (crop.key === 'dewberry') {
    drawDewberry(ctx, stage, sway, plot, time, pal, pinfo, spec);
  } else if (crop.key === 'pepper') {
    drawPepper(ctx, stage, sway, plot, time, pal, pinfo, spec);
  } else {
    drawMoonmelon(ctx, stage, time, sway, plot, pal, pinfo, spec);
  }
  ctx.restore();

  if (plot.pest) {
    for (let i = 0; i < 3; i++) {
      const ax = cx - 10 + i * 10, ay = base - 62 + (i % 2) * 5;
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath(); ctx.arc(ax, ay, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(ax - 0.7, ay - 0.7, 0.9, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Plant status pills/labels drawn cleanly after atmospheric lighting & vignette
// so RIPE badges and warnings remain 100% legible and crisp.
function drawPlantLabels(ctx, plot, rect) {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h - 8;
  const stage = cropStage(plot);

  if (plot.wilted) {
    ctx.fillStyle = '#c9a86a';
    ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('wilted — shovel it', cx, base - 28);
    return;
  }
  if (stage === 3 && isMature(plot)) {
    const label = '★ RIPE';
    ctx.font = 'bold 11px Georgia, serif';
    const tw = ctx.measureText(label).width + 12;
    const lx = Math.max(rect.x + 2, Math.min(cx - tw / 2, rect.x + rect.w - tw - 2));
    const ly = Math.max(rect.y + 2, base - 78);
    ctx.fillStyle = 'rgba(20,12,4,0.28)';
    roundRect(ctx, lx + 1, ly + 1.5, tw, 16, 8); ctx.fill();
    ctx.fillStyle = '#f2c230';
    roundRect(ctx, lx, ly, tw, 16, 8); ctx.fill();
    ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 1;
    roundRect(ctx, lx, ly, tw, 16, 8); ctx.stroke();
    ctx.fillStyle = '#2e2018';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx + tw / 2, ly + 12);
  }
  if (plot.pest) {
    ctx.fillStyle = '#d84a1e';
    ctx.font = 'bold 10px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('aphids — click to shoo', cx, base - 70);
  }
  if (plot.fertilized) {
    ctx.fillStyle = '#f2c230';
    ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('✦ fed', cx, base + 12);
  }
}

function drawGardener(ctx, state, ui, time) {
  const pos = gardenerPos(ui);
  const face = pos.face;
  const x = pos.x, y = pos.y;
  const held = heldItem(ui.tool, state.weather);
  const bob = Math.sin(time * 0.002) * 1.5;
  const armSway = held === 'umbrella' ? 0 : Math.sin(time * 0.003) * 0.8;
  const hand = held === 'umbrella' ? { x: 16, y: -58 } : { x: 22, y: -34 };

  // World-space soft contact shadow offset toward LOWER-RIGHT (never mirrored by face!).
  drawContactShadow(ctx, x, y + 2.5, 25, 7.8, 0.27, 4.5, 2.5);

  // In scaled local coords (screenX = x + face * localX), screen-left (the
  // upper-left light source) is `ul = -face`, and screen-right (shade) is `lr = +face`.
  const ul = -face;
  const lr = face;
  const charLv = { lx: ul * 0.7071, ly: -0.7071, flipSign: face };

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);

  // 1. Back arm (tapered 2-tone sleeve + forearm resting near hip/waist, never a stick).
  drawTaperedVolume(ctx, -8.2, -46 + bob, 7.4, -13.6, -35.5 + bob, -12.0, -25.0 + bob, 4.6, '#714233', '#3e1e15', '#9c604b', charLv);
  // Rolled back sleeve cuff.
  ctx.fillStyle = ul < 0 ? '#d8c39a' : '#a8926b';
  ctx.beginPath(); ctx.ellipse(-13.1, -33.5 + bob, 3.3, 1.7, 0.25, 0, Math.PI * 2); ctx.fill();
  // Sculpted 2-tone back hand at hip.
  ctx.fillStyle = '#b97f56';
  ctx.beginPath(); ctx.ellipse(-12.2 + lr * 0.5, -23.4 + bob, 3.2, 3.6, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.ellipse(-12.2 + ul * 0.6, -23.8 + bob, 2.3, 2.8, 0.2, 0, Math.PI * 2); ctx.fill();

  // 2. Tapered 2-tone trouser legs + sculpted curved-toe leather boots.
  drawTaperedVolume(ctx, -5.6, -21.5, 8.8, -6.2, -11.5, -5.8, -3.5, 5.8, '#5c412d', '#2d1d12', '#7d5b40', charLv);
  drawTaperedVolume(ctx, 4.2, -21.5, 9.0, 5.0, -11.5, 4.6, -3.5, 6.0, '#664933', '#332115', '#886447', charLv);

  for (const [bx, toeX] of [[-9.5, -0.5], [0.6, 10.6]]) {
    const traceBoot = () => {
      ctx.beginPath();
      ctx.moveTo(bx, -4.5);
      ctx.lineTo(bx + 6.2, -4.5);
      ctx.quadraticCurveTo(toeX + 0.8, -3.2, toeX + 0.6, 0.2);
      ctx.quadraticCurveTo((bx + toeX) * 0.5, 1.3, bx - 0.3, 0.6);
      ctx.quadraticCurveTo(bx - 0.6, -2.0, bx, -4.5);
      ctx.closePath();
    };
    ctx.save();
    traceBoot();
    ctx.fillStyle = '#4f3729';
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = '#21150e';
    ctx.fillRect(lr > 0 ? (bx + toeX) * 0.45 : bx - 2, -5, 7, 7);
    ctx.fillStyle = 'rgba(255,234,204,0.28)';
    ctx.beginPath();
    ctx.ellipse(ul < 0 ? bx + 2.5 : toeX - 2.4, -2.2, 2.4, 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Tapered torso / tunic smock with vertical upper-left lit / lower-right shaded split.
  const traceTorso = () => {
    ctx.beginPath();
    ctx.moveTo(-8.5, -50.5 + bob);
    ctx.quadraticCurveTo(0, -52 + bob, 8.8, -50.5 + bob);
    ctx.quadraticCurveTo(12.4, -47 + bob, 10.2, -35 + bob);
    ctx.quadraticCurveTo(12.2, -25 + bob, 11.8, -19.5 + bob);
    ctx.quadraticCurveTo(0, -17.5 + bob, -11.6, -19.5 + bob);
    ctx.quadraticCurveTo(-12.0, -25 + bob, -9.8, -35 + bob);
    ctx.quadraticCurveTo(-12.2, -47 + bob, -8.5, -50.5 + bob);
    ctx.closePath();
  };
  ctx.save();
  traceTorso();
  ctx.fillStyle = '#8d5542';
  ctx.fill();
  ctx.clip();
  // Lit side vs shaded side vertical two-tone split following upper-left light.
  ctx.fillStyle = '#a46853';
  ctx.fillRect(ul < 0 ? -15 : -1.5, -54 + bob, 16.5, 38);
  ctx.fillStyle = '#532c21';
  ctx.fillRect(lr > 0 ? 0.5 : -15, -54 + bob, 15.5, 38);
  ctx.restore();

  // Rolled shoulder-sleeve caps where arms meet torso.
  ctx.fillStyle = ul < 0 ? '#9e624d' : '#5b3125';
  ctx.beginPath(); ctx.ellipse(-8.6, -46.2 + bob, 3.8, 4.4, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = ul > 0 ? '#a46853' : '#633629';
  ctx.beginPath(); ctx.ellipse(8.6, -45.8 + bob, 4.0, 4.5, -0.25, 0, Math.PI * 2); ctx.fill();

  // Tapered bib-apron with waist tie & vertical two-tone sunlit/shaded linen split.
  const traceApron = () => {
    ctx.beginPath();
    ctx.moveTo(-6.2, -47.5 + bob);
    ctx.lineTo(6.6, -47.5 + bob);
    ctx.quadraticCurveTo(6.2, -39 + bob, 5.8, -35 + bob);
    ctx.quadraticCurveTo(9.6, -26 + bob, 9.2, -19.2 + bob);
    ctx.quadraticCurveTo(0.2, -17.6 + bob, -8.8, -19.2 + bob);
    ctx.quadraticCurveTo(-9.2, -26 + bob, -5.6, -35 + bob);
    ctx.quadraticCurveTo(-6.0, -39 + bob, -6.2, -47.5 + bob);
    ctx.closePath();
  };
  ctx.save();
  traceApron();
  ctx.fillStyle = '#e6d5ad';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#f8edd2';
  ctx.fillRect(ul < 0 ? -12 : -0.8, -49 + bob, 13, 33);
  ctx.fillStyle = '#bfa87b';
  ctx.fillRect(lr > 0 ? 0.8 : -12, -49 + bob, 12, 33);
  // Soft waist sash & lower apron hem shade.
  ctx.fillStyle = 'rgba(88,62,30,0.24)';
  ctx.fillRect(-10, -36 + bob, 20, 2.4);
  ctx.fillRect(-10, -22.2 + bob, 20, 4.2);
  ctx.restore();

  ctx.strokeStyle = 'rgba(120,96,60,0.55)';
  ctx.lineWidth = 0.95;
  roundRect(ctx, -4.5, -32.5 + bob, 9.2, 7.2, 2);
  ctx.stroke();
  leafSprig(ctx, -3.5, -43.5 + bob, 0.68, '#4d7a2e');

  // Folded linen collar + shaded neck cylinder connecting torso and head.
  ctx.fillStyle = ul < 0 ? '#f6ead0' : '#c6b086';
  ctx.beginPath();
  ctx.moveTo(-5.8, -50.2 + bob); ctx.lineTo(-0.5, -46.8 + bob); ctx.lineTo(-2.8, -51.8 + bob); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = ul > 0 ? '#f6ead0' : '#bfa97e';
  ctx.beginPath();
  ctx.moveTo(6.2, -50.2 + bob); ctx.lineTo(0.5, -46.8 + bob); ctx.lineTo(3.2, -51.8 + bob); ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#a8714c';
  ctx.beginPath(); ctx.ellipse(0, -51.2 + bob, 3.8, 3.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#dca47a';
  ctx.beginPath(); ctx.ellipse(ul * 1.1, -51.4 + bob, 2.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();

  // 4. Back/nape chestnut hair mass under the hat (2-tone base + cool nape shade).
  ctx.fillStyle = '#422112';
  ctx.beginPath();
  ctx.moveTo(-10.8, -64 + bob);
  ctx.quadraticCurveTo(-12.6, -57 + bob, -8.8, -53.2 + bob);
  ctx.quadraticCurveTo(-3.5, -51.8 + bob, 5.5, -54.5 + bob);
  ctx.quadraticCurveTo(9.2, -58.5 + bob, 8.2, -64 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#78442a';
  ctx.beginPath();
  ctx.ellipse(-6.8 + ul * 1.4, -58.5 + bob, 4.6, 4.8, 0.2, 0, Math.PI * 2);
  ctx.fill();

  // 5. Sculpted ovoid head with two-tone skin & shaded facial planes (NO black dot eyes!).
  const traceHead = () => {
    ctx.beginPath();
    ctx.moveTo(0, -69.2 + bob);
    ctx.bezierCurveTo(7.4, -69.2 + bob, 10.2, -63.5 + bob, 9.4, -57.2 + bob);
    ctx.bezierCurveTo(8.6, -52.2 + bob, 4.6, -50.2 + bob, 0.8, -50.2 + bob);
    ctx.bezierCurveTo(-4.8, -50.2 + bob, -9.2, -53.2 + bob, -9.4, -58.8 + bob);
    ctx.bezierCurveTo(-9.6, -64.5 + bob, -6.5, -69.2 + bob, 0, -69.2 + bob);
    ctx.closePath();
  };

  // Small sculpted ear on back-side of head.
  ctx.fillStyle = ul < 0 ? '#ebb98c' : '#b57b54';
  ctx.beginPath(); ctx.ellipse(-9.0, -58.6 + bob, 2.0, 2.8, -0.15, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  traceHead();
  ctx.fillStyle = '#f5cca2';
  ctx.fill();
  ctx.clip();

  // Lower-right cool-warm shaded skin plane across jaw and shaded cheek.
  ctx.fillStyle = '#c48b63';
  ctx.beginPath();
  ctx.ellipse(lr * 5.8, -56.5 + bob, 8.6, 10.2, lr * -0.22, 0, Math.PI * 2);
  ctx.fill();

  // Upper-left warm sunlit forehead/cheek highlight.
  ctx.fillStyle = '#fbe0bf';
  ctx.beginPath();
  ctx.ellipse(ul * 4.2, -62.5 + bob, 5.8, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft cast shadow band beneath the hat brim across the upper brow.
  ctx.fillStyle = 'rgba(84,44,22,0.34)';
  ctx.beginPath();
  ctx.ellipse(lr * 1.0, -65.2 + bob, 10.8, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shaded brow-ridge & soft almond eye-socket hollows (no dot eyes!).
  ctx.fillStyle = 'rgba(92,50,28,0.40)';
  ctx.beginPath();
  ctx.ellipse(-2.8, -60.2 + bob, 2.3, 1.25, -0.08, 0, Math.PI * 2);
  ctx.ellipse(4.2, -60.2 + bob, 2.4, 1.25, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(86,46,24,0.52)';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(-5.0, -61.5 + bob); ctx.quadraticCurveTo(-2.8, -62.4 + bob, -0.6, -61.4 + bob);
  ctx.moveTo(2.0, -61.4 + bob); ctx.quadraticCurveTo(4.3, -62.4 + bob, 6.4, -61.3 + bob);
  ctx.stroke();

  // Sculpted nose: tiny sunlit bridge highlight + small nose shadow cast lower-right.
  ctx.fillStyle = 'rgba(116,62,36,0.46)';
  ctx.beginPath();
  ctx.moveTo(1.2, -59.2 + bob);
  ctx.lineTo(2.8 + lr * 0.8, -56.4 + bob);
  ctx.lineTo(0.2 + lr * 0.4, -56.2 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,244,224,0.52)';
  ctx.beginPath();
  ctx.ellipse(1.0 + ul * 0.5, -58.4 + bob, 1.0, 1.7, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Warm rosy cheek tones & subtle shaded lip/chin plane.
  ctx.fillStyle = 'rgba(226,118,100,0.36)';
  ctx.beginPath();
  ctx.ellipse(-4.8, -56.6 + bob, 2.6, 1.7, 0, 0, Math.PI * 2);
  ctx.ellipse(5.6, -56.6 + bob, 2.5, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(118,64,40,0.44)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-1.4, -53.8 + bob);
  ctx.quadraticCurveTo(1.0, -52.8 + bob, 3.4, -53.9 + bob);
  ctx.stroke();

  // Temple hair lock peeking beneath hat brim.
  ctx.fillStyle = ul < 0 ? '#7e482d' : '#4e2917';
  ctx.beginPath();
  ctx.moveTo(-9.5, -64.5 + bob);
  ctx.quadraticCurveTo(-7.2, -60.5 + bob, -8.8, -56.5 + bob);
  ctx.lineTo(-10.2, -60.5 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 6. Sculpted woven straw hat mass (curved brim + 2-tone crown + ribbon band).
  // Under-brim shadow recess.
  ctx.fillStyle = '#5c3f14';
  ctx.beginPath();
  ctx.ellipse(0.4, -65.2 + bob, 17.2, 4.6, -0.04, 0, Math.PI * 2);
  ctx.fill();

  // Crown mass (2-tone split: sunlit straw upper-left, golden-umber shade lower-right).
  const traceCrown = () => {
    ctx.beginPath();
    ctx.moveTo(-9.2, -67.0 + bob);
    ctx.bezierCurveTo(-8.8, -75.8 + bob, -3.5, -77.2 + bob, 0.4, -77.0 + bob);
    ctx.bezierCurveTo(4.8, -76.8 + bob, 9.0, -75.0 + bob, 9.4, -67.0 + bob);
    ctx.closePath();
  };
  ctx.save();
  traceCrown();
  ctx.fillStyle = '#cfa742';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#f0d270';
  ctx.fillRect(ul < 0 ? -11 : -0.5, -78 + bob, 11.5, 13);
  ctx.fillStyle = '#8b671e';
  ctx.fillRect(lr > 0 ? 0.5 : -11, -78 + bob, 11, 13);
  ctx.restore();

  // Terracotta hatband + tiny trailing ribbon notch at back.
  ctx.fillStyle = ul < 0 ? '#9c5f4a' : '#582f22';
  ctx.beginPath();
  ctx.moveTo(-9.1, -69.2 + bob);
  ctx.quadraticCurveTo(0, -67.8 + bob, 9.2, -69.2 + bob);
  ctx.lineTo(9.4, -66.6 + bob);
  ctx.quadraticCurveTo(0, -65.2 + bob, -9.3, -66.6 + bob);
  ctx.closePath();
  ctx.fill();

  // Organic curved hat brim.
  const traceBrim = () => {
    ctx.beginPath();
    ctx.moveTo(-17.8, -64.6 + bob);
    ctx.bezierCurveTo(-11, -69.8 + bob, 9, -70.0 + bob, 18.2, -65.4 + bob);
    ctx.bezierCurveTo(10, -62.0 + bob, -10, -61.8 + bob, -17.8, -64.6 + bob);
    ctx.closePath();
  };
  ctx.save();
  traceBrim();
  ctx.fillStyle = '#dab64c';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#f5da7c';
  ctx.fillRect(ul < 0 ? -19 : -1, -71 + bob, 20, 10);
  ctx.fillStyle = '#997323';
  ctx.fillRect(lr > 0 ? 1 : -19, -71 + bob, 19, 10);
  ctx.restore();
  traceBrim();
  ctx.strokeStyle = 'rgba(72,48,14,0.36)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // 7. Front arm: tapered 2-tone upper arm + bent elbow + forearm + cuff + modeled gripping hand.
  const elbX = held === 'umbrella' ? 12.2 : 13.4;
  const elbY = (held === 'umbrella' ? -49.5 : -36.8) + bob + armSway;
  drawTaperedVolume(ctx, 8.2, -45.5 + bob, 7.6, (8.2 + elbX) * 0.5, (-45.5 + bob + elbY) * 0.5, elbX, elbY, 5.8, '#85513f', '#4a261c', '#ad705a', charLv);
  drawTaperedVolume(ctx, elbX, elbY, 5.6, (elbX + hand.x) * 0.5, (elbY + hand.y + bob) * 0.5, hand.x, hand.y + bob, 4.4, '#8c5744', '#4e281d', '#b57760', charLv);

  // Rolled sleeve cuff near forearm.
  ctx.fillStyle = ul > 0 ? '#f0dec0' : '#bda882';
  ctx.beginPath();
  ctx.ellipse((elbX + hand.x) * 0.45, (elbY + hand.y + bob) * 0.45, 3.2, 1.8, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // ---- Held item, modeled with upper-left highlight & lower-right shade ----
  if (held === 'can') {
    ctx.strokeStyle = '#3d5560'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(20, -38 + bob, 7, -Math.PI * 0.6, Math.PI * 0.4); ctx.stroke();
    const canGrad = ctx.createLinearGradient(18 + (ul < 0 ? 0 : 20), -42 + bob, 18 + (ul < 0 ? 20 : 0), -25 + bob);
    canGrad.addColorStop(0, '#88b0bf');
    canGrad.addColorStop(0.5, '#5d7d8a');
    canGrad.addColorStop(1, '#39505a');
    ctx.fillStyle = canGrad;
    roundRect(ctx, 18, -40 + bob, 20, 14, 4); ctx.fill();
    ctx.fillStyle = 'rgba(235,248,255,0.34)';
    roundRect(ctx, 20, -38.5 + bob, 16, 2.5, 1.2); ctx.fill();
    drawPaintedStem(ctx, 38, -36 + bob, 43, -32 + bob, 48, -28 + bob, 2.4, '#567582', '#334852', '#8eb6c6');
    ctx.fillStyle = '#4a6875';
    ctx.beginPath(); ctx.arc(49, -27 + bob, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9ac4d4';
    ctx.beginPath(); ctx.arc(49 + ul * 0.9, -27.8 + bob, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2e444d';
    for (const [hx, hy] of [[48, -28], [50, -26], [49, -29]]) {
      ctx.beginPath(); ctx.arc(hx, hy + bob, 0.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (held === 'basket') {
    ctx.strokeStyle = '#5c381c'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(24, -26 + bob, 10, Math.PI, 0); ctx.stroke();
    const bskGrad = ctx.createLinearGradient(12 + (ul < 0 ? 0 : 24), -26 + bob, 12 + (ul < 0 ? 24 : 0), -10 + bob);
    bskGrad.addColorStop(0, '#ad763c');
    bskGrad.addColorStop(0.55, '#8a5a2a');
    bskGrad.addColorStop(1, '#543316');
    ctx.fillStyle = bskGrad;
    ctx.beginPath();
    ctx.moveTo(12, -26 + bob); ctx.lineTo(36, -26 + bob);
    ctx.lineTo(32, -10 + bob); ctx.lineTo(16, -10 + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(42,22,8,0.45)'; ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(13, -21 + bob); ctx.lineTo(35, -21 + bob);
    ctx.moveTo(14.5, -15.5 + bob); ctx.lineTo(33.5, -15.5 + bob);
    ctx.stroke();
    // 3-tone produce peeking out.
    ctx.fillStyle = '#d69e18'; ctx.beginPath(); ctx.arc(19, -28 + bob, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fae070'; ctx.beginPath(); ctx.arc(19 + ul * 1.1, -29 + bob, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#622d84'; ctx.beginPath(); ctx.arc(27, -29 + bob, 4.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c88ef0'; ctx.beginPath(); ctx.arc(27 + ul * 1.1, -30 + bob, 2.0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c23814';
    ctx.beginPath(); ctx.moveTo(33, -32.5 + bob); ctx.lineTo(30, -25 + bob); ctx.lineTo(36, -25 + bob); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff9c64';
    ctx.beginPath(); ctx.moveTo(33, -32.5 + bob); ctx.lineTo(31, -25.5 + bob); ctx.lineTo(33, -25.5 + bob); ctx.closePath(); ctx.fill();
  } else if (held === 'pouch') {
    const pchGrad = ctx.createLinearGradient(24 + ul * 8, -34 + bob, 24 + lr * 8, -17 + bob);
    pchGrad.addColorStop(0, '#e5c88c');
    pchGrad.addColorStop(0.55, '#c6a264');
    pchGrad.addColorStop(1, '#866536');
    ctx.fillStyle = pchGrad;
    ctx.beginPath(); ctx.ellipse(24, -26 + bob, 8, 9, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e5229'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(24, -26 + bob, 8, 9, 0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, -33 + bob); ctx.lineTo(28, -33 + bob); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(22, -33 + bob); ctx.lineTo(20, -38 + bob); ctx.moveTo(26, -33 + bob); ctx.lineTo(28, -38 + bob); ctx.stroke();
    ctx.fillStyle = '#7fae4c';
    ctx.beginPath(); ctx.arc(24, -38 + bob, 2.2, 0, Math.PI * 2); ctx.fill();
  } else if (held === 'shovel') {
    drawPaintedStem(ctx, 22, -34 + bob, 30, -16 + bob * 0.5, 38, 2, 3.2, '#8a5a2a', '#4e2f14', '#b8824c');
    const bldGrad = ctx.createLinearGradient(33, 2, 43, 12);
    bldGrad.addColorStop(0, '#e4e8ee');
    bldGrad.addColorStop(1, '#848b94');
    ctx.fillStyle = bldGrad;
    ctx.beginPath(); ctx.moveTo(38, 2); ctx.lineTo(33, 12); ctx.lineTo(43, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5d636b'; ctx.lineWidth = 1; ctx.stroke();
  } else if (held === 'sack') {
    const sckGrad = ctx.createLinearGradient(24 + ul * 9, -34 + bob, 24 + lr * 9, -14 + bob);
    sckGrad.addColorStop(0, '#8d5d34');
    sckGrad.addColorStop(0.55, '#6b4423');
    sckGrad.addColorStop(1, '#3f2612');
    ctx.fillStyle = sckGrad;
    ctx.beginPath(); ctx.ellipse(24, -24 + bob, 9, 10, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3b2210'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(24, -24 + bob, 9, 10, -0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#5e9638'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(24, -33 + bob); ctx.lineTo(22, -38 + bob); ctx.moveTo(24, -33 + bob); ctx.lineTo(27, -38 + bob); ctx.stroke();
  } else if (held === 'umbrella') {
    // Umbrella overhead in the rain: 2-tone shaft + modeled canopy lit upper-left, shaded lower-right.
    drawPaintedStem(ctx, hand.x, hand.y + bob, (hand.x + 2) * 0.5, -76 + bob, 2, -96 + bob, 2.6, '#5c3b22', '#2e1b0e', '#8e6240');
    const umbGrad = ctx.createLinearGradient(ul * 26, -108 + bob, lr * 26, -82 + bob);
    umbGrad.addColorStop(0, '#cc4b38');
    umbGrad.addColorStop(0.5, '#a63626');
    umbGrad.addColorStop(1, '#681d18');
    ctx.fillStyle = umbGrad;
    ctx.beginPath();
    ctx.moveTo(-26, -84 + bob);
    ctx.quadraticCurveTo(0, -114 + bob, 26, -84 + bob);
    ctx.quadraticCurveTo(13, -80 + bob, 0, -84 + bob);
    ctx.quadraticCurveTo(-13, -80 + bob, -26, -84 + bob);
    ctx.closePath();
    ctx.fill();

    // Wet rain sheen highlight on upper-left umbrella panel.
    ctx.fillStyle = 'rgba(235,242,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(ul * 10, -96 + bob, 8, 3.2, ul * -0.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(245,233,200,0.82)'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(0, -112 + bob); ctx.lineTo(0, -84 + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -100 + bob); ctx.lineTo(-8, -84 + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -100 + bob); ctx.lineTo(8, -84 + bob); ctx.stroke();
    ctx.fillStyle = '#dfc04c';
    ctx.beginPath(); ctx.arc(0, -113 + bob, 2.5, 0, Math.PI * 2); ctx.fill();
  }

  // Sculpted 2-tone gripping hand + thumb wrapped over the held tool handle.
  ctx.fillStyle = '#b97e54';
  ctx.beginPath(); ctx.ellipse(hand.x + lr * 0.5, hand.y + bob + 0.4, 3.6, 3.2, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5cda2';
  ctx.beginPath(); ctx.ellipse(hand.x + ul * 0.6, hand.y + bob - 0.5, 2.6, 2.2, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ecc094';
  ctx.beginPath(); ctx.ellipse(hand.x + 1.8, hand.y + bob - 1.6, 1.6, 1.1, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Watering arc from the can spout to the hovered plot.
  if (held === 'can' && ui.hoverPlot != null) {
    const r = plotRect(ui.hoverPlot);
    const tx = r.x + r.w / 2, ty = r.y + r.h - 12;
    const sx = x + face * 49, sy = y - 27 + bob;
    const mx = (sx + tx) / 2, my = Math.min(sy, ty) - 34;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const px = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * mx + t * t * tx;
      const py = (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * my + t * t * ty;
      ctx.fillStyle = '#6da6d8';
      ctx.beginPath(); ctx.ellipse(px, py, 2.6, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(235,248,255,0.6)';
      ctx.beginPath(); ctx.arc(px - 0.8, py - 1, 1.0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(135,194,242,0.82)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(tx - 8 + i * 8, ty + 2, 4, 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

// Trader Bramble's GATE STALL: wood-grained planks, upper-left lit / lower-right
// shaded awning + cart + trader figure, and soft lower-right contact shadows.
function drawTraderStall(ctx) {
  const { x: ax, y: ay } = traderStallOrigin(); // (578, 26)

  // Soft radial-gradient contact shadows under cart and Bramble, falling lower-right.
  drawContactShadow(ctx, ax + 58, 99, 68, 6.5, 0.25, 5, 1.5);
  drawContactShadow(ctx, ax + 134, 99, 19, 5.2, 0.26, 3.8, 1.3);

  // Seed sacks inside the cart (3-tone rounded cloth sacks).
  const sackCols = [['#dfc284', '#c29f60', '#846535'], ['#c2cb82', '#9da65c', '#646c34'], ['#caa0ea', '#a672cc', '#683f88']];
  for (let i = 0; i < 3; i++) {
    const sx = ax + 18 + i * 34, sy = ay + 18;
    const sg = ctx.createLinearGradient(sx - 12, sy - 8, sx + 12, sy + 8);
    sg.addColorStop(0, sackCols[i][0]);
    sg.addColorStop(0.55, sackCols[i][1]);
    sg.addColorStop(1, sackCols[i][2]);
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(sx, sy, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,24,12,0.35)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.ellipse(sx, sy, 14, 9, 0, 0, Math.PI * 2); ctx.stroke();
  }

  // Cart bed: two-tone lit upper-left -> shaded lower-right + 3 horizontal wood-grained planks.
  const cartGrad = ctx.createLinearGradient(ax, ay + 20, ax + 112, ay + 50);
  cartGrad.addColorStop(0, '#855830');
  cartGrad.addColorStop(0.5, '#6b4423');
  cartGrad.addColorStop(1, '#432814');
  ctx.fillStyle = cartGrad;
  ctx.fillRect(ax, ay + 20, 112, 30);

  for (let p = 0; p < 3; p++) {
    const py = ay + 20 + p * 10;
    drawWoodGrain(ctx, ax + 1, py, 110, 10, 'h', 30 + p, 1.05);
    if (p > 0) {
      ctx.strokeStyle = 'rgba(24,12,4,0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ax + 1, py); ctx.lineTo(ax + 111, py); ctx.stroke();
    }
  }

  // Trim rail across cart front + cast shadow under awning valance.
  const railGrad = ctx.createLinearGradient(ax + 4, ay + 25, ax + 108, ay + 31);
  railGrad.addColorStop(0, '#a66f38');
  railGrad.addColorStop(1, '#6a421e');
  ctx.fillStyle = railGrad;
  ctx.fillRect(ax + 4, ay + 25, 104, 6);
  drawWoodGrain(ctx, ax + 4, ay + 25, 104, 6, 'h', 39, 0.9);
  ctx.fillStyle = 'rgba(18,10,8,0.24)';
  ctx.fillRect(ax + 84, ay + 20, 28, 30);
  ctx.strokeStyle = 'rgba(255,224,170,0.30)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(ax, ay + 20.5); ctx.lineTo(ax + 112, ay + 20.5); ctx.stroke();

  // Spoked wooden wheels (upper-left lit rim, lower-right shaded rim).
  for (let wIdx = 0; wIdx < 2; wIdx++) {
    const wx = wIdx === 0 ? ax + 18 : ax + 94;
    const wy = ay + 58;
    drawContactShadow(ctx, wx, wy + 10, 13, 3.2, 0.22, 2.5, 1);
    const wg = ctx.createLinearGradient(wx - 12, wy - 12, wx + 12, wy + 12);
    wg.addColorStop(0, '#6c4728');
    wg.addColorStop(0.55, '#4a2f1a');
    wg.addColorStop(1, '#29180c');
    ctx.fillStyle = wg;
    ctx.beginPath(); ctx.arc(wx, wy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d4b274'; ctx.lineWidth = 1.5;
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(wx - Math.cos(a) * 10, wy - Math.sin(a) * 10);
      ctx.lineTo(wx + Math.cos(a) * 10, wy + Math.sin(a) * 10);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a227';
    ctx.beginPath(); ctx.arc(wx, wy, 2.4, 0, Math.PI * 2); ctx.fill();
  }

  // Awning vertical posts with wood grain & 2-tone lighting.
  for (const [px, pid] of [[ax - 2, 41], [ax + 110, 42]]) {
    const pg = ctx.createLinearGradient(px, ay + 10, px + 4, ay + 52);
    pg.addColorStop(0, '#6a4526');
    pg.addColorStop(1, '#331e0f');
    ctx.fillStyle = pg;
    ctx.fillRect(px, ay + 10, 4, 42);
    drawWoodGrain(ctx, px, ay + 10, 4, 42, 'v', pid, 0.9);
  }

  // Awning shadow cast beneath roof.
  ctx.fillStyle = 'rgba(20,10,8,0.28)';
  ctx.fillRect(ax + 1, ay + 12, 114, 4);

  // Striped awning roof: lit warmer on upper-left stripes, progressively cooler/darker toward lower-right, with scalloped valance.
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const topCol = i % 2 === 0 ? shade('#c44634', Math.round(-t * 18)) : shade('#fbf0d4', Math.round(-t * 16));
    const botCol = i % 2 === 0 ? shade('#982d20', Math.round(-t * 22)) : shade('#dccba8', Math.round(-t * 20));
    const ag = ctx.createLinearGradient(ax + i * 19, ay, ax + (i + 1) * 19 + 3, ay + 15);
    ag.addColorStop(0, topCol);
    ag.addColorStop(1, botCol);
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.moveTo(ax + i * 19, ay);
    ctx.lineTo(ax + (i + 1) * 19, ay);
    ctx.lineTo(ax + (i + 1) * 19 + 3, ay + 12.5);
    ctx.quadraticCurveTo(ax + (i + 0.5) * 19 + 3, ay + 16, ax + i * 19 + 3, ay + 12.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,244,214,0.34)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(ax, ay + 0.6); ctx.lineTo(ax + 114, ay + 0.6); ctx.stroke();

  // Warm lantern under the awning.
  const lx = ax + 96, ly = ay + 22;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 20);
  glow.addColorStop(0, 'rgba(255,196,96,0.52)');
  glow.addColorStop(1, 'rgba(255,196,96,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff0a8';
  ctx.beginPath(); ctx.arc(lx, ly, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(lx, ly - 9); ctx.lineTo(lx, ly - 3.5); ctx.stroke();

  // Trader Bramble beside the stall: sculpted 2-tone merchant coat, tapered arms & legs,
  // shaded facial planes (no dot eyes), full silver-grey hair/beard mass & wide felt hat.
  const tx = ax + 134;
  const brambleLv = { lx: -0.7071, ly: -0.7071, flipSign: 1 };

  // 1. Tapered 2-tone trousers & curved leather merchant boots.
  drawTaperedVolume(ctx, tx - 5.0, 81, 7.6, tx - 5.6, 89, tx - 5.2, 95.5, 5.0, '#664933', '#332114', '#866348', brambleLv);
  drawTaperedVolume(ctx, tx + 4.8, 81, 7.6, tx + 5.4, 89, tx + 5.0, 95.5, 5.0, '#543a27', '#27180e', '#705038', brambleLv);
  for (const [bx, toeDir] of [[tx - 5.2, -1], [tx + 5.0, 1]]) {
    ctx.fillStyle = toeDir < 0 ? '#4f3626' : '#3a261a';
    ctx.beginPath();
    ctx.moveTo(bx - 3.0, 94.5);
    ctx.lineTo(bx + 3.0, 94.5);
    ctx.quadraticCurveTo(bx + toeDir * 5.2, 95.8, bx + toeDir * 4.8, 98.4);
    ctx.lineTo(bx - toeDir * 2.8, 98.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1d110a';
    ctx.fillRect(bx, 96.4, 3.2, 2.1);
  }

  // 2. Shaded right-side arm bent with hand resting on coat hip (tapered 2-tone volume).
  drawTaperedVolume(ctx, tx + 9.4, 44.5, 6.8, tx + 14.8, 54.5, tx + 10.6, 63.0, 4.3, '#3f612e', '#1d3115', '#5b8245', brambleLv);
  ctx.fillStyle = '#bf875f';
  ctx.beginPath(); ctx.ellipse(tx + 10.2, 64.0, 2.8, 2.5, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#eab98e';
  ctx.beginPath(); ctx.ellipse(tx + 9.4, 63.4, 1.7, 1.6, 0.2, 0, Math.PI * 2); ctx.fill();

  // 3. Tapered woodland merchant tailcoat with vertical upper-left lit / lower-right shaded split.
  const traceCoat = () => {
    ctx.beginPath();
    ctx.moveTo(tx - 8.8, 40.5);
    ctx.quadraticCurveTo(tx, 39.2, tx + 8.8, 40.5);
    ctx.quadraticCurveTo(tx + 12.2, 43.8, tx + 9.8, 59.5);
    ctx.quadraticCurveTo(tx + 12.8, 72.0, tx + 12.4, 83.8);
    ctx.quadraticCurveTo(tx + 3.5, 85.0, tx + 0.6, 82.5);
    ctx.lineTo(tx - 0.6, 82.5);
    ctx.quadraticCurveTo(tx - 3.5, 85.0, tx - 12.4, 83.8);
    ctx.quadraticCurveTo(tx - 12.8, 72.0, tx - 9.8, 59.5);
    ctx.quadraticCurveTo(tx - 12.2, 43.8, tx - 8.8, 40.5);
    ctx.closePath();
  };
  ctx.save();
  traceCoat();
  ctx.fillStyle = '#3d5e2c';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#568040';
  ctx.fillRect(tx - 14, 39, 14.4, 47);
  ctx.fillStyle = '#253d1c';
  ctx.fillRect(tx + 0.4, 39, 14, 47);

  // Warm ochre inner waistcoat & leather merchant belt with brass buckle.
  ctx.fillStyle = '#c8953c';
  ctx.beginPath();
  ctx.moveTo(tx - 4.5, 41); ctx.lineTo(tx, 59); ctx.lineTo(tx + 4.5, 41); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#876020';
  ctx.beginPath();
  ctx.moveTo(tx, 41); ctx.lineTo(tx, 59); ctx.lineTo(tx + 4.5, 41); ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4a2e19';
  ctx.fillRect(tx - 10.5, 58.8, 10.8, 3.2);
  ctx.fillStyle = '#28170b';
  ctx.fillRect(tx + 0.3, 58.8, 10.5, 3.2);
  ctx.fillStyle = '#e0b949';
  roundRect(ctx, tx - 2.4, 58.2, 4.8, 4.4, 1);
  ctx.fill();
  ctx.restore();

  // Rolled brown wool shawl lapels & sleeve shoulder caps.
  ctx.fillStyle = '#7c5036';
  ctx.beginPath();
  ctx.moveTo(tx - 7.8, 40.5); ctx.lineTo(tx - 1.2, 52.5); ctx.lineTo(tx - 4.8, 40.2); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#432819';
  ctx.beginPath();
  ctx.moveTo(tx + 7.8, 40.5); ctx.lineTo(tx + 1.2, 52.5); ctx.lineTo(tx + 4.8, 40.2); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5e8846';
  ctx.beginPath(); ctx.ellipse(tx - 9.8, 44.2, 3.6, 4.2, 0.25, 0, Math.PI * 2); ctx.fill();

  // 4. Lit left-side arm reaching toward stall counter, holding a small seed sample pouch.
  drawTaperedVolume(ctx, tx - 9.8, 44.5, 7.0, tx - 15.2, 53.5, tx - 19.6, 48.8, 4.4, '#568040', '#29431f', '#78a45b', brambleLv);
  ctx.fillStyle = '#82553a';
  ctx.beginPath(); ctx.ellipse(tx - 18.2, 49.8, 2.8, 1.6, -0.45, 0, Math.PI * 2); ctx.fill();
  // Small golden-tied sample pouch dangling from Bramble's outstretched hand.
  ctx.fillStyle = '#9c7840';
  ctx.beginPath(); ctx.ellipse(tx - 21.0, 54.0, 3.8, 4.4, 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e4c688';
  ctx.beginPath(); ctx.ellipse(tx - 22.0, 53.2, 2.4, 3.2, 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#be865e';
  ctx.beginPath(); ctx.ellipse(tx - 20.4, 48.8, 3.0, 2.6, -0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6cfa6';
  ctx.beginPath(); ctx.ellipse(tx - 21.2, 48.2, 2.1, 1.9, -0.2, 0, Math.PI * 2); ctx.fill();

  // 5. Silver-grey back hair mass + 2-tone sculpted head + shaded face (NO dot eyes!) + full beard.
  ctx.fillStyle = '#636a73';
  ctx.beginPath();
  ctx.ellipse(tx, 29.5, 10.8, 7.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#aeb6bf';
  ctx.beginPath();
  ctx.ellipse(tx - 7.2, 29.0, 4.0, 5.4, -0.15, 0, Math.PI * 2);
  ctx.fill();

  const traceBrambleHead = () => {
    ctx.beginPath();
    ctx.moveTo(tx, 20.8);
    ctx.bezierCurveTo(tx + 6.8, 20.8, tx + 9.4, 25.2, tx + 8.8, 31.2);
    ctx.bezierCurveTo(tx + 8.2, 35.8, tx + 4.4, 38.0, tx, 38.0);
    ctx.bezierCurveTo(tx - 4.4, 38.0, tx - 8.2, 35.8, tx - 8.8, 31.2);
    ctx.bezierCurveTo(tx - 9.4, 25.2, tx - 6.8, 20.8, tx, 20.8);
    ctx.closePath();
  };
  ctx.save();
  traceBrambleHead();
  ctx.fillStyle = '#f4cba0';
  ctx.fill();
  ctx.clip();

  // Shaded lower-right skin hemisphere & sunlit upper-left forehead/cheek.
  ctx.fillStyle = '#bd845c';
  ctx.beginPath();
  ctx.ellipse(tx + 5.2, 31.8, 8.2, 9.4, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbe0bf';
  ctx.beginPath();
  ctx.ellipse(tx - 4.0, 27.2, 5.2, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft cast shadow under hat brim across upper brow.
  ctx.fillStyle = 'rgba(68,36,18,0.38)';
  ctx.beginPath();
  ctx.ellipse(tx + 0.8, 24.4, 10.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft shaded eye-socket hollows beneath bushy silver brows (no black dot eyes!).
  ctx.fillStyle = 'rgba(84,46,26,0.44)';
  ctx.beginPath();
  ctx.ellipse(tx - 3.4, 29.2, 2.2, 1.2, -0.06, 0, Math.PI * 2);
  ctx.ellipse(tx + 3.4, 29.2, 2.2, 1.2, 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4dae0';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(tx - 5.6, 28.0); ctx.quadraticCurveTo(tx - 3.4, 27.0, tx - 1.3, 28.1);
  ctx.stroke();
  ctx.strokeStyle = '#9aa2ac';
  ctx.beginPath();
  ctx.moveTo(tx + 1.3, 28.1); ctx.quadraticCurveTo(tx + 3.4, 27.0, tx + 5.6, 28.0);
  ctx.stroke();

  // Small sculpted nose shadow & sunlit nose bridge + warm ruddy cheek tone.
  ctx.fillStyle = 'rgba(112,58,34,0.48)';
  ctx.beginPath();
  ctx.moveTo(tx, 29.6); ctx.lineTo(tx + 2.1, 32.2); ctx.lineTo(tx - 0.6, 32.2); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,244,224,0.50)';
  ctx.beginPath();
  ctx.ellipse(tx - 0.6, 30.6, 0.95, 1.5, -0.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(218,110,92,0.36)';
  ctx.beginPath();
  ctx.ellipse(tx - 5.2, 31.6, 2.3, 1.5, 0, 0, Math.PI * 2);
  ctx.ellipse(tx + 5.2, 31.6, 2.3, 1.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Full sculpted wavy beard & mustache mass (lit upper-left silver, shaded lower-right slate).
  const traceBeard = () => {
    ctx.beginPath();
    ctx.moveTo(tx - 7.8, 31.8);
    ctx.quadraticCurveTo(tx - 9.2, 37.2, tx - 5.2, 41.2);
    ctx.quadraticCurveTo(tx, 44.2, tx + 5.2, 41.2);
    ctx.quadraticCurveTo(tx + 9.2, 37.2, tx + 7.8, 31.8);
    ctx.quadraticCurveTo(tx + 3.8, 34.0, tx, 33.4);
    ctx.quadraticCurveTo(tx - 3.8, 34.0, tx - 7.8, 31.8);
    ctx.closePath();
  };
  ctx.save();
  traceBeard();
  ctx.fillStyle = '#9aa2ab';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#ced4dc';
  ctx.fillRect(tx - 10, 31, 10, 14);
  ctx.fillStyle = '#5d646e';
  ctx.fillRect(tx + 0.4, 31, 10, 14);
  ctx.restore();

  // Sweeping two-tone mustache above beard hollow.
  ctx.fillStyle = '#dde2e8';
  ctx.beginPath();
  ctx.moveTo(tx, 32.5);
  ctx.quadraticCurveTo(tx - 3.5, 31.8, tx - 5.8, 34.2);
  ctx.quadraticCurveTo(tx - 2.6, 34.8, tx, 33.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7e8690';
  ctx.beginPath();
  ctx.moveTo(tx, 32.5);
  ctx.quadraticCurveTo(tx + 3.5, 31.8, tx + 5.8, 34.2);
  ctx.quadraticCurveTo(tx + 2.6, 34.8, tx, 33.8);
  ctx.closePath();
  ctx.fill();

  // 6. Wide felt traveller's hat (under-brim recess, 2-tone pinched crown, undulating brim & feather).
  ctx.fillStyle = '#24130c';
  ctx.beginPath();
  ctx.ellipse(tx, 22.8, 16.5, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const traceBrambleCrown = () => {
    ctx.beginPath();
    ctx.moveTo(tx - 9.2, 21.8);
    ctx.bezierCurveTo(tx - 8.8, 13.8, tx - 4.2, 12.2, tx - 1.2, 13.4);
    ctx.quadraticCurveTo(tx, 14.0, tx + 1.4, 13.2);
    ctx.bezierCurveTo(tx + 4.6, 12.2, tx + 8.8, 13.8, tx + 9.2, 21.8);
    ctx.closePath();
  };
  ctx.save();
  traceBrambleCrown();
  ctx.fillStyle = '#613c2b';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#8a5941';
  ctx.fillRect(tx - 10, 11, 10, 12);
  ctx.fillStyle = '#381f15';
  ctx.fillRect(tx + 0.3, 11, 10, 12);
  ctx.restore();

  // Moss-ochre hatband + small tucked leaf-feather on lit left side.
  ctx.fillStyle = '#b89236';
  ctx.fillRect(tx - 8.8, 19.2, 9.0, 2.2);
  ctx.fillStyle = '#6e541a';
  ctx.fillRect(tx + 0.2, 19.2, 8.6, 2.2);
  drawOrganicLeaf(ctx, tx - 7.5, 19.6, 7.5, 2.1, -2.15, -0.8, '#86b454', '#3b5c24', '#d8efa4', 'lance', 1, brambleLv);

  const traceBrambleBrim = () => {
    ctx.beginPath();
    ctx.moveTo(tx - 16.8, 22.4);
    ctx.bezierCurveTo(tx - 9, 18.2, tx + 9, 18.2, tx + 16.8, 22.6);
    ctx.bezierCurveTo(tx + 9, 25.4, tx - 9, 25.4, tx - 16.8, 22.4);
    ctx.closePath();
  };
  ctx.save();
  traceBrambleBrim();
  ctx.fillStyle = '#633d2c';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#8e5d44';
  ctx.fillRect(tx - 18, 17, 18, 9);
  ctx.fillStyle = '#382016';
  ctx.fillRect(tx + 0.4, 17, 18, 9);
  ctx.restore();
}

function drawProps(ctx, state, ui, time) {
  const rain = state.weather === 'rain';
  if (state.trader) drawTraderStall(ctx);

  // Fence along the top of the garden: contact shadow per picket, two-tone
  // upper-left lit / lower-right shaded cedar, and wood grain streaks per plank.
  let picketIdx = 0;
  for (let x = 30; x < 850; x += 46) {
    drawContactShadow(ctx, x + 4, 109.5, 7.5, 3.2, 0.20, 2.5, 1.4);
  }

  // Horizontal fence rail behind/linking pickets (wood-grained per rail board).
  const railGrad = ctx.createLinearGradient(24, 101, 24, 108);
  railGrad.addColorStop(0, rain ? '#704a2b' : '#865830');
  railGrad.addColorStop(0.55, rain ? '#583920' : '#6b4423');
  railGrad.addColorStop(1, rain ? '#392313' : '#462b15');
  ctx.fillStyle = railGrad;
  ctx.fillRect(24, 102, 832, 5.5);
  for (let seg = 0; seg < 4; seg++) {
    drawWoodGrain(ctx, 24 + seg * 208, 102, 208, 5.5, 'h', 50 + seg, 1);
  }
  ctx.strokeStyle = rain ? 'rgba(205,225,250,0.16)' : 'rgba(255,226,172,0.28)';
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(24, 102.5); ctx.lineTo(856, 102.5); ctx.stroke();

  for (let x = 30; x < 850; x += 46) {
    const pg = ctx.createLinearGradient(x, 88, x + 8, 110);
    pg.addColorStop(0, rain ? '#754e2e' : '#8c5d34');
    pg.addColorStop(0.55, rain ? '#5b3b21' : '#6b4423');
    pg.addColorStop(1, rain ? '#3a2414' : '#472c16');
    ctx.fillStyle = pg;
    ctx.fillRect(x, 96, 8, 14);
    ctx.beginPath(); ctx.moveTo(x, 96); ctx.lineTo(x + 4, 88); ctx.lineTo(x + 8, 96); ctx.closePath(); ctx.fill();
    drawWoodGrain(ctx, x, 92, 8, 18, 'v', picketIdx++, 1);
    // Upper-left lit picket edge.
    ctx.strokeStyle = rain ? 'rgba(205,225,250,0.15)' : 'rgba(255,228,176,0.26)';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x + 0.6, 109); ctx.lineTo(x + 0.6, 96); ctx.lineTo(x + 4, 88.8); ctx.stroke();
  }

  // Scarecrow at the garden's right edge — soft contact shadow + 2-tone lit/shaded wood, hat crown & stitched tunic.
  const sx = 848, sy = 250;
  drawContactShadow(ctx, sx, sy + 10, 18, 5.5, 0.23, 4, 2);
  drawPaintedStem(ctx, sx, sy - 46, sx, sy - 18, sx, sy + 10, 4.2, '#5a3a20', '#2e1b0d', '#8a603c');
  drawPaintedStem(ctx, sx - 13, sy - 26, sx, sy - 26, sx + 13, sy - 26, 4.0, '#5a3a20', '#2e1b0d', '#8a603c');

  const scHead = ctx.createLinearGradient(sx - 9, sy - 60, sx + 9, sy - 44);
  scHead.addColorStop(0, '#f4cca2');
  scHead.addColorStop(1, '#bd8960');
  ctx.fillStyle = scHead;
  ctx.beginPath(); ctx.arc(sx, sy - 52, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3d281a';
  ctx.beginPath(); ctx.arc(sx - 3, sy - 52, 1.1, 0, Math.PI * 2); ctx.arc(sx + 3, sy - 52, 1.1, 0, Math.PI * 2); ctx.fill();

  const scHat = ctx.createLinearGradient(sx - 15, sy - 65, sx + 15, sy - 54);
  scHat.addColorStop(0, '#f2d574');
  scHat.addColorStop(0.55, '#cfa840');
  scHat.addColorStop(1, '#8c681c');
  ctx.fillStyle = scHat;
  ctx.beginPath(); ctx.ellipse(sx, sy - 58, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(sx, sy - 59, 7.5, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#7a4a3a'; ctx.fillRect(sx - 7, sy - 59.5, 14, 2);

  const scCoat = ctx.createLinearGradient(sx - 13, sy - 26, sx + 13, sy - 4);
  scCoat.addColorStop(0, '#a67038');
  scCoat.addColorStop(0.55, '#8a5a2a');
  scCoat.addColorStop(1, '#553416');
  ctx.fillStyle = scCoat;
  roundRect(ctx, sx - 13, sy - 26, 26, 22, 3); ctx.fill();
  drawWoodGrain(ctx, sx - 13, sy - 26, 26, 22, 'v', 61, 0.65);
  ctx.fillStyle = '#d4ad32'; ctx.fillRect(sx - 13, sy - 26, 26, 4);

  // Beehive mounted ON the top fence rail: soft lower-right contact shadow +
  // 3-tone upper-left warm lit / lower-right cool shaded woven straw skep tiers.
  const hx = 228, hy = 102;
  drawContactShadow(ctx, hx, hy + 2, 21, 6.5, 0.25, 4, 2.2);
  ctx.fillStyle = '#4a2f1a';
  ctx.fillRect(hx - 3, hy - 4, 6, 10);
  drawWoodGrain(ctx, hx - 3, hy - 4, 6, 10, 'v', 62, 1);

  for (let i = 0; i < 3; i++) {
    const ty = hy - 8 - i * 11;
    const rx = 16 - i * 2, ry = 7.2;
    const hg = ctx.createLinearGradient(hx - rx, ty - ry, hx + rx, ty + ry);
    hg.addColorStop(0, i === 1 ? '#eab848' : '#f5cb5c');
    hg.addColorStop(0.52, i === 1 ? '#c2922c' : '#d6a638');
    hg.addColorStop(1, '#7c5616');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(hx, ty, rx, ry, 0, 0, Math.PI * 2); ctx.fill();

    // Subtle woven straw coil grooves + upper-left highlight arc.
    ctx.strokeStyle = 'rgba(64,38,8,0.34)';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.ellipse(hx, ty, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(hx, ty + 1.5, rx * 0.85, ry * 0.45, 0, 0.1 * Math.PI, 0.9 * Math.PI); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,204,0.38)';
    ctx.beginPath(); ctx.ellipse(hx - 2, ty - 2, rx * 0.55, ry * 0.36, -0.15, Math.PI * 0.95, Math.PI * 1.85); ctx.stroke();
  }
  ctx.fillStyle = '#24160b';
  roundRect(ctx, hx - 3, hy - 12.5, 6, 4.5, 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,224,148,0.35)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(hx - 2.5, hy - 8); ctx.lineTo(hx + 2.5, hy - 8); ctx.stroke();

  // Bees hovering over the garden.
  for (let i = 0; i < 3; i++) {
    const bx = 120 + ((time * 0.05 + i * 200) % 500);
    const by = 548 + Math.sin(time * 0.004 + i * 2) * 18;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(bx - 1, by - 3.5, 2.6, 1.5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2018';
    ctx.beginPath(); ctx.arc(bx, by, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(bx - 2, by - 2, 4, 2);
  }
}

// Atmospheric lighting composited over the garden area ONLY (not over HUD text panels):
// gentle warm upper-left radial wash + weather mood + Moonmelon jade spill in rain.
function drawLighting(ctx, state, time) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 96, 866, 548);
  ctx.clip();

  // Gentle warm light wash from the upper-left corner over the garden area.
  const warmAlpha = state.weather === 'sunny' ? 0.16 : state.weather === 'cloudy' ? 0.07 : 0.045;
  const ulWash = ctx.createRadialGradient(48, 88, 24, 48, 88, 820);
  ulWash.addColorStop(0, `rgba(255,244,214,${warmAlpha})`);
  ulWash.addColorStop(0.48, `rgba(255,220,162,${(warmAlpha * 0.38).toFixed(3)})`);
  ulWash.addColorStop(1, 'rgba(30,24,42,0.04)');
  ctx.fillStyle = ulWash;
  ctx.fillRect(0, 96, 866, 548);

  if (state.weather === 'cloudy') {
    ctx.fillStyle = 'rgba(136,156,178,0.075)';
    ctx.fillRect(0, 96, 866, 548);
  } else if (state.weather === 'rain') {
    ctx.fillStyle = 'rgba(48,68,98,0.13)';
    ctx.fillRect(0, 96, 866, 548);

    // Subtle rain streaks slanting across the garden (pure canvas lines, never fx droplets).
    const nRain = state.day >= 20 ? 75 : 42;
    ctx.strokeStyle = 'rgba(205,225,255,0.20)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < nRain; i++) {
      const rx = (i * 67 + time * 0.9) % 860;
      const ry = 98 + ((i * 103 + time * 1.6) % 536);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 14); ctx.stroke();
    }

    // Jade spill: every ripe moonmelon lights the wet soil around it.
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    for (let i = 0; i < state.plots.length; i++) {
      const plot = state.plots[i];
      if (plot.crop !== 'moonmelon' || !isMature(plot)) continue;
      const r = plotRect(i);
      const mx = r.x + r.w / 2 - 8, my = r.y + r.h - 38;
      const glow = ctx.createRadialGradient(mx, my, 2, mx, my, 64);
      glow.addColorStop(0, `rgba(150,234,142,${(0.22 + pulse * 0.08).toFixed(3)})`);
      glow.addColorStop(1, 'rgba(150,234,142,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(mx, my, 64, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(174,244,164,${(0.11 + pulse * 0.05).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(mx, r.y + r.h - 12, 31, 5.2, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

// Whole-frame finishing pass: very subtle warm color grade + soft radial vignette
// kept gentle at the corners so HUD panels and hotbar stay crisp and legible.
function drawColorGradeAndVignette(ctx, weather) {
  ctx.fillStyle = weather === 'rain' ? 'rgba(255,218,168,0.018)' : 'rgba(255,214,154,0.032)';
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.48, cy = H * 0.48;
  const vig = ctx.createRadialGradient(cx, cy, 340, cx, cy, 780);
  vig.addColorStop(0, 'rgba(20,12,4,0)');
  vig.addColorStop(0.62, 'rgba(20,12,4,0.035)');
  vig.addColorStop(1, 'rgba(20,12,4,0.17)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function drawCalendar(ctx, state) {
  const { x, y, w, h } = hudPanels().calendar;
  woodPanel(ctx, x, y, w, h, 'Season Calendar — Spring');
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '13px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Day ${state.day} of ${SEASON_DAYS}  ·  ${daysLeft(state)} days to the Frost Moon`, x + 18, y + 52);

  ctx.fillStyle = '#1a1208';
  roundRect(ctx, x + 18, y + 60, w - 36, 10, 5); ctx.fill();
  const barGrad = ctx.createLinearGradient(x + 18, y + 60, x + 18, y + 70);
  barGrad.addColorStop(0, '#9cc2ec');
  barGrad.addColorStop(1, '#6892c4');
  ctx.fillStyle = barGrad;
  roundRect(ctx, x + 18, y + 60, (w - 36) * (state.day / SEASON_DAYS), 10, 5); ctx.fill();

  const cw = 44, ch = 24, gx = x + 18, gy = y + 78;
  for (let d = 1; d <= SEASON_DAYS; d++) {
    const cx = gx + ((d - 1) % 7) * (cw + 5);
    const cy = gy + Math.floor((d - 1) / 7) * (ch + 4);
    const isToday = d === state.day;
    const isPast = d < state.day;
    ctx.fillStyle = isToday ? '#f2c230' : isPast ? '#4a3a22' : '#5d4a2a';
    roundRect(ctx, cx, cy, cw, ch, 5); ctx.fill();
    if (!isToday) drawWoodGrain(ctx, cx + 1, cy + 1, cw - 2, ch - 2, 'h', d + 10, 0.55);
    ctx.fillStyle = isToday ? '#2e2018' : '#f5e9c8';
    ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(String(d), cx + cw / 2, cy + 17);
  }
  const lx = gx + 6 * (cw + 5), ly = gy + 3 * (ch + 4);
  weatherGlyph(ctx, 'frost', lx + cw - 9, ly + 8, 5);

  const label = { sunny: 'Sunny', cloudy: 'Cloudy', rain: 'Rain', frost: 'Frost' };
  weatherGlyph(ctx, state.weather, x + 24, y + h - 20, 7);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Today: ${label[state.weather]}   Next: ${state.forecast.slice(1).map((f) => label[f]).join(' · ')}`, x + 38, y + h - 16);
}

function drawInventory(ctx, state) {
  const { x, y, w, h } = hudPanels().inventory;
  woodPanel(ctx, x, y, w, h, 'Seed & Harvest Inventory');
  let cy = y + 48;
  for (const key of CROP_KEYS) {
    const crop = CROPS[key];
    ctx.fillStyle = '#f5e9c8';
    ctx.font = '13px Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText(`${crop.name}`, x + 18, cy);
    // 2-tone fruit dot.
    ctx.fillStyle = shade(crop.fruit, -28);
    ctx.beginPath(); ctx.arc(x + 150.6, cy - 3.4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = crop.fruit;
    ctx.beginPath(); ctx.arc(x + 150, cy - 4, 4.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.arc(x + 148.4, cy - 5.6, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5e9c8';
    ctx.textAlign = 'left';
    ctx.fillText(`seeds ×${state.seeds[key]}`, x + 164, cy);
    ctx.textAlign = 'right';
    ctx.fillText(`harvested ×${state.harvest[key]}`, x + w - 18, cy);
    cy += 17;
  }
  ctx.fillStyle = '#c9a227';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Compost ×${state.compost}  ·  Bees helped ×${state.bees}`, x + 18, y + h - 22);
}

function drawMarket(ctx, state) {
  const { x, y, w, h } = hudPanels().market;
  woodPanel(ctx, x, y, w, h, 'Market Stall');
  const coinGrad = ctx.createLinearGradient(x + 18, y + 42, x + 38, y + 62);
  coinGrad.addColorStop(0, '#ffe066');
  coinGrad.addColorStop(1, '#c89218');
  ctx.fillStyle = coinGrad;
  ctx.beginPath(); ctx.arc(x + 28, y + 52, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#9e741c'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#2e2018';
  ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('c', x + 28, y + 56);
  ctx.fillStyle = '#f2c230';
  ctx.font = 'bold 22px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`${state.coins}c`, x + 44, y + 60);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '12px Georgia, serif';
  ctx.fillText(`Goal ${GOAL_COINS}c before the Frost Moon`, x + 120, y + 58);
  ctx.fillStyle = '#1a1208';
  roundRect(ctx, x + 18, y + 70, w - 36, 12, 6); ctx.fill();
  ctx.fillStyle = state.coins >= GOAL_COINS ? '#7fae4c' : '#f2c230';
  roundRect(ctx, x + 18, y + 70, (w - 36) * Math.min(1, state.coins / GOAL_COINS), 12, 6); ctx.fill();

  const parts = CROP_KEYS.map((k) => `${CROPS[k].name} ${sellValue(state, k)}c`);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '11px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(parts.join('   ·   '), x + 18, y + 102);

  if (state.trader) {
    ctx.fillStyle = '#f2c230';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText(`Trader Bramble: ${CROPS[state.trader.crop].name} seeds 40% off ×${state.trader.stock}`, x + 18, y + h - 22);
  } else {
    ctx.fillStyle = '#b8a888';
    ctx.font = '12px Georgia, serif';
    ctx.fillText('Buy seeds: pick a seed (2–5) + press B.', x + 18, y + h - 22);
  }
}

// Drawn tool icons (canvas paths, never OS emoji).
function drawToolIcon(ctx, id, cx, cy, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  if (id === 'water') {
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.quadraticCurveTo(6, 0, 0, 7); ctx.quadraticCurveTo(-6, 0, 0, -8); ctx.fill();
  } else if (id.startsWith('seed-')) {
    ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(0, -2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-4, -3, 4.5, 2.5, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4, -3, 4.5, 2.5, 0.6, 0, Math.PI * 2); ctx.fill();
    if (id === 'seed-dewberry') {
      ctx.beginPath(); ctx.arc(-3, 4, 2.4, 0, Math.PI * 2); ctx.arc(3, 4, 2.4, 0, Math.PI * 2); ctx.arc(0, 6, 2.4, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'seed-pepper') {
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.quadraticCurveTo(5, 0, 0, 7); ctx.quadraticCurveTo(-2, 0, 0, -7); ctx.fill();
    } else if (id === 'seed-moonmelon') {
      ctx.fillStyle = 'rgba(150,230,140,0.35)';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 0, 2.5, 5.5, 0, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (id === 'harvest') {
    ctx.beginPath(); ctx.arc(0, -4, 6, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7, -2); ctx.lineTo(7, -2); ctx.lineTo(5, 7); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
  } else if (id === 'shovel') {
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-4, 8); ctx.lineTo(4, 8); ctx.closePath(); ctx.fill();
  } else if (id === 'feed') {
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(2, -2); ctx.lineTo(8, 0); ctx.lineTo(2, 2); ctx.lineTo(0, 8); ctx.lineTo(-2, 2); ctx.lineTo(-8, 0); ctx.lineTo(-2, -2);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawBelt(ctx, ui, state, time) {
  const { x, y, w, h } = BELT;
  woodPanel(ctx, x, y, w, h, null);
  // Extra long-plank wood grain across the full hotbar beam.
  for (let seg = 0; seg < 5; seg++) {
    drawWoodGrain(ctx, x + 10 + seg * 242, y + 6, 240, h - 12, 'h', 20 + seg, 0.9);
  }
  const tools = [
    { id: 'water', label: 'Water', key: '1' },
    { id: 'seed-sunbean', label: 'Sunbean', key: '2' },
    { id: 'seed-dewberry', label: 'Dewberry', key: '3' },
    { id: 'seed-pepper', label: 'Pepper', key: '4' },
    { id: 'seed-moonmelon', label: 'Moonmelon', key: '5' },
    { id: 'harvest', label: 'Harvest', key: '6' },
    { id: 'shovel', label: 'Shovel', key: '7' },
    { id: 'feed', label: 'Feed', key: '8' },
  ];
  const tw = 128;
  tools.forEach((t, i) => {
    const tx = x + 14 + i * (tw + 8);
    const active = ui.tool === t.id && !(state.weather === 'rain' && t.id === 'water');
    if (active) {
      const ag = ctx.createLinearGradient(tx, y + 10, tx + tw, y + 54);
      ag.addColorStop(0, '#fad452');
      ag.addColorStop(1, '#dcab20');
      ctx.fillStyle = ag;
    } else {
      const wg = ctx.createLinearGradient(tx, y + 10, tx + tw, y + 54);
      wg.addColorStop(0, '#574429');
      wg.addColorStop(1, '#3d2e1a');
      ctx.fillStyle = wg;
    }
    roundRect(ctx, tx, y + 10, tw, 44, 8); ctx.fill();
    if (!active) {
      drawWoodGrain(ctx, tx + 2, y + 12, tw - 4, 40, 'h', 40 + i, 0.85);
      ctx.strokeStyle = 'rgba(245,220,160,0.16)';
      ctx.lineWidth = 1;
      roundRect(ctx, tx + 0.5, y + 10.5, tw - 1, 43, 8); ctx.stroke();
    } else {
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 2;
      roundRect(ctx, tx + 2, y + 12, tw - 4, 40, 7); ctx.stroke();
    }
    const iconColor = active ? '#2e2018' : '#f5e9c8';
    drawToolIcon(ctx, t.id, tx + 17, y + 30, iconColor);
    ctx.fillStyle = iconColor;
    ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText(t.label, tx + 30, y + 30);
    ctx.font = '10px Georgia, serif';
    ctx.fillStyle = active ? '#5d4a2a' : '#b8a888';
    ctx.textAlign = 'center';
    let sub = `[${t.key}]`;
    if (t.id.startsWith('seed-')) sub += ` ×${state.seeds[t.id.slice(5)]}`;
    ctx.fillText(sub, tx + tw / 2, y + 47);
  });

  const bx = x + w - 132, by = y + 10;
  const pulse = 0.5 + 0.5 * Math.sin(time * 0.003);
  ctx.fillStyle = `rgba(242,194,48,${(0.85 + pulse * 0.15).toFixed(3)})`;
  roundRect(ctx, bx, by, 118, 44, 8); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(bx + 24, by + 22, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c230';
  ctx.beginPath(); ctx.arc(bx + 27, by + 19, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText('End Day', bx + 40, by + 28);
}

function drawFx(ctx, fx, time) {
  for (const p of fx.particles) {
    const age = (time - p.born) / p.life;
    if (age >= 1) continue;
    ctx.globalAlpha = 1 - age;
    if (p.kind === 'drop') {
      ctx.fillStyle = '#7fb8e8';
      ctx.beginPath(); ctx.arc(p.x, p.y + age * 30, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(240,250,255,0.65)';
      ctx.beginPath(); ctx.arc(p.x - 1, p.y + age * 30 - 1, 1.2, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(p.x, p.y - age * 24, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff5c2';
      ctx.beginPath(); ctx.arc(p.x - 0.7, p.y - age * 24 - 0.7, 1.2, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'leaf') {
      ctx.fillStyle = '#7fae4c';
      ctx.beginPath(); ctx.ellipse(p.x + age * 20, p.y + age * 26, 4, 2.5, age * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const t of fx.texts) {
    const age = (time - t.born) / t.life;
    if (age >= 1) continue;
    ctx.globalAlpha = 1 - age;
    ctx.font = 'bold 13px Georgia, serif';
    const tw = ctx.measureText(t.text).width + 14;
    let px = t.x;
    let py = t.y - age * 34;
    if (t.clamp) {
      const c = t.clamp;
      px = Math.max(c.x + tw / 2 + 2, Math.min(px, c.x + c.w - tw / 2 - 2));
      py = Math.max(c.y + 9, Math.min(py, c.y + c.h - 9));
    }
    ctx.fillStyle = 'rgba(20,12,4,0.28)';
    roundRect(ctx, px - tw / 2 + 1, py - 7.5, tw, 18, 9); ctx.fill();
    ctx.fillStyle = '#f2c230';
    roundRect(ctx, px - tw / 2, py - 9, tw, 18, 9); ctx.fill();
    ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 1;
    roundRect(ctx, px - tw / 2, py - 9, tw, 18, 9); ctx.stroke();
    ctx.fillStyle = '#2e2018';
    ctx.textAlign = 'center';
    ctx.fillText(t.text, px, py + 4.5);
    ctx.globalAlpha = 1;
  }
}

function drawBanner(ctx, state) {
  if (state.phase === 'play') return;
  ctx.fillStyle = 'rgba(20,12,6,0.72)';
  ctx.fillRect(0, 0, W, H);
  woodPanel(ctx, 340, 220, 600, 240, null);
  ctx.fillStyle = '#f2c230';
  ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(state.phase === 'won' ? 'A Season Well Grown!' : 'The Frost Moon Came', 640, 300);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '16px Georgia, serif';
  const lines = state.phase === 'won'
    ? [`You earned ${state.coins}c — past the ${GOAL_COINS}c goal.`, `${state.stats.harvested} harvests · ${state.stats.planted} plantings · ${state.bees} bee visits.`]
    : [`Only ${state.coins}c of ${GOAL_COINS}c before the frost.`, 'The garden sleeps — try a faster crop next season.'];
  ctx.fillText(lines[0], 640, 340);
  ctx.fillText(lines[1], 640, 368);
  ctx.fillStyle = '#c9a227';
  ctx.font = '14px Georgia, serif';
  ctx.fillText('Press R to plant a new season', 640, 420);
}

function drawLog(ctx, state) {
  ctx.fillStyle = 'rgba(22,14,7,0.68)';
  roundRect(ctx, 24, 614, 832, 24, 8); ctx.fill();
  drawWoodGrain(ctx, 28, 616, 824, 20, 'h', 58, 0.55);
  ctx.strokeStyle = 'rgba(201,162,39,0.28)';
  ctx.lineWidth = 1;
  roundRect(ctx, 24.5, 614.5, 831, 23, 8); ctx.stroke();
  ctx.fillStyle = '#e8d9b0';
  ctx.font = '10px Georgia, serif'; ctx.textAlign = 'left';
  state.log.slice(0, 2).forEach((line, i) => ctx.fillText(line.slice(0, 110), 36, 625 + i * 11));
}

export function draw(ctx, state, ui, fx, time) {
  ctx.save();
  drawSky(ctx, time, state.weather, ui.shot === 'rain');
  drawGround(ctx, time, state.weather);
  for (let b = 0; b < 4; b++) drawBed(ctx, b, state, time);
  for (let i = 0; i < state.plots.length; i++) {
    const plot = state.plots[i];
    const r = plotRect(i);
    drawSoilPatch(ctx, plot, i, r, state.weather);
    if (plot.crop) drawPlant(ctx, plot, i, r, time);
    else if (ui.hoverPlot === i) {
      ctx.strokeStyle = 'rgba(242,194,48,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      roundRect(ctx, r.x, r.y, r.w, r.h, 6); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  drawProps(ctx, state, ui, time);
  for (let b = 0; b < 4; b++) drawBedLabel(ctx, b);
  drawGardener(ctx, state, ui, time);
  drawLighting(ctx, state, time);
  drawCalendar(ctx, state);
  drawInventory(ctx, state);
  drawMarket(ctx, state);
  drawBelt(ctx, ui, state, time);
  drawLog(ctx, state);
  // Subtle warm color grade + soft vignette BEFORE crisp plant badges & fx popups.
  drawColorGradeAndVignette(ctx, state.weather);
  for (let i = 0; i < state.plots.length; i++) {
    if (state.plots[i].crop) drawPlantLabels(ctx, state.plots[i], plotRect(i));
  }
  drawFx(ctx, fx, time);
  drawBanner(ctx, state);
  ctx.restore();
}
