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

// Per-plot deterministic plant jitter + pre-shifted 3-tone palettes (base,
// lower-right cool shade, upper-left warm highlight) keyed purely by plotIdx.
const PLOT_PLANT_DATA = (() => {
  const data = [];
  for (let idx = 0; idx < 24; idx++) {
    const rng = mulberry(((idx + 1) * 0x9e3779b1) >>> 0);
    const hueShift = (rng() * 2 - 1) * 4;         // +-4 degrees
    const scale = 0.94 + rng() * 0.12;            // 0.94..1.06
    const lean = (rng() * 2 - 1) * 0.068;         // slight natural lean around plant base

    const palettes = {};
    for (const key of CROP_KEYS) {
      const c = CROPS[key];
      palettes[key] = {
        sproutBase: shiftColorHsl(c.sprout, hueShift, 0, 1),
        sproutShade: shiftColorHsl(c.sprout, hueShift - 5, -0.14, 1.05),
        sproutLight: shiftColorHsl(c.sprout, hueShift + 4, 0.15, 0.95),

        leafBase: shiftColorHsl(c.leaf, hueShift, 0, 1),
        leafAlt: shiftColorHsl(c.leaf, hueShift + 3, 0.05, 1.02),
        leafBack: shiftColorHsl(c.leaf, hueShift - 4, -0.09, 1.04),
        leafShade: shiftColorHsl(c.leaf, hueShift - 6, -0.14, 1.08),
        leafLight: shiftColorHsl(c.leaf, hueShift + 5, 0.16, 0.92),

        fruitBase: shiftColorHsl(c.fruit, hueShift, 0, 1),
        fruitShade: shiftColorHsl(c.fruit, hueShift - 6, -0.17, 1.08),
        fruitLight: shiftColorHsl(c.fruit, hueShift + 4, 0.17, 0.94),
      };
    }
    data.push({ hueShift, scale, lean, palettes });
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

// ---- Per-species silhouettes: 3-tone shading + deterministic per-plot jitter ----
// All plant geometry below draws in local coordinates anchored at (0, 0) = plant base.

function drawSprout(ctx, crop, pal) {
  if (crop.key === 'moonmelon') {
    drawPaintedStem(ctx, 0, 0, -4, -12, -11, -13, 2.5, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    drawPaintedStem(ctx, 0, 0, 4, -12, 11, -13, 2.5, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    leafAt(ctx, -11, -14, 4.6, 2.8, -0.35, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
    leafAt(ctx, 11, -14, 4.6, 2.8, 0.35, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
  } else if (crop.key === 'pepper') {
    drawPaintedStem(ctx, 0, 0, -2.5, -8, -5, -16, 2.4, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    drawPaintedStem(ctx, 0, 0, 2.5, -8, 5, -16, 2.4, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    leafAt(ctx, -6, -16.5, 4.2, 2.4, -0.7, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
    leafAt(ctx, 6, -16.5, 4.2, 2.4, 0.7, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
  } else if (crop.key === 'dewberry') {
    drawPaintedStem(ctx, 0, 0, -6, -8, -10, -16, 2.4, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    drawPaintedStem(ctx, 0, 0, 6, -8, 10, -16, 2.4, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    leafAt(ctx, -10, -16.5, 4.4, 2.6, -0.5, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
    leafAt(ctx, 10, -16.5, 4.4, 2.6, 0.5, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
  } else {
    drawPaintedStem(ctx, 0, 0, -3, -10, -9, -13, 2.5, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    drawPaintedStem(ctx, 0, 0, 3, -10, 9, -13, 2.5, pal.sproutBase, pal.sproutShade, pal.sproutLight);
    leafAt(ctx, -9.5, -14, 4.5, 3.0, -0.3, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
    leafAt(ctx, 9.5, -14, 4.5, 3.0, 0.3, pal.sproutBase, 'rgba(16,42,18,0.32)', 'rgba(255,252,216,0.34)');
  }
}

function drawSunbean(ctx, stage, sway, plot, time, pal) {
  const h = stage === 1 ? 26 : stage === 2 ? 46 : 64;
  const topX = sway * 0.6, topY = -h;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    const rg = ctx.createRadialGradient(-3, -h * 0.62, 4, 0, -h * 0.6, 36);
    rg.addColorStop(0, `rgba(248,206,68,${(0.14 + pulse * 0.10).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(248,206,68,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, -h * 0.6, 36, 0, Math.PI * 2); ctx.fill();
  }

  // Back shaded foliage pair on mature plants for 2.5D canopy volume.
  if (stage >= 2) {
    leafAt(ctx, -8 + sway * 0.25, -h * 0.55, 10, 4.8, -0.85, pal.leafBack, 'rgba(10,26,12,0.40)', 'rgba(235,245,190,0.16)');
    leafAt(ctx, 9 + sway * 0.25, -h * 0.42, 10, 4.8, 0.85, pal.leafBack, 'rgba(10,26,12,0.42)', 'rgba(235,245,190,0.14)');
  }

  // Tall upright 3-tone stalk.
  drawPaintedStem(ctx, 0, 0, sway, -h * 0.6, topX, topY, 3.4, '#4a7a2e', '#264718', '#86b858');

  // Layered leaves up the stalk (upper-left leaves catch warmer light).
  const nLeaves = stage === 1 ? 2 : stage === 2 ? 4 : 5;
  for (let i = 0; i < nLeaves; i++) {
    const ly = -10 - (i * (h - 12)) / Math.max(1, nLeaves - 1);
    const side = i % 2 === 0 ? -1 : 1;
    const fill = side < 0 ? pal.leafAlt : pal.leafBase;
    leafAt(ctx, side * 10 + sway * 0.3, ly, 11.2, 5.6, side * 0.58, fill);
  }

  if (stage === 2) {
    // 3-tone yellow flower buds at the crown.
    for (let i = 0; i < 3; i++) {
      const bx = topX - 10 + i * 10;
      const by = topY - 4 + (i % 2) * 6;
      ctx.fillStyle = pal.fruitBase;
      ctx.beginPath(); ctx.arc(bx, by, 4.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.fruitShade;
      ctx.beginPath(); ctx.arc(bx + 1.2, by + 1.3, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = pal.fruitLight;
      ctx.beginPath(); ctx.arc(bx - 1.3, by - 1.4, 2.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8c641c';
      ctx.beginPath(); ctx.arc(bx + 0.3, by + 0.3, 1.3, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (stage === 3) {
    // Hanging 3-tone golden sunbean pods: base, lower-right cool amber shade, upper-left warm highlight.
    for (let i = 0; i < 4; i++) {
      const px = topX - 18 + i * 12;
      const py = -h + 16 + (i % 2) * 10;
      drawPaintedStem(ctx, px, py - 10, px - 0.5, py - 7, px, py - 4, 1.7, '#4a7a2e', '#264718', '#86b858');

      // Pod silhouette.
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(px, py + 4, 5.2, 11.2, (i - 1.5) * 0.05, 0, Math.PI * 2);
      ctx.fillStyle = pal.fruitBase;
      ctx.fill();
      ctx.clip();

      // Lower-right cool shade mass.
      ctx.fillStyle = 'rgba(138,82,8,0.52)';
      ctx.beginPath();
      ctx.ellipse(px + 2.4, py + 7.2, 4.8, 8.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Upper-left warm sunlit highlight ridge + bean seed contours.
      ctx.fillStyle = 'rgba(255,244,172,0.55)';
      ctx.beginPath();
      ctx.ellipse(px - 2.0, py + 0.8, 3.2, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();

      for (const syOff of [-2.5, 3.5, 9]) {
        ctx.fillStyle = 'rgba(255,252,215,0.28)';
        ctx.beginPath(); ctx.arc(px - 1.1, py + syOff, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(48,26,4,0.45)';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.ellipse(px, py + 4, 5.2, 11.2, (i - 1.5) * 0.05, 0, Math.PI * 2);
      ctx.stroke();

      // Calyx cap at pod crown (2-tone green).
      ctx.fillStyle = '#3a6622';
      ctx.beginPath();
      ctx.moveTo(px - 3.5, py - 5.5); ctx.lineTo(px, py - 8); ctx.lineTo(px + 3.5, py - 5.5); ctx.lineTo(px, py - 3.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7eb24e';
      ctx.beginPath();
      ctx.moveTo(px - 3.2, py - 5.6); ctx.lineTo(px, py - 7.8); ctx.lineTo(px - 0.3, py - 4.4);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawDewberry(ctx, stage, sway, plot, time, pal) {
  const canes = stage === 1 ? 1 : stage === 2 ? 2 : 3;
  const reach = stage === 1 ? 20 : stage === 2 ? 34 : 44;

  // Back shaded crown leaves at the base of mature/mid canes.
  if (stage >= 2) {
    leafAt(ctx, -9, -11, 8.5, 4.2, -0.45, pal.leafBack, 'rgba(10,28,18,0.42)', 'rgba(215,245,215,0.16)');
    leafAt(ctx, 10, -10, 8.5, 4.2, 0.45, pal.leafBack, 'rgba(10,28,18,0.44)', 'rgba(215,245,215,0.14)');
  }

  for (let i = 0; i < canes; i++) {
    const spread = (i - (canes - 1) / 2) * 26;
    const tipX = spread + sway * 0.4;
    const tipY = -reach - (i % 2) * 6;

    // 3-tone woody arching cane.
    drawPaintedStem(ctx, 0, 0, spread * 0.4, -reach * 0.7, tipX, tipY, 2.8, '#633e2c', '#351d13', '#96664a');

    // Paired bramble leaves along the cane.
    leafAt(
      ctx, spread * 0.42, -reach * 0.46, 8.4, 4.2,
      spread >= 0 ? 0.48 : -0.48,
      i === 0 ? pal.leafAlt : pal.leafBase
    );
    if (stage >= 2) {
      leafAt(
        ctx, spread * 0.72, -reach * 0.76, 7.2, 3.6,
        spread >= 0 ? -0.35 : 0.35,
        pal.leafBase
      );
    }

    if (stage === 2) {
      // 3-tone white five-petal blossom at cane tip.
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const px = tipX + Math.cos(a) * 4.2, py = tipY + Math.sin(a) * 4.2;
        ctx.fillStyle = '#dfd8c8';
        ctx.beginPath(); ctx.arc(px + 0.5, py + 0.5, 3.1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#faf6ea';
        ctx.beginPath(); ctx.arc(px - 0.3, py - 0.4, 2.7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#c48f18';
      ctx.beginPath(); ctx.arc(tipX + 0.5, tipY + 0.5, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8d24a';
      ctx.beginPath(); ctx.arc(tipX - 0.4, tipY - 0.4, 1.8, 0, Math.PI * 2); ctx.fill();
    }

    if (stage === 3) {
      // Violet berry cluster drooping from cane tip: 3-tone drupelets (no flat fills).
      const bx = tipX, by = tipY + 8;
      if (isMature(plot) && i === 0) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
        const rg = ctx.createRadialGradient(bx, by, 2, bx, by, 18);
        rg.addColorStop(0, `rgba(142,78,184,${(0.16 + pulse * 0.09).toFixed(3)})`);
        rg.addColorStop(1, 'rgba(142,78,184,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(bx, by, 18, 0, Math.PI * 2); ctx.fill();
      }

      // Small calyx crown above berry cluster.
      leafAt(ctx, bx - 2, by - 5.5, 4.5, 2.0, -0.5, pal.leafAlt);
      leafAt(ctx, bx + 2.5, by - 5.2, 4.5, 2.0, 0.5, pal.leafBase);

      // Deeper back berry for cluster depth + 3 front drupelets, each 3-tone shaded.
      const berries = [[0, -1, 4.2], [-5.8, 0.5, 4.5], [5.8, 0.8, 4.5], [0, 5.8, 4.7]];
      for (let j = 0; j < berries.length; j++) {
        const jx = bx + berries[j][0];
        const jy = by + berries[j][1];
        const jr = berries[j][2];
        // Base violet.
        ctx.fillStyle = j === 0 ? pal.fruitShade : pal.fruitBase;
        ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.fill();
        // Lower-right cool plum-indigo shadow crescent.
        ctx.fillStyle = 'rgba(30,8,52,0.52)';
        ctx.beginPath(); ctx.arc(jx + jr * 0.26, jy + jr * 0.28, jr * 0.72, 0, Math.PI * 2); ctx.fill();
        // Mid-upper warm violet body recovery + upper-left sunlit lilac highlight.
        ctx.fillStyle = pal.fruitBase;
        ctx.beginPath(); ctx.arc(jx - jr * 0.14, jy - jr * 0.14, jr * 0.72, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(224,174,252,0.52)';
        ctx.beginPath(); ctx.arc(jx - jr * 0.32, jy - jr * 0.32, jr * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,250,255,0.62)';
        ctx.beginPath(); ctx.arc(jx - jr * 0.40, jy - jr * 0.40, 1.15, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(24,6,40,0.42)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
}

function drawPepper(ctx, stage, sway, plot, time, pal) {
  const size = stage === 1 ? 11 : stage === 2 ? 18 : 24;
  const cy = -size * 0.85;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    const rg = ctx.createRadialGradient(-3, cy - 4, 3, 0, cy, 32);
    rg.addColorStop(0, `rgba(224,82,34,${(0.14 + pulse * 0.09).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(224,82,34,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, cy, 32, 0, Math.PI * 2); ctx.fill();
  }

  // Shaded lower-right back canopy mass so the bush reads as a lush 3D rounded shrub.
  if (stage >= 2) {
    const backSpots = [[-12, cy - 2, -0.5], [0, cy - 8, -0.1], [12, cy - 1, 0.5], [8, cy + 6, 0.35], [-8, cy + 6, -0.35]];
    for (const [bx, by, ba] of backSpots) {
      leafAt(
        ctx, bx + sway * 0.18, by,
        11.2, 6.8, ba,
        pal.leafBack, 'rgba(8,22,10,0.46)', 'rgba(210,235,180,0.12)'
      );
    }
  }

  // 3-tone central woody stem & branching forks.
  drawPaintedStem(ctx, 0, 0, sway * 0.15, cy * 0.45, sway * 0.25, cy + 2, 3.6, '#3d5a24', '#1f3312', '#6f9644');
  if (stage >= 2) {
    drawPaintedStem(ctx, 0, cy + 6, -7, cy + 1, -14, cy - 3, 2.2, '#3d5a24', '#1f3312', '#6f9644');
    drawPaintedStem(ctx, 0, cy + 6, 7, cy + 1, 14, cy - 3, 2.2, '#3d5a24', '#1f3312', '#6f9644');
  }

  // Full dome of bush leaves (upper-left leaves warmer/brighter, lower-right deeper).
  const nLeaves = stage === 1 ? 4 : stage === 2 ? 7 : 9;
  for (let i = 0; i < nLeaves; i++) {
    const frac = i / Math.max(1, nLeaves - 1);
    const a = Math.PI * (0.95 - 0.90 * frac);
    const radX = size * 0.86, radY = size * 0.68;
    const lx = Math.cos(a) * radX + sway * 0.22;
    const ly = cy - Math.sin(a) * radY + 7;
    const fill = lx < -2 ? pal.leafAlt : (i % 2 === 0 ? pal.leafBase : pal.leafBack);
    leafAt(ctx, lx, ly, 10.8, 6.4, (0.5 - frac) * -0.9, fill);
  }

  if (stage === 2) {
    // 3-tone star blossoms nestled in the foliage.
    for (let i = 0; i < 3; i++) {
      const fx = -13 + i * 13 + sway * 0.2, fy = cy - 4 + (i % 2) * 6;
      ctx.strokeStyle = '#d4ccb8'; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fx - 4 + 0.5, fy + 0.5); ctx.lineTo(fx + 4 + 0.5, fy + 0.5);
      ctx.moveTo(fx + 0.5, fy - 4 + 0.5); ctx.lineTo(fx + 0.5, fy + 4 + 0.5);
      ctx.stroke();
      ctx.strokeStyle = '#fbf7ec'; ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(fx - 4, fy); ctx.lineTo(fx + 4, fy);
      ctx.moveTo(fx, fy - 4); ctx.lineTo(fx, fy + 4);
      ctx.stroke();
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(fx, fy, 1.9, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (stage === 3) {
    // Sculpted 3-tone glossy ember pepper cones nestled in the crown, each with stem & calyx cup.
    for (let i = 0; i < 4; i++) {
      const px = -16.5 + i * 11 + sway * 0.22;
      const py = cy - 4 + (i % 2) * 5.5;

      // Pedicel stalk anchoring base of upward pepper cone into the bush.
      drawPaintedStem(ctx, px, py + 7.5, px + (i - 1.5) * 0.6, py + 5, px, py + 2.8, 2.0, '#3d5a24', '#1f3312', '#78a64c');

      // Curved conical pepper body (base vermilion).
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(px - 0.5, py - 12.5);
      ctx.quadraticCurveTo(px - 5.4, py - 3, px - 4.2, py + 2.5);
      ctx.quadraticCurveTo(px, py + 4.4, px + 4.4, py + 2.5);
      ctx.quadraticCurveTo(px + 5.2, py - 3, px - 0.5, py - 12.5);
      ctx.closePath();
      ctx.fillStyle = pal.fruitBase;
      ctx.fill();
      ctx.clip();

      // Lower-right cool burgundy-crimson shade.
      ctx.fillStyle = 'rgba(78,10,16,0.50)';
      ctx.beginPath();
      ctx.moveTo(px - 0.5, py - 12.5);
      ctx.lineTo(px + 6, py - 4);
      ctx.lineTo(px + 6, py + 5);
      ctx.lineTo(px - 0.1, py + 5);
      ctx.closePath();
      ctx.fill();

      // Upper-left warm fiery orange-gold highlight + glossy streak.
      ctx.fillStyle = 'rgba(255,196,110,0.54)';
      ctx.beginPath();
      ctx.moveTo(px - 0.5, py - 12.5);
      ctx.lineTo(px - 5.4, py + 2.5);
      ctx.lineTo(px - 0.7, py + 2.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,244,214,0.56)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(px - 1.2, py - 9);
      ctx.quadraticCurveTo(px - 2.8, py - 3.8, px - 2.3, py + 0.6);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = 'rgba(44,12,4,0.45)';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(px - 0.5, py - 12.5);
      ctx.quadraticCurveTo(px - 5.4, py - 3, px - 4.2, py + 2.5);
      ctx.quadraticCurveTo(px, py + 4.4, px + 4.4, py + 2.5);
      ctx.quadraticCurveTo(px + 5.2, py - 3, px - 0.5, py - 12.5);
      ctx.closePath();
      ctx.stroke();

      // Green calyx cup cradling the base of the upward-pointing pepper.
      ctx.fillStyle = '#31521c';
      ctx.beginPath();
      ctx.ellipse(px, py + 3.2, 4.2, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#74a448';
      ctx.beginPath();
      ctx.ellipse(px - 1.2, py + 2.9, 2.2, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMoonmelon(ctx, stage, time, sway, plot, pal) {
  const vineY = -10;
  // Subtle vine shadow on soil.
  ctx.strokeStyle = 'rgba(14,10,16,0.22)';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-35, vineY + 8);
  ctx.quadraticCurveTo(-9, vineY - 6 + sway * 0.5, 13, vineY);
  ctx.quadraticCurveTo(27, vineY + 4, 37, vineY - 4);
  ctx.stroke();

  // Trailing 3-tone vine sprawling across the plot.
  drawPaintedStem(ctx, -36, vineY + 6, -10, vineY - 8 + sway * 0.5, 12, vineY - 2, 3.2, '#3d6b2f', '#1e3c17', '#78ab56');
  drawPaintedStem(ctx, 12, vineY - 2, 26, vineY + 2, 36, vineY - 6, 2.8, '#3d6b2f', '#1e3c17', '#78ab56');

  // Tendril spiral at the vine tip (delicate curled shoot).
  ctx.strokeStyle = '#2b4f20'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(35, vineY - 6);
  ctx.bezierCurveTo(41, vineY - 12, 42, vineY - 4, 37, vineY - 5);
  ctx.stroke();
  ctx.strokeStyle = '#82b654'; ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(34.6, vineY - 6.4);
  ctx.bezierCurveTo(40.5, vineY - 12.4, 41.5, vineY - 4.5, 36.8, vineY - 5.3);
  ctx.stroke();

  // Big broad melon leaves along the vine.
  leafAt(ctx, -22, vineY - 6, 12.2, 8.2, -0.4, pal.leafAlt);
  leafAt(ctx, 2, vineY - 10, 13.2, 9.2, 0.3, pal.leafBase);
  leafAt(ctx, 24, vineY - 4, 11.2, 8.0, 0.58, pal.leafBack);

  if (stage === 2) {
    // 3-tone golden vine blossom.
    const fx = -12, fy = vineY - 18;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const px = fx + Math.cos(a) * 7, py = fy + Math.sin(a) * 7;
      const isLit = Math.cos(a + Math.PI * 0.75) > 0;
      ctx.fillStyle = isLit ? '#f8d654' : '#d6a020';
      ctx.beginPath(); ctx.ellipse(px, py, 6, 4, a, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isLit ? 'rgba(255,250,210,0.45)' : 'rgba(120,74,8,0.28)';
      ctx.beginPath(); ctx.ellipse(px - 0.8, py - 0.8, 3.6, 2.2, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#8a6216';
    ctx.beginPath(); ctx.arc(fx + 0.6, fy + 0.6, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e0b23c';
    ctx.beginPath(); ctx.arc(fx - 0.5, fy - 0.5, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  if (stage === 3) {
    // Helper to paint a fully 3-tone modeled glowing jade melon (both primary & secondary!).
    const drawMelonSphere = (mx, my, r, withGlow) => {
      // Soft contact shadow right under each melon on the soil/vine.
      drawContactShadow(ctx, mx, my + r - 1, r * 1.05, r * 0.34, 0.24, 2.5, 1.8);

      if (withGlow && isMature(plot)) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
        const glow = ctx.createRadialGradient(mx - 2, my - 2, 2, mx, my, 35);
        glow.addColorStop(0, `rgba(154,236,144,${(0.36 + pulse * 0.24).toFixed(3)})`);
        glow.addColorStop(1, 'rgba(154,236,144,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(mx, my, 35, 0, Math.PI * 2); ctx.fill();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fillStyle = pal.fruitBase;
      ctx.fill();
      ctx.clip();

      // Lower-right cool jade-forest shadow hemisphere.
      const shGrad = ctx.createRadialGradient(mx - r * 0.35, my - r * 0.35, r * 0.2, mx + r * 0.25, my + r * 0.3, r * 1.25);
      shGrad.addColorStop(0, 'rgba(244,255,214,0.52)');
      shGrad.addColorStop(0.52, 'rgba(160,206,108,0)');
      shGrad.addColorStop(1, 'rgba(30,68,38,0.56)');
      ctx.fillStyle = shGrad;
      ctx.fillRect(mx - r, my - r, r * 2, r * 2);

      // Botanical pale rind meridians, subtly shaded on the lower-right side.
      for (const off of [-0.46, 0, 0.46]) {
        ctx.strokeStyle = off > 0.2 ? 'rgba(198,224,158,0.55)' : 'rgba(234,250,198,0.82)';
        ctx.lineWidth = r > 10 ? 1.45 : 1.1;
        ctx.beginPath();
        ctx.ellipse(mx + off * r * 0.52, my, r * 0.23, r * 0.86, off * 0.12, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Upper-left warm moonlit highlight dome + crisp specular.
      ctx.fillStyle = 'rgba(248,255,228,0.48)';
      ctx.beginPath();
      ctx.ellipse(mx - r * 0.32, my - r * 0.34, r * 0.36, r * 0.26, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,248,0.62)';
      ctx.beginPath();
      ctx.arc(mx - r * 0.36, my - r * 0.38, Math.max(1.4, r * 0.17), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(32,56,22,0.52)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.stroke();

      // Curled stem attachment at melon crown.
      drawPaintedStem(ctx, mx, my - r + 1, mx - 1.5, my - r - 3, mx + 2, my - r - 4, 1.6, '#3d6b2f', '#1e3c17', '#84b85c');
    };

    // Primary glowing jade moonmelon + secondary smaller modeled melon on the vine.
    drawMelonSphere(-8, -30, 13, true);
    drawMelonSphere(18, -18, 8, false);
  }
}

function drawPlant(ctx, plot, plotIdx, rect, time) {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h - 8;
  const crop = CROPS[plot.crop];
  const stage = cropStage(plot);
  const sway = Math.sin(time * 0.0016 + rect.x * 0.05) * 2;
  const pinfo = PLOT_PLANT_DATA[plotIdx];
  const pal = pinfo.palettes[crop.key];

  // Soft radial-gradient elliptical contact shadow cast toward lower-right.
  const shadowAlpha = plot.moisture >= 50 ? 0.28 : 0.21;
  drawContactShadow(
    ctx, cx, base + 1.5,
    (18 + Math.max(0, stage) * 4.5) * pinfo.scale,
    5.2 + Math.max(0, stage) * 0.9,
    shadowAlpha, 4.2, 2.4
  );

  if (plot.wilted) {
    ctx.save();
    ctx.translate(cx, base);
    drawPaintedStem(ctx, 0, 0, -3, -12, -6, -22, 2.2, '#8a6b3a', '#4d381b', '#b8965c');
    drawPaintedStem(ctx, 0, 0, 3, -10, 5, -18, 2.2, '#8a6b3a', '#4d381b', '#b8965c');
    ctx.restore();
    return;
  }

  // Deterministic per-plot lean and scale anchored strictly at the plant base (cx, base).
  ctx.save();
  ctx.translate(cx, base);
  ctx.rotate(pinfo.lean);
  ctx.scale(pinfo.scale, pinfo.scale);

  if (stage === 0) {
    drawSprout(ctx, crop, pal);
  } else if (crop.key === 'sunbean') {
    drawSunbean(ctx, stage, sway, plot, time, pal);
  } else if (crop.key === 'dewberry') {
    drawDewberry(ctx, stage, sway, plot, time, pal);
  } else if (crop.key === 'pepper') {
    drawPepper(ctx, stage, sway, plot, time, pal);
  } else {
    drawMoonmelon(ctx, stage, time, sway, plot, pal);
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
  const hand = held === 'umbrella' ? { x: 16, y: -58 } : { x: 22, y: -34 };

  // World-space soft contact shadow offset toward LOWER-RIGHT (never mirrored by face!).
  drawContactShadow(ctx, x, y + 2.5, 24, 7.5, 0.26, 4.5, 2.5);

  // In scaled local coords (screenX = x + face * localX), screen-left (the
  // upper-left light source) is `ul = -face`, and screen-right (shade) is `lr = +face`.
  const ul = -face;
  const lr = face;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);

  // Back arm: 2-tone sleeve + shaded/lit hand at the hip.
  drawPaintedStem(ctx, -8, -46 + bob, -11, -35 + bob, -14, -24 + bob, 6.2, '#6b3a2a', '#432016', '#945844');
  ctx.fillStyle = '#d9a476';
  ctx.beginPath(); ctx.arc(-14 + lr * 0.6, -22 + bob + 0.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c89c';
  ctx.beginPath(); ctx.arc(-14 + ul * 0.7, -22 + bob - 0.5, 2.6, 0, Math.PI * 2); ctx.fill();

  // Legs: 2-tone trousers + modeled leather boots.
  for (const lxLeg of [-9, 1]) {
    const legGrad = ctx.createLinearGradient(lxLeg + (ul < 0 ? 0 : 8), -20, lxLeg + (ul < 0 ? 8 : 0), -2);
    legGrad.addColorStop(0, '#614631');
    legGrad.addColorStop(0.55, '#4a3423');
    legGrad.addColorStop(1, '#2f1f14');
    ctx.fillStyle = legGrad;
    roundRect(ctx, lxLeg, -20, 8, 18, 3); ctx.fill();
  }
  for (const bxBoot of [-10, 1]) {
    const bootGrad = ctx.createLinearGradient(bxBoot + (ul < 0 ? 0 : 10), -4, bxBoot + (ul < 0 ? 10 : 0), 1);
    bootGrad.addColorStop(0, '#4a3529');
    bootGrad.addColorStop(1, '#1d130d');
    ctx.fillStyle = bootGrad;
    roundRect(ctx, bxBoot, -4, 10, 5, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,235,205,0.22)';
    ctx.beginPath(); ctx.ellipse(bxBoot + (ul < 0 ? 3 : 7), -2.5, 2.2, 1, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Body: 3-tone tunic shirt lit from upper-left, shaded on lower-right.
  const shirtGrad = ctx.createLinearGradient(ul * 12, -52 + bob, lr * 12, -18 + bob);
  shirtGrad.addColorStop(0, '#965d49');
  shirtGrad.addColorStop(0.5, '#7a4a3a');
  shirtGrad.addColorStop(1, '#4c291f');
  ctx.fillStyle = shirtGrad;
  roundRect(ctx, -11, -52 + bob, 22, 34, 8); ctx.fill();

  // Apron: warm sunlit upper-left linen -> cool taupe-parchment lower-right.
  const apronGrad = ctx.createLinearGradient(ul * 9, -48 + bob, lr * 9, -18 + bob);
  apronGrad.addColorStop(0, '#f7ebd0');
  apronGrad.addColorStop(0.55, '#e5d4aa');
  apronGrad.addColorStop(1, '#baa377');
  ctx.fillStyle = apronGrad;
  roundRect(ctx, -8, -48 + bob, 16, 30, 6); ctx.fill();

  // Apron hem shade & upper-left highlight rim.
  ctx.fillStyle = 'rgba(92,66,32,0.28)';
  roundRect(ctx, -8, -23 + bob, 16, 5, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,253,242,0.40)';
  roundRect(ctx, -8, -48 + bob, 16, 2.8, 2); ctx.fill();
  ctx.strokeStyle = '#9e8b6a'; ctx.lineWidth = 1;
  roundRect(ctx, -5, -34 + bob, 10, 8, 2); ctx.stroke();
  leafSprig(ctx, -4, -44 + bob, 0.7, '#4d7a2e');

  // Head: 3-tone skin lit from upper-left, cool jaw shade lower-right, hat-brim shadow.
  const skinGrad = ctx.createLinearGradient(ul * 10, -68 + bob, lr * 10, -50 + bob);
  skinGrad.addColorStop(0, '#f6cfa6');
  skinGrad.addColorStop(0.55, '#e8b98a');
  skinGrad.addColorStop(1, '#c28b62');
  ctx.fillStyle = skinGrad;
  ctx.beginPath(); ctx.arc(0, -60 + bob, 10, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(96,54,28,0.28)';
  ctx.beginPath(); ctx.ellipse(lr * 1.2, -64 + bob, 9.2, 4.2, 0, 0, Math.PI * 2); ctx.fill();

  // Eyes, warm smile, rosy cheeks.
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(-3.5, -61 + bob, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3.5, -61 + bob, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, -57 + bob, 3.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(232,120,110,0.48)';
  ctx.beginPath(); ctx.arc(-6, -57 + bob, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(6, -57 + bob, 2, 0, Math.PI * 2); ctx.fill();

  // Straw hat: 3-tone brim & crown aligned to world upper-left light.
  const brimGrad = ctx.createLinearGradient(ul * 17, -69 + bob, lr * 17, -63 + bob);
  brimGrad.addColorStop(0, '#f0d272');
  brimGrad.addColorStop(0.55, '#d6b248');
  brimGrad.addColorStop(1, '#967224');
  ctx.fillStyle = brimGrad;
  ctx.beginPath(); ctx.ellipse(0, -66 + bob, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(72,48,14,0.38)'; ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.ellipse(0, -66 + bob, 17, 5, 0, 0, Math.PI * 2); ctx.stroke();

  const crownGrad = ctx.createLinearGradient(ul * 9, -76 + bob, lr * 9, -67 + bob);
  crownGrad.addColorStop(0, '#e8c660');
  crownGrad.addColorStop(0.55, '#be973a');
  crownGrad.addColorStop(1, '#84621d');
  ctx.fillStyle = crownGrad;
  ctx.beginPath(); ctx.arc(0, -68 + bob, 8.2, Math.PI, 0); ctx.fill();

  const bandGrad = ctx.createLinearGradient(ul * 8, -68 + bob, lr * 8, -66 + bob);
  bandGrad.addColorStop(0, '#965d49');
  bandGrad.addColorStop(1, '#4e2a1e');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(-8, -68.2 + bob, 16, 2.6);

  // Front arm: 2-tone sleeve + modeled hand gripping held item.
  drawPaintedStem(
    ctx, 8, -44 + bob, (8 + hand.x) * 0.5, (-44 + hand.y) * 0.5 + bob, hand.x, hand.y + bob,
    6.2, '#7a4a3a', '#4a261c', '#a46954'
  );
  ctx.fillStyle = '#d9a476';
  ctx.beginPath(); ctx.arc(hand.x + lr * 0.5, hand.y + bob + 0.5, 3.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f5cda2';
  ctx.beginPath(); ctx.arc(hand.x + ul * 0.6, hand.y + bob - 0.5, 2.5, 0, Math.PI * 2); ctx.fill();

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
  drawContactShadow(ctx, ax + 134, 99, 17, 4.8, 0.24, 3.5, 1.2);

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

  // Trader Bramble beside the cart: 3-tone coat, trousers, face, beard & wide hat.
  const tx = ax + 134;
  for (const lxLeg of [tx - 8, tx + 1]) {
    const lg = ctx.createLinearGradient(lxLeg, 84, lxLeg + 7, 98);
    lg.addColorStop(0, '#5e432e');
    lg.addColorStop(1, '#312014');
    ctx.fillStyle = lg;
    roundRect(ctx, lxLeg, 84, 7, 14, 2); ctx.fill();
  }
  const coatGrad = ctx.createLinearGradient(tx - 11, 40, tx + 11, 86);
  coatGrad.addColorStop(0, '#4f763a');
  coatGrad.addColorStop(0.55, '#3a5a2a');
  coatGrad.addColorStop(1, '#213619');
  ctx.fillStyle = coatGrad;
  roundRect(ctx, tx - 11, 40, 22, 46, 7); ctx.fill();

  const faceGrad = ctx.createLinearGradient(tx - 9, 22, tx + 9, 39);
  faceGrad.addColorStop(0, '#f5cea4');
  faceGrad.addColorStop(0.6, '#e8b98a');
  faceGrad.addColorStop(1, '#be8860');
  ctx.fillStyle = faceGrad;
  ctx.beginPath(); ctx.arc(tx, 30, 9.5, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(tx - 3.5, 30, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx + 3.5, 30, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(tx, 33, 3.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();

  // 2-tone beard + wide hat lit upper-left, shaded lower-right.
  const beardGrad = ctx.createLinearGradient(tx - 6, 33, tx + 6, 41);
  beardGrad.addColorStop(0, '#adb3ba');
  beardGrad.addColorStop(1, '#686e76');
  ctx.fillStyle = beardGrad;
  ctx.beginPath(); ctx.ellipse(tx, 37, 6.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();

  const hatGrad = ctx.createLinearGradient(tx - 16, 14, tx + 16, 25);
  hatGrad.addColorStop(0, '#7c503a');
  hatGrad.addColorStop(0.55, '#5d3a2a');
  hatGrad.addColorStop(1, '#361f16');
  ctx.fillStyle = hatGrad;
  ctx.beginPath(); ctx.ellipse(tx, 22, 16, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx, 21, 8.5, Math.PI, 0); ctx.fill();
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
