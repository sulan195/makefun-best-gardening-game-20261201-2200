// Mallowmere — painterly canvas renderer. One canvas, 1280x720, no assets:
// every texture is procedural (layered strokes, grain, soft shadows) so the
// game loads nothing over the network. Art direction: golden-hour painterly —
// terracotta loam, layered leaf greens, walnut-and-brass UI, Georgia serif.
//
// R3 depth pass (takeover sesi utama, 3 Des 2026): textured grass and soil
// (tone patches, furrows, grain, wet sheen), layered plant/gardener shading,
// per-scene atmospheric lighting (warm sun wash, jade moonmelon glow on wet
// soil), a full stepping-stone cross path, and Trader Bramble's stall moved
// OUT of plot 9 to a gate stall on the horizon behind the fence — his head
// can no longer pierce a bed divider or vanish into a bush. Render only:
// state.js and sim.js are untouched, so the gameplay simulation is
// byte-identical to the R2 baseline.
//
// Rework (slot 3, cycle 20261202-1528): per-species botanical silhouettes
// (a sunbean is a tall stalk with hanging pods, a dewberry an arching cane,
// a pepper a compact bush with red cones, a moonmelon a trailing vine with
// one glowing jade melon); wet-vs-dry soil reads at a glance; the gardener
// has a face, two arms and a watering can that actually waters the plot it
// points at; the UI skin is hand-worked garden wood (grain, bevel, leaf
// sprigs), not a generic cream kit; no OS emoji anywhere — every icon is
// drawn with canvas paths.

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
// the hovered plot, at THAT plot's row — so the gardener genuinely MOVES
// between scenes (upper/lower path, left/right bed) instead of standing at
// one fixed coordinate in all four frames. Left-column beds → stand on the
// bed's right edge facing left; right-column beds → left edge facing right.
// The body spans ~44px across the 16px gap, so the shoulders overlap the
// bed frames a little — a person standing on a path, not a sticker.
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

// What the gardener holds, from the active tool and the weather — the
// panel's consistency rule: the hand must match the slot, and nobody
// waters in the rain. Pure function so the tests can lock it in.
export function heldItem(tool, weather) {
  if (tool === 'water') return weather === 'rain' ? 'umbrella' : 'can';
  if (tool === 'harvest') return 'basket';
  if (tool && tool.startsWith('seed-')) return 'pouch';
  if (tool === 'shovel') return 'shovel';
  if (tool === 'feed') return 'sack';
  return 'none';
}

// Sky configuration per weather — pure data so tests can prove cloudy and
// sunny are different skies (the panel caught 3-market's sky identical to
// the sunny sunset). Rain: dark slate, no sun, no birds. Cloudy: cool
// grey-blue overcast, NO sun disc at all, heavier cloud cover, no birds.
// Sunny: golden hour, sun + halo + birds.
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

// HUD panel layout — one source of truth for the three right-hand cards, so
// the tests can prove the forecast strip and the footers clear the calendar
// cells and the panel frames. Total budget y 108..632 (belt starts 640):
// calendar 108..326 (h 218), inventory 336..476 (h 140), market 486..632
// (h 146); footers sit 22px above each panel's bottom edge, clear of the
// rivets (which sit 12px above the bottom edge) and of the frame.
export function hudPanels() {
  const x = HUD.x, w = HUD.w;
  return {
    calendar: { x, y: HUD.y, w, h: 218 },
    inventory: { x, y: HUD.y + 228, w, h: 140 },
    market: { x, y: HUD.y + 378, w, h: 146 },
  };
}

// Trader Bramble's stall stands at the garden GATE, on the horizon behind
// the top fence — a dedicated market spot OUTSIDE every planting plot (R2
// parked the cart inside plot 9, where the trader's head pierced the bed
// divider and vanished into the pepper bush above; both panels failed it).
// The returned rect is the FULL drawn extent (the trader's hat at the top
// to the cart wheels at the horizon line) so the tests can prove the stall
// intersects no plot rect at all.
export function traderStallRect() {
  return { x: 566, y: 4, w: 168, h: 98 };
}

// Stall origin (awning top-left) for the drawing code.
export function traderStallOrigin() {
  return { x: 578, y: 26 };
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Precomputed grain speckles so the soil texture is stable frame to frame.
const grain = (() => {
  const rng = mulberry(77);
  const pts = [];
  for (let i = 0; i < 900; i++) pts.push({ x: rng(), y: rng(), r: 0.6 + rng() * 1.8, a: 0.05 + rng() * 0.12 });
  return pts;
})();

const grassTufts = (() => {
  const rng = mulberry(31);
  const pts = [];
  for (let i = 0; i < 90; i++) pts.push({ x: rng(), y: rng(), h: 6 + rng() * 10, lean: (rng() - 0.5) * 8 });
  return pts;
})();

// R3 ground texture: broad tone patches (sun-worn and lush areas), a dense
// field of short grass blades, and clover/flower drifts — all deterministic
// so the ground reads as living turf, not one flat green fill. Points are
// in unit space and mapped onto the ground band by drawGround.
const groundPatches = (() => {
  const rng = mulberry(101);
  const pts = [];
  for (let i = 0; i < 26; i++) pts.push({ x: rng(), y: rng(), rx: 60 + rng() * 130, ry: 22 + rng() * 40, warm: rng() < 0.5 });
  return pts;
})();

const grassBlades = (() => {
  const rng = mulberry(57);
  const pts = [];
  for (let i = 0; i < 420; i++) pts.push({ x: rng(), y: rng(), h: 4 + rng() * 6, lean: (rng() - 0.5) * 5, dark: rng() < 0.5 });
  return pts;
})();

const cloverDrifts = (() => {
  const rng = mulberry(83);
  const pts = [];
  for (let i = 0; i < 130; i++) pts.push({ x: rng(), y: rng(), r: 1 + rng() * 1.8, flower: rng() < 0.22 });
  return pts;
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amt));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

// One leaf: an ellipse rotated to its angle, dark-veined, with a pale
// sheen across its upper half and a shaded lower rim — layered shading,
// not a single flat fill (R3 depth pass).
function leafAt(ctx, x, y, rx, ry, angle, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,235,0.20)';
  ctx.beginPath(); ctx.ellipse(-rx * 0.18, -ry * 0.34, rx * 0.62, ry * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(10,30,8,0.20)';
  ctx.beginPath(); ctx.ellipse(rx * 0.14, ry * 0.42, rx * 0.66, ry * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,40,12,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-rx * 0.8, 0); ctx.lineTo(rx * 0.8, 0); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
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
  // Dark walnut panel, double brass border, rivets — the per-game UI skin:
  // hand-worked garden wood with visible grain, a top bevel highlight and
  // a leaf sprig beside the title. Never a flat cream kit panel.
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#3a2a1c');
  g.addColorStop(1, '#241809');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  // Wood grain: three wavy lines, deterministic per panel.
  const rng = mulberry((x * 13 + y * 7 + w) >>> 0);
  ctx.strokeStyle = 'rgba(20,10,4,0.20)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    const gy = y + 16 + rng() * Math.max(8, h - 32);
    ctx.beginPath();
    ctx.moveTo(x + 10, gy);
    for (let px = x + 10; px <= x + w - 10; px += 24) ctx.lineTo(px, gy + Math.sin(px * 0.05 + i * 2) * 1.5);
    ctx.stroke();
  }
  // Bevel: pale highlight just under the top edge.
  ctx.strokeStyle = 'rgba(240,217,140,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x + 10, y + 1.5); ctx.lineTo(x + w - 10, y + 1.5); ctx.stroke();
  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 2;
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(201,162,39,0.45)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 7, y + 7, w - 14, h - 14, 6);
  ctx.stroke();
  for (const [rx, ry] of [[x + 12, y + 12], [x + w - 12, y + 12], [x + 12, y + h - 12], [x + w - 12, y + h - 12]]) {
    ctx.fillStyle = '#d8b64a';
    ctx.beginPath(); ctx.arc(rx, ry, 2.5, 0, Math.PI * 2); ctx.fill();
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
  } else { // frost: pale four-point star
    ctx.fillStyle = '#b8d9ff';
    ctx.beginPath();
    ctx.moveTo(0, -s); ctx.lineTo(s * 0.25, -s * 0.25); ctx.lineTo(s, 0); ctx.lineTo(s * 0.25, s * 0.25);
    ctx.lineTo(0, s); ctx.lineTo(-s * 0.25, s * 0.25); ctx.lineTo(-s, 0); ctx.lineTo(-s * 0.25, -s * 0.25);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawSky(ctx, time, weather, heavy) {
  const cfg = skyConfig(weather);
  const g = ctx.createLinearGradient(0, 0, 0, 120);
  for (const [stop, color] of cfg.stops) g.addColorStop(stop, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 120);
  // Sun with halo — sunny only. Cloudy days have NO sun disc at all (the
  // old cloudy sky kept the pale sun and read as a sunny sunset); rain
  // hides it behind the storm clouds.
  const sx = 1140, sy = 52;
  if (cfg.sun) {
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 60);
    halo.addColorStop(0, 'rgba(255,236,170,0.95)');
    halo.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 60, sy - 60, 120, 120);
    ctx.fillStyle = '#ffedb0';
    ctx.beginPath(); ctx.arc(sx, sy, 24, 0, Math.PI * 2); ctx.fill();
  }
  // Drifting clouds — low and dark under rain, pale and many under cloud.
  ctx.fillStyle = cfg.cloudColor;
  for (let i = 0; i < cfg.clouds; i++) {
    const cx = ((time * 0.008 + i * 340) % 1400) - 60;
    const cy = 26 + i * 18;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30, cy + 4, 38, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Birds — sunny mornings only, never in cloud or rain.
  if (cfg.birds) {
    ctx.strokeStyle = 'rgba(60,40,30,0.7)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const bx = ((time * 0.03 + i * 420) % 1400) - 60;
      const by = 60 + i * 12 + Math.sin(time * 0.002 + i) * 4;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by); ctx.quadraticCurveTo(bx - 3, by - 6, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 6, bx + 8, by);
      ctx.stroke();
    }
  }
  if (weather === 'rain') {
    // Heavy rain in the late-season shot: twice the streaks + splashes.
    const n = heavy ? 170 : 90;
    ctx.strokeStyle = 'rgba(200,220,255,0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < n; i++) {
      const rx = (i * 53 + time * 0.9) % W;
      const ry = (i * 97 + time * 1.6) % H;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 16); ctx.stroke();
    }
  }
  // Title banner — pale parchment on dark storm skies (the old dark-brown
  // title vanished against the rain sky), dark walnut on bright skies.
  ctx.fillStyle = cfg.title;
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Mallowmere', 28, 44);
  ctx.fillStyle = cfg.subtitle;
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText('a garden before the Frost Moon', 28, 64);
}

function drawGround(ctx, time) {
  const g = ctx.createLinearGradient(0, 96, 0, H);
  g.addColorStop(0, '#7d9b52');
  g.addColorStop(0.4, '#6a8a44');
  g.addColorStop(1, '#55703a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 96, W, H - 96);
  // R3 texture: broad tone patches first (sun-worn gold and deep lush
  // green), so the turf varies like a real lawn instead of one flat fill.
  for (const p of groundPatches) {
    const x = p.x * W, y = 100 + p.y * (H - 110);
    ctx.fillStyle = p.warm ? 'rgba(190,170,80,0.10)' : 'rgba(30,70,25,0.12)';
    ctx.beginPath(); ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Dense short grass blades over the whole ground band (the beds and HUD
  // are painted over them afterwards; blades in the open read as texture).
  ctx.lineWidth = 1.1;
  for (const b of grassBlades) {
    const x = 8 + b.x * (W - 16);
    const y = 104 + b.y * (H - 112);
    ctx.strokeStyle = b.dark ? 'rgba(38,74,26,0.55)' : 'rgba(140,175,90,0.5)';
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + b.lean, y - b.h);
    ctx.stroke();
  }
  // Clover drifts: tiny pale-green dots with the odd white flower.
  for (const c of cloverDrifts) {
    const x = 10 + c.x * (W - 20);
    const y = 106 + c.y * (H - 116);
    if (x > 14 && x < 866 && y > 98 && y < 640) continue; // beds paint over anyway; skip the hidden ones
    if (x > 862 && y < 640) continue; // HUD strip
    ctx.fillStyle = c.flower ? '#f5f0dc' : 'rgba(160,200,110,0.6)';
    ctx.beginPath(); ctx.arc(x, y, c.r, 0, Math.PI * 2); ctx.fill();
  }
  // Grass tufts everywhere — no empty quadrant.
  ctx.strokeStyle = 'rgba(46,90,32,0.8)';
  ctx.lineWidth = 1.4;
  for (const t of grassTufts) {
    const x = 20 + t.x * (W - 40);
    const y = 110 + t.y * 600;
    // Keep tufts off the beds and HUD.
    if (x > 16 && x < 864 && y > 100 && y < 636) continue;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + t.lean, y - t.h);
    ctx.moveTo(x + 4, y); ctx.lineTo(x + 4 + t.lean * 0.5, y - t.h * 0.8);
    ctx.moveTo(x - 4, y); ctx.lineTo(x - 4 + t.lean * 0.5, y - t.h * 0.7);
    ctx.stroke();
  }
  // Wildflowers along the edges.
  const cols = ['#e86a8a', '#f2c230', '#b07ad8', '#f5f0dc'];
  for (let i = 0; i < 26; i++) {
    const x = 30 + (i * 47) % 1220;
    const y = i % 2 === 0 ? 640 + (i % 3) * 18 : 100 + (i % 4) * 4;
    if (x > 860 && x < 1260 && y < 640) continue;
    ctx.fillStyle = cols[i % cols.length];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#f2c230';
    ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
  }
  // Two butterflies drifting over the grass — the garden is alive.
  for (let i = 0; i < 2; i++) {
    const bx = 100 + ((time * 0.02 + i * 560) % 1050);
    const by = 640 + Math.sin(time * 0.003 + i * 3) * 14 + (i % 2) * 30;
    const flap = Math.sin(time * 0.02 + i) * 0.6;
    ctx.fillStyle = i === 0 ? '#e8a0c0' : '#f2c230';
    ctx.beginPath(); ctx.ellipse(bx - 4, by, 5, 3 + flap * 2, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bx + 4, by, 5, 3 + flap * 2, 0.4, 0, Math.PI * 2); ctx.fill();
  }
  // Stepping-stone CROSS path (R3): the full vertical path between the
  // bed columns AND the horizontal path between the bed rows — R2's stones
  // only existed between beds 3–4 and vanished between beds 1–2. Stones sit
  // in the 16px gaps, centred, so they never touch a bed frame; each stone
  // gets a shadow rim and a lit top so it reads as a real flat rock.
  const stone = (sx, sy, rx, ry) => {
    ctx.fillStyle = 'rgba(40,30,18,0.35)';
    ctx.beginPath(); ctx.ellipse(sx + 1, sy + 2, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b3a284';
    ctx.beginPath(); ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,230,0.35)';
    ctx.beginPath(); ctx.ellipse(sx - rx * 0.25, sy - ry * 0.3, rx * 0.5, ry * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  };
  for (let i = 0; i < 10; i++) stone(432 + (i % 2) * 3 - 1, 128 + i * 52, 7, 5); // vertical, full height
  for (let i = 0; i < 11; i++) stone(66 + i * 74, 360 + (i % 2) * 2 - 1, 8, 5); // horizontal, between the rows
}

function drawBed(ctx, bedIdx, state, time) {
  const b = bedRect(bedIdx);
  // Timber frame with a soft two-layer drop shadow (R3): a wide faint
  // skirt grounds the bed on the turf, then the tighter contact shadow.
  ctx.fillStyle = 'rgba(20,30,10,0.16)';
  roundRect(ctx, b.x - 5, b.y + 10, b.w + 10, b.h + 6, 16); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, b.x + 4, b.y + 6, b.w, b.h, 12); ctx.fill();
  ctx.fillStyle = '#4a2f1a';
  roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.fillStyle = '#6b4423';
  roundRect(ctx, b.x + 4, b.y + 4, b.w - 8, b.h - 8, 9); ctx.fill();
  // Loam with furrows + grain.
  const soil = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  soil.addColorStop(0, '#6b4226');
  soil.addColorStop(1, '#4a2c17');
  ctx.fillStyle = soil;
  roundRect(ctx, b.x + 8, b.y + 8, b.w - 16, b.h - 16, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(40,20,8,0.35)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(b.x + 10, b.y + 8 + (i * (b.h - 16)) / 6);
    ctx.lineTo(b.x + b.w - 10, b.y + 8 + (i * (b.h - 16)) / 6);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20,10,4,0.35)';
  for (const p of grain) {
    const gx = b.x + 10 + p.x * (b.w - 20);
    const gy = b.y + 10 + p.y * (b.h - 20);
    ctx.globalAlpha = p.a;
    ctx.beginPath(); ctx.arc(gx, gy, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Bed label, drawn AFTER the per-plot soil patches so the wet/dry patch
// of the corner plot never paints over it.
function drawBedLabel(ctx, bedIdx) {
  const b = bedRect(bedIdx);
  ctx.fillStyle = '#e8d9b0';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`BED ${bedIdx + 1}`, b.x + 14, b.y + 22);
}

// Per-plot soil: wet soil is dark, rich and glossy; dry soil is pale, dusty
// and cracked. The difference must read at a glance, even shrunk.
// R3: every plot carries tilled FURROWS (a dark groove with a lit ridge
// under it) and soil grain, so no plot is a flat rectangle of one colour.
function drawSoilPatch(ctx, plot, plotIdx, rect) {
  const wet = plot.moisture >= 50;
  ctx.fillStyle = wet ? '#33200f' : '#8a5f38';
  roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
  ctx.fill();
  // Furrows: four tilled rows across the plot — lit ridge, then the dark
  // groove just below it. Clipped to the plot so ridges never spill.
  ctx.save();
  roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
  ctx.clip();
  for (let i = 0; i < 4; i++) {
    const fy = rect.y + 16 + i * ((rect.h - 26) / 3);
    ctx.strokeStyle = wet ? 'rgba(214,164,110,0.13)' : 'rgba(240,205,150,0.20)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(rect.x + 5, fy - 2.4);
    ctx.quadraticCurveTo(rect.x + rect.w / 2, fy - 0.6, rect.x + rect.w - 5, fy - 2.4);
    ctx.stroke();
    ctx.strokeStyle = wet ? 'rgba(8,4,2,0.42)' : 'rgba(74,44,20,0.38)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(rect.x + 5, fy + 1.6);
    ctx.quadraticCurveTo(rect.x + rect.w / 2, fy + 3.4, rect.x + rect.w - 5, fy + 1.6);
    ctx.stroke();
  }
  // Soil grain: deterministic crumbs scattered over the patch.
  const grng = mulberry(plotIdx * 31 + 7);
  for (let i = 0; i < 16; i++) {
    const gx = rect.x + 5 + grng() * (rect.w - 10);
    const gy = rect.y + 5 + grng() * (rect.h - 10);
    ctx.fillStyle = grng() < 0.5 ? 'rgba(0,0,0,0.20)' : 'rgba(255,220,170,0.14)';
    ctx.beginPath(); ctx.arc(gx, gy, 0.8 + grng() * 1.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (wet) {
    // Wet sheen: a faint soft light lying flat across the top of the soil
    // plus the pooled gloss at the base — soaked soil catches the light,
    // dry soil never does. Kept very subtle: a stronger band read as a
    // glass glare streak across the plot, not as wet earth.
    ctx.save();
    roundRect(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 6);
    ctx.clip();
    ctx.fillStyle = 'rgba(200,220,255,0.055)';
    ctx.beginPath(); ctx.ellipse(rect.x + rect.w / 2, rect.y + 13, rect.w * 0.38, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(40,60,120,0.30)';
    ctx.beginPath(); ctx.ellipse(rect.x + rect.w / 2, rect.y + rect.h - 10, rect.w * 0.42, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.ellipse(rect.x + rect.w * 0.3, rect.y + 12, rect.w * 0.2, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    // Sun-baked cracks, deterministic per plot.
    const rng = mulberry(plotIdx * 7 + 3);
    ctx.strokeStyle = 'rgba(60,35,15,0.55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      let cx = rect.x + 12 + rng() * (rect.w - 24);
      let cy = rect.y + 12 + rng() * (rect.h - 24);
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) { cx += (rng() - 0.5) * 22; cy += rng() * 10; ctx.lineTo(cx, cy); }
      ctx.stroke();
    }
  }
}

// ---- Per-species silhouettes: each crop is unmistakable at every stage ----

function drawSprout(ctx, cx, base, crop) {
  // Stage 0: two cotyledons, shaped per species.
  ctx.strokeStyle = crop.sprout; ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (crop.key === 'moonmelon') {
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx - 4, base - 12, cx - 11, base - 13);
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + 4, base - 12, cx + 11, base - 13);
  } else if (crop.key === 'pepper') {
    ctx.moveTo(cx, base); ctx.lineTo(cx - 5, base - 16);
    ctx.moveTo(cx, base); ctx.lineTo(cx + 5, base - 16);
  } else if (crop.key === 'dewberry') {
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx - 6, base - 8, cx - 10, base - 16);
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + 6, base - 8, cx + 10, base - 16);
  } else { // sunbean: round cotyledons
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx - 3, base - 10, cx - 9, base - 13);
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + 3, base - 10, cx + 9, base - 13);
  }
  ctx.stroke();
  ctx.fillStyle = crop.sprout;
  ctx.beginPath(); ctx.arc(cx - 9, base - 14, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 9, base - 14, 3, 0, Math.PI * 2); ctx.fill();
}

function drawSunbean(ctx, cx, base, stage, sway, plot, time) {
  const crop = CROPS.sunbean;
  const h = stage === 1 ? 26 : stage === 2 ? 46 : 64;
  const topX = cx + sway * 0.6, topY = base - h;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    ctx.fillStyle = `rgba(242,194,48,${0.10 + pulse * 0.10})`;
    ctx.beginPath(); ctx.arc(cx, base - h * 0.6, 34, 0, Math.PI * 2); ctx.fill();
  }
  // Tall upright stalk.
  ctx.strokeStyle = '#4a7a2e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + sway, base - h * 0.6, topX, topY); ctx.stroke();
  // Leaves up the stalk.
  const nLeaves = stage === 1 ? 2 : stage === 2 ? 4 : 5;
  for (let i = 0; i < nLeaves; i++) {
    const ly = base - 10 - (i * (h - 12)) / Math.max(1, nLeaves - 1);
    const side = i % 2 === 0 ? -1 : 1;
    leafAt(ctx, cx + side * 10 + sway * 0.3, ly, 11, 5.5, side * 0.6, i % 2 === 0 ? crop.leaf : shade(crop.leaf, 18));
  }
  if (stage === 2) {
    // Yellow buds at the crown.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(topX - 10 + i * 10, topY - 4 + (i % 2) * 6, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b8933a';
      ctx.beginPath(); ctx.arc(topX - 10 + i * 10, topY - 4 + (i % 2) * 6, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (stage === 3) {
    // Hanging golden pods — the sunbean's signature.
    for (let i = 0; i < 4; i++) {
      const px = topX - 18 + i * 12;
      const py = base - h + 16 + (i % 2) * 10;
      ctx.strokeStyle = '#4a7a2e'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px, py - 10); ctx.lineTo(px, py - 4); ctx.stroke();
      ctx.fillStyle = crop.fruit;
      ctx.beginPath(); ctx.ellipse(px, py + 4, 5, 11, 0, 0, Math.PI * 2); ctx.fill();
      // R3: shaded lower half so the pod reads as a rounded solid.
      ctx.fillStyle = 'rgba(160,105,10,0.45)';
      ctx.beginPath(); ctx.ellipse(px, py + 9, 4.2, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,0,0.4)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(px - 1.5, py - 1, 1.6, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawDewberry(ctx, cx, base, stage, sway, plot, time) {
  const crop = CROPS.dewberry;
  const canes = stage === 1 ? 1 : stage === 2 ? 2 : 3;
  const reach = stage === 1 ? 20 : stage === 2 ? 34 : 44;
  // Arching canes, fanning out from the crown.
  for (let i = 0; i < canes; i++) {
    const spread = (i - (canes - 1) / 2) * 26;
    const tipX = cx + spread + sway * 0.4;
    const tipY = base - reach - (i % 2) * 6;
    ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, base);
    ctx.quadraticCurveTo(cx + spread * 0.4, base - reach * 0.7, tipX, tipY);
    ctx.stroke();
    // Small leaves along the cane.
    leafAt(ctx, cx + spread * 0.4, base - reach * 0.45, 8, 4, spread > 0 ? 0.5 : -0.5, i % 2 === 0 ? crop.leaf : shade(crop.leaf, 18));
    if (stage === 2) {
      // White five-petal blossom at the cane tip.
      ctx.fillStyle = '#f5f0dc';
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath(); ctx.arc(tipX + Math.cos(a) * 4, tipY + Math.sin(a) * 4, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(tipX, tipY, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    if (stage === 3) {
      // Violet berry cluster drooping from the cane tip.
      const bx = tipX, by = tipY + 8;
      if (isMature(plot) && i === 0) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
        ctx.fillStyle = `rgba(122,63,160,${0.10 + pulse * 0.08})`;
        ctx.beginPath(); ctx.arc(bx, by, 16, 0, Math.PI * 2); ctx.fill();
      }
      for (let j = 0; j < 3; j++) {
        const jx = bx - 6 + j * 6, jy = by + (j % 2) * 6;
        ctx.fillStyle = crop.fruit;
        ctx.beginPath(); ctx.arc(jx, jy, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath(); ctx.arc(jx - 1.5, jy - 1.5, 1.4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

function drawPepper(ctx, cx, base, stage, sway, plot, time) {
  const crop = CROPS.pepper;
  const size = stage === 1 ? 10 : stage === 2 ? 16 : 21;
  const cy = base - size * 0.75;
  if (isMature(plot)) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    ctx.fillStyle = `rgba(216,74,30,${0.10 + pulse * 0.08})`;
    ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
  }
  // Compact round bush.
  const nLeaves = stage === 1 ? 3 : stage === 2 ? 6 : 7;
  for (let i = 0; i < nLeaves; i++) {
    const a = -Math.PI * (0.1 + 0.8 * (i / Math.max(1, nLeaves - 1)));
    const lx = cx + Math.cos(a) * size * 0.8 + sway * 0.2;
    const ly = cy - Math.sin(a) * size * 0.7 + 4;
    leafAt(ctx, lx, ly, 11, 7, a * 0.5, i % 2 === 0 ? crop.leaf : shade(crop.leaf, 18));
  }
  ctx.strokeStyle = '#3d5a24'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, base); ctx.lineTo(cx + sway * 0.3, cy + 6); ctx.stroke();
  if (stage === 2) {
    // White star flowers.
    for (let i = 0; i < 3; i++) {
      const fx = cx - 14 + i * 14, fy = cy - 8 + (i % 2) * 8;
      ctx.strokeStyle = '#f5f0dc'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(fx - 4, fy); ctx.lineTo(fx + 4, fy);
      ctx.moveTo(fx, fy - 4); ctx.lineTo(fx, fy + 4);
      ctx.stroke();
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (stage === 3) {
    // Red cones pointing up — the ember pepper's signature. R3: a lit facet
    // down the left face and a shaded right face, so each cone is a solid,
    // not a flat triangle.
    for (let i = 0; i < 4; i++) {
      const px = cx - 18 + i * 12, py = cy - 10 + (i % 2) * 6;
      ctx.fillStyle = crop.fruit;
      ctx.beginPath();
      ctx.moveTo(px, py - 12); ctx.lineTo(px - 4.5, py + 2); ctx.lineTo(px + 4.5, py + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,130,0.4)';
      ctx.beginPath();
      ctx.moveTo(px, py - 12); ctx.lineTo(px - 4.5, py + 2); ctx.lineTo(px - 0.5, py + 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(90,15,0,0.35)';
      ctx.beginPath();
      ctx.moveTo(px, py - 12); ctx.lineTo(px + 4.5, py + 2); ctx.lineTo(px + 0.5, py + 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,0,0.4)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = '#3d5a24'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, py - 12); ctx.lineTo(px + 2, py - 15); ctx.stroke();
    }
  }
}

function drawMoonmelon(ctx, cx, base, stage, time, sway, plot) {
  const crop = CROPS.moonmelon;
  const vineY = base - 10;
  // Trailing vine sprawling across the plot, with a curling tendril.
  ctx.strokeStyle = '#3d6b2f'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 36, vineY + 6);
  ctx.quadraticCurveTo(cx - 10, vineY - 8 + sway * 0.5, cx + 12, vineY - 2);
  ctx.quadraticCurveTo(cx + 26, vineY + 2, cx + 36, vineY - 6);
  ctx.stroke();
  // Tendril spiral at the vine tip.
  ctx.strokeStyle = '#5d8a35'; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx + 36, vineY - 10, 5, 0.5, Math.PI * 1.8);
  ctx.stroke();
  // Big round leaves along the vine.
  leafAt(ctx, cx - 22, vineY - 6, 12, 8, -0.4, crop.leaf);
  leafAt(ctx, cx + 2, vineY - 10, 13, 9, 0.3, shade(crop.leaf, 18));
  leafAt(ctx, cx + 24, vineY - 4, 11, 8, 0.6, crop.leaf);
  if (stage === 2) {
    // One big yellow flower on the vine.
    const fx = cx - 12, fy = vineY - 18;
    ctx.fillStyle = '#f2c230';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * 7, fy + Math.sin(a) * 7, 6, 4, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#b8933a';
    ctx.beginPath(); ctx.arc(fx, fy, 3, 0, Math.PI * 2); ctx.fill();
  }
  if (stage === 3) {
    // THE HOOK: a jade moonmelon glowing on the vine.
    const mx = cx - 8, my = base - 30;
    if (isMature(plot)) {
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
      const glow = ctx.createRadialGradient(mx, my, 2, mx, my, 34);
      glow.addColorStop(0, `rgba(150,230,140,${0.35 + pulse * 0.25})`);
      glow.addColorStop(1, 'rgba(150,230,140,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(mx, my, 34, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = crop.fruit;
    ctx.beginPath(); ctx.arc(mx, my, 13, 0, Math.PI * 2); ctx.fill();
    // R3 shading: a darker rind crescent under the melon so it sits round.
    ctx.fillStyle = 'rgba(70,110,40,0.4)';
    ctx.beginPath(); ctx.ellipse(mx, my + 6, 10.5, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,20,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    // Pale rind stripes.
    ctx.strokeStyle = 'rgba(220,240,180,0.8)'; ctx.lineWidth = 1.5;
    for (const off of [-6, 0, 6]) {
      ctx.beginPath(); ctx.ellipse(mx + off * 0.5, my, 3, 11, off * 0.06, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(mx - 4, my - 5, 3, 0, Math.PI * 2); ctx.fill();
    // A second, smaller melon on the vine.
    ctx.fillStyle = crop.fruit;
    ctx.beginPath(); ctx.arc(cx + 18, base - 18, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,60,20,0.5)'; ctx.lineWidth = 1; ctx.stroke();
  }
}

function drawPlant(ctx, plot, plotIdx, rect, time) {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h - 8;
  const crop = CROPS[plot.crop];
  const stage = cropStage(plot);
  const sway = Math.sin(time * 0.0016 + rect.x * 0.05) * 2;
  // R3: a soft contact shadow grounds every plant on its soil — without it
  // the sprites float over the furrows like stickers.
  ctx.fillStyle = plot.moisture >= 50 ? 'rgba(0,0,0,0.35)' : 'rgba(40,20,5,0.28)';
  ctx.beginPath(); ctx.ellipse(cx, base + 3, 24 + stage * 4, 5.5, 0, 0, Math.PI * 2); ctx.fill();

  if (plot.wilted) {
    ctx.strokeStyle = '#8a6b3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, base); ctx.lineTo(cx - 6, base - 22);
    ctx.moveTo(cx, base); ctx.lineTo(cx + 5, base - 18);
    ctx.stroke();
    ctx.fillStyle = '#c9a86a';
    ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('wilted — shovel it', cx, base - 28);
    return;
  }
  if (stage === 0) {
    drawSprout(ctx, cx, base, crop);
    return;
  }
  // One silhouette per species — never the same bush twice.
  if (crop.key === 'sunbean') drawSunbean(ctx, cx, base, stage, sway, plot, time);
  else if (crop.key === 'dewberry') drawDewberry(ctx, cx, base, stage, sway, plot, time);
  else if (crop.key === 'pepper') drawPepper(ctx, cx, base, stage, sway, plot, time);
  else drawMoonmelon(ctx, cx, base, stage, time, sway, plot);

  if (stage === 3 && isMature(plot)) {
    // Gold pill label — short, so neighbours never collide; the full
    // instruction lives in the status line. Clamped inside the plot.
    const label = '★ RIPE';
    ctx.font = 'bold 11px Georgia, serif';
    const tw = ctx.measureText(label).width + 12;
    const lx = Math.max(rect.x + 2, Math.min(cx - tw / 2, rect.x + rect.w - tw - 2));
    const ly = Math.max(rect.y + 2, base - 78);
    ctx.fillStyle = '#f2c230';
    roundRect(ctx, lx, ly, tw, 16, 8); ctx.fill();
    ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 1;
    roundRect(ctx, lx, ly, tw, 16, 8); ctx.stroke();
    ctx.fillStyle = '#2e2018';
    ctx.textAlign = 'center';
    ctx.fillText(label, lx + tw / 2, ly + 12);
  }
  if (plot.pest) {
    ctx.fillStyle = '#1a1a1a';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(cx - 10 + i * 10, base - 62 + (i % 2) * 5, 2.5, 0, Math.PI * 2); ctx.fill();
    }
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
  // The gardener stands on the stepping-stone path beside the hovered bed,
  // facing it — never on top of a bed, so no plant or label is ever
  // covered. Face, two arms, boots: a person, not a stick figure.
  // The HAND matches the active tool (heldItem): a can only when watering
  // on a dry day, a basket for harvest, a seed pouch for planting, a
  // shovel, a compost sack — and an umbrella in the rain, when nobody
  // waters a garden that is already soaked.
  const pos = gardenerPos(ui);
  const face = pos.face;
  const x = pos.x, y = pos.y;
  const held = heldItem(ui.tool, state.weather);
  const bob = Math.sin(time * 0.002) * 1.5;
  // Front-hand position per held item (umbrella: raised overhead).
  const hand = held === 'umbrella' ? { x: 16, y: -58 } : { x: 22, y: -34 };
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 4, 22, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Back arm: sleeve down the far side, hand at the hip.
  ctx.strokeStyle = '#6b3a2a'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-8, -46 + bob); ctx.lineTo(-14, -24 + bob); ctx.stroke();
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(-14, -22 + bob, 3.5, 0, Math.PI * 2); ctx.fill();
  // Legs: trousers + boots, not sticks.
  ctx.fillStyle = '#4a3423';
  roundRect(ctx, -9, -20, 8, 18, 3); ctx.fill();
  roundRect(ctx, 1, -20, 8, 18, 3); ctx.fill();
  ctx.fillStyle = '#2e2018';
  roundRect(ctx, -10, -4, 10, 5, 2); ctx.fill();
  roundRect(ctx, 1, -4, 10, 5, 2); ctx.fill();
  // Body: shirt + apron with pocket and a stitched leaf. R3 shading: the
  // shirt's far side falls into shade and the apron gets a lit top edge and
  // a shaded hem, so the figure is modelled, not flat-filled.
  ctx.fillStyle = '#7a4a3a';
  roundRect(ctx, -11, -52 + bob, 22, 34, 8); ctx.fill();
  ctx.fillStyle = 'rgba(30,12,6,0.28)';
  roundRect(ctx, 3, -52 + bob, 8, 34, 4); ctx.fill();
  ctx.fillStyle = '#e8d9b0';
  roundRect(ctx, -8, -48 + bob, 16, 30, 6); ctx.fill();
  ctx.fillStyle = 'rgba(120,90,40,0.30)';
  roundRect(ctx, -8, -24 + bob, 16, 6, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,252,240,0.35)';
  roundRect(ctx, -8, -48 + bob, 16, 3, 2); ctx.fill();
  ctx.strokeStyle = '#b8a888'; ctx.lineWidth = 1;
  roundRect(ctx, -5, -34 + bob, 10, 8, 2); ctx.stroke();
  leafSprig(ctx, -4, -44 + bob, 0.7, '#4d7a2e');
  // Head: face with eyes, smile and cheeks + straw hat.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(0, -60 + bob, 10, 0, Math.PI * 2); ctx.fill();
  // R3: the hat brim throws a soft shadow across the top of the face.
  ctx.fillStyle = 'rgba(120,70,30,0.30)';
  ctx.beginPath(); ctx.ellipse(0, -64 + bob, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(-3.5, -61 + bob, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3.5, -61 + bob, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(0, -57 + bob, 3.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  ctx.fillStyle = 'rgba(232,120,110,0.5)';
  ctx.beginPath(); ctx.arc(-6, -57 + bob, 2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(6, -57 + bob, 2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8b64a';
  ctx.beginPath(); ctx.ellipse(0, -66 + bob, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b8933a';
  ctx.beginPath(); ctx.arc(0, -68 + bob, 8, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#7a4a3a';
  ctx.fillRect(-8, -68 + bob, 16, 2.5);
  // Front arm: sleeve to the hand gripping the held item.
  ctx.strokeStyle = '#7a4a3a'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(8, -44 + bob); ctx.lineTo(hand.x, hand.y + bob); ctx.stroke();
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(hand.x, hand.y + bob, 3.5, 0, Math.PI * 2); ctx.fill();
  // ---- Held item, drawn at the hand ----
  if (held === 'can') {
    // Watering can: handle from the hand, body, spout + rose head.
    ctx.strokeStyle = '#4a6570'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(20, -38 + bob, 7, -Math.PI * 0.6, Math.PI * 0.4); ctx.stroke();
    ctx.fillStyle = '#5d7d8a';
    roundRect(ctx, 18, -40 + bob, 20, 14, 4); ctx.fill();
    ctx.strokeStyle = '#4a6570'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(38, -36 + bob); ctx.lineTo(48, -28 + bob); ctx.stroke();
    ctx.fillStyle = '#7fa8b8';
    ctx.beginPath(); ctx.arc(49, -27 + bob, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a6570';
    for (const [hx, hy] of [[48, -28], [50, -26], [49, -29]]) {
      ctx.beginPath(); ctx.arc(hx, hy + bob, 0.8, 0, Math.PI * 2); ctx.fill();
    }
  } else if (held === 'basket') {
    // Harvest basket at the hip: woven body, handle, produce peeking out.
    ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(24, -26 + bob, 10, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#8a5a2a';
    ctx.beginPath();
    ctx.moveTo(12, -26 + bob); ctx.lineTo(36, -26 + bob);
    ctx.lineTo(32, -10 + bob); ctx.lineTo(16, -10 + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(13, -20 + bob); ctx.lineTo(35, -20 + bob); ctx.stroke();
    ctx.fillStyle = '#f2c230';
    ctx.beginPath(); ctx.arc(19, -28 + bob, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a3fa0';
    ctx.beginPath(); ctx.arc(27, -29 + bob, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d84a1e';
    ctx.beginPath(); ctx.moveTo(33, -32 + bob); ctx.lineTo(30, -25 + bob); ctx.lineTo(36, -25 + bob); ctx.closePath(); ctx.fill();
  } else if (held === 'pouch') {
    // Seed pouch: tied cloth sack in the fist, knot + strings on top.
    ctx.fillStyle = '#c9a86a';
    ctx.beginPath(); ctx.ellipse(24, -26 + bob, 8, 9, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6b3a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(24, -26 + bob, 8, 9, 0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, -33 + bob); ctx.lineTo(28, -33 + bob); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(22, -33 + bob); ctx.lineTo(20, -38 + bob); ctx.moveTo(26, -33 + bob); ctx.lineTo(28, -38 + bob); ctx.stroke();
    ctx.fillStyle = '#7fae4c';
    ctx.beginPath(); ctx.arc(24, -38 + bob, 2, 0, Math.PI * 2); ctx.fill();
  } else if (held === 'shovel') {
    // Shovel: shaft from the fist diagonally to the ground, blade at the tip.
    ctx.strokeStyle = '#8a5a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(22, -34 + bob); ctx.lineTo(38, 2); ctx.stroke();
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath(); ctx.moveTo(38, 2); ctx.lineTo(33, 12); ctx.lineTo(43, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a8f96'; ctx.lineWidth = 1; ctx.stroke();
  } else if (held === 'sack') {
    // Compost sack: lumpy brown sack in the fist, a green sprout on top.
    ctx.fillStyle = '#6b4423';
    ctx.beginPath(); ctx.ellipse(24, -24 + bob, 9, 10, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(24, -24 + bob, 9, 10, -0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#4a7a2e'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(24, -33 + bob); ctx.lineTo(22, -38 + bob); ctx.moveTo(24, -33 + bob); ctx.lineTo(27, -38 + bob); ctx.stroke();
  } else if (held === 'umbrella') {
    // Umbrella overhead in the rain: shaft from the raised fist, deep-red
    // canopy with cream panels and a brass tip — unmistakably NOT a can.
    ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(hand.x, hand.y + bob); ctx.lineTo(2, -96 + bob); ctx.stroke();
    ctx.fillStyle = '#a83a2a';
    ctx.beginPath();
    ctx.moveTo(-26, -84 + bob);
    ctx.quadraticCurveTo(0, -114 + bob, 26, -84 + bob);
    ctx.quadraticCurveTo(13, -80 + bob, 0, -84 + bob);
    ctx.quadraticCurveTo(-13, -80 + bob, -26, -84 + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(245,233,200,0.85)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(0, -112 + bob); ctx.lineTo(0, -84 + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -100 + bob); ctx.lineTo(-8, -84 + bob); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -100 + bob); ctx.lineTo(8, -84 + bob); ctx.stroke();
    ctx.fillStyle = '#c9a227';
    ctx.beginPath(); ctx.arc(0, -113 + bob, 2.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // Watering geometry: ONLY when the can is actually in hand and a plot is
  // hovered — never in the rain (the gardener holds an umbrella then), and
  // the stream lands on the plot beside the gardener, not 1.5 plots away.
  if (held === 'can' && ui.hoverPlot != null) {
    const r = plotRect(ui.hoverPlot);
    const tx = r.x + r.w / 2, ty = r.y + r.h - 12;
    const sx = x + face * 49, sy = y - 27 + bob;
    const mx = (sx + tx) / 2, my = Math.min(sy, ty) - 34;
    ctx.fillStyle = '#7fb8e8';
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const px = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * mx + t * t * tx;
      const py = (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * my + t * t * ty;
      ctx.beginPath(); ctx.ellipse(px, py, 2.6, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Splash rings where the water lands.
    ctx.strokeStyle = 'rgba(127,184,232,0.8)'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(tx - 8 + i * 8, ty + 2, 4, 2, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
}

// Trader Bramble's GATE STALL (R3): a striped-awning market stall on the
// horizon behind the top fence, drawn BEFORE the fence so the pickets cross
// in front of its base — the stall stands outside the garden, at the gate.
// Bramble himself stands beside his cart in the open sky, whole and
// visible: no bed divider can pierce his head and no bush can swallow him
// (the R2 cart-inside-plot-9 failure both panels flagged).
function drawTraderStall(ctx) {
  const { x: ax, y: ay } = traderStallOrigin(); // awning top-left
  // Ground shadow on the horizon line.
  ctx.fillStyle = 'rgba(30,40,15,0.3)';
  ctx.beginPath(); ctx.ellipse(ax + 76, 100, 84, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Cart bed + seed sacks.
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(ax, ay + 20, 112, 30);
  ctx.fillStyle = '#8a5a2a';
  ctx.fillRect(ax + 4, ay + 25, 104, 6);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#c9a86a', '#a8b06a', '#b07ad8'][i];
    ctx.beginPath(); ctx.ellipse(ax + 18 + i * 34, ay + 18, 14, 9, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Spoked wheels down to the horizon.
  for (const wx of [ax + 18, ax + 94]) {
    ctx.fillStyle = '#4a2f1a';
    ctx.beginPath(); ctx.arc(wx, ay + 58, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 1.5;
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(wx - Math.cos(a) * 10, ay + 58 - Math.sin(a) * 10);
      ctx.lineTo(wx + Math.cos(a) * 10, ay + 58 + Math.sin(a) * 10);
      ctx.stroke();
    }
  }
  // Awning posts.
  ctx.fillStyle = '#4a2f1a';
  ctx.fillRect(ax - 2, ay + 10, 4, 42);
  ctx.fillRect(ax + 110, ay + 10, 4, 42);
  // Awning: red-and-cream stripes with a scalloped valance.
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#b03a2a' : '#f5e9c8';
    ctx.beginPath();
    ctx.moveTo(ax + i * 19, ay);
    ctx.lineTo(ax + (i + 1) * 19, ay);
    ctx.lineTo(ax + (i + 1) * 19 + 3, ay + 13);
    ctx.lineTo(ax + i * 19 + 3, ay + 13);
    ctx.closePath(); ctx.fill();
  }
  // A warm lantern under the awning — the stall is open for business.
  const lx = ax + 96, ly = ay + 22;
  const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 20);
  glow.addColorStop(0, 'rgba(255,190,90,0.5)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(lx, ly, 20, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c230';
  ctx.beginPath(); ctx.arc(lx, ly, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(lx, ly - 9); ctx.lineTo(lx, ly - 3.5); ctx.stroke();
  // Bramble beside the cart: green coat, wide hat, whole figure on the
  // horizon — feet at the same line as the wheels.
  const tx = ax + 134;
  ctx.fillStyle = 'rgba(30,40,15,0.3)';
  ctx.beginPath(); ctx.ellipse(tx, 100, 15, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#4a3423';
  roundRect(ctx, tx - 8, 84, 7, 14, 2); ctx.fill();
  roundRect(ctx, tx + 1, 84, 7, 14, 2); ctx.fill();
  ctx.fillStyle = '#3a5a2a';
  roundRect(ctx, tx - 11, 40, 22, 46, 7); ctx.fill();
  ctx.fillStyle = 'rgba(20,40,15,0.35)';
  roundRect(ctx, tx + 3, 40, 8, 46, 4); ctx.fill();
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(tx, 30, 9.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.beginPath(); ctx.arc(tx - 3.5, 30, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx + 3.5, 30, 1.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d3a2a'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(tx, 33, 3.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  // Beard + wide hat.
  ctx.fillStyle = '#8a8f96';
  ctx.beginPath(); ctx.ellipse(tx, 37, 6.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d3a2a';
  ctx.beginPath(); ctx.ellipse(tx, 22, 16, 4.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx, 21, 8.5, Math.PI, 0); ctx.fill();
}

function drawProps(ctx, state, ui, time) {
  // The gate stall goes down FIRST: the fence pickets cross in front of
  // its base, which is what puts it behind the fence, outside the garden.
  if (state.trader) drawTraderStall(ctx);
  // Fence along the top of the garden.
  ctx.fillStyle = '#6b4423';
  for (let x = 30; x < 850; x += 46) {
    ctx.fillRect(x, 96, 8, 14);
    ctx.beginPath(); ctx.moveTo(x, 96); ctx.lineTo(x + 4, 88); ctx.lineTo(x + 8, 96); ctx.fill();
  }
  ctx.fillRect(24, 102, 832, 5);
  // Scarecrow at the garden's right edge — standing in the grass margin
  // beside the beds, never cut off by a bed frame.
  const sx = 848, sy = 250;
  ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(sx, sy - 46); ctx.lineTo(sx, sy + 10); ctx.moveTo(sx - 13, sy - 26); ctx.lineTo(sx + 13, sy - 26); ctx.stroke();
  ctx.fillStyle = '#e8b98a'; ctx.beginPath(); ctx.arc(sx, sy - 52, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8b64a'; ctx.beginPath(); ctx.ellipse(sx, sy - 58, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a2a'; ctx.fillRect(sx - 13, sy - 26, 26, 22);
  ctx.fillStyle = '#c9a227'; ctx.fillRect(sx - 13, sy - 26, 26, 4);
  // Beehive mounted ON the fence rail, top-left (R3): R2's hive stood at
  // the garden's bottom-left corner, inside plot 18's rect, where it
  // overlapped the crop in two scenes. On the rail it touches sky and
  // fence only — never a plot.
  const hx = 228, hy = 102;
  ctx.fillStyle = '#4a2f1a'; ctx.fillRect(hx - 3, hy - 4, 6, 10);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? '#c2942e' : '#d8a83a';
    ctx.beginPath(); ctx.ellipse(hx, hy - 8 - i * 11, 16 - i * 2, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#3a2a1c'; ctx.fillRect(hx - 3, hy - 12, 6, 4);
  // Bees.
  ctx.fillStyle = '#2a2018';
  for (let i = 0; i < 3; i++) {
    const bx = 120 + ((time * 0.05 + i * 200) % 500);
    const by = 548 + Math.sin(time * 0.004 + i * 2) * 18;
    ctx.beginPath(); ctx.arc(bx, by, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(bx - 2, by - 3, 4, 2);
    ctx.fillStyle = '#2a2018';
  }
  // R3: no second harvest basket on the path — the gardener already
  // carries the harvest basket in the harvest scene, and the duplicate
  // prop that appeared in one screenshot and vanished in the others was a
  // panel-flagged inconsistency. The stepping stones live in drawGround.
}

// R3 atmospheric lighting, laid over the garden (never the HUD) after the
// gardener: sunny days get a warm wash slanting from the sun's side;
// cloudy days a flat cool diffusion; rain a blue-grey gloom PLUS the jade
// glow of ripe moonmelons spilling onto the soaked soil around them — the
// melons genuinely light the wet ground instead of glowing in a vacuum.
function drawLighting(ctx, state, time) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 96, 866, 548);
  ctx.clip();
  if (state.weather === 'sunny') {
    // A soft radial wash only — hard-edged light-shaft polygons read as
    // glass streaks across the beds, so the slant is implied by the
    // gradient's falloff from the sun's corner, never drawn as a shape.
    const sun = ctx.createRadialGradient(1080, 30, 60, 1080, 30, 760);
    sun.addColorStop(0, 'rgba(255,196,92,0.20)');
    sun.addColorStop(0.55, 'rgba(255,176,80,0.07)');
    sun.addColorStop(1, 'rgba(255,176,80,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 96, 866, 548);
  } else if (state.weather === 'cloudy') {
    ctx.fillStyle = 'rgba(140,160,180,0.08)';
    ctx.fillRect(0, 96, 866, 548);
  } else if (state.weather === 'rain') {
    ctx.fillStyle = 'rgba(52,72,102,0.13)';
    ctx.fillRect(0, 96, 866, 548);
    // Jade spill: every ripe moonmelon lights the wet soil of its plot.
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    for (let i = 0; i < state.plots.length; i++) {
      const plot = state.plots[i];
      if (plot.crop !== 'moonmelon' || !isMature(plot)) continue;
      const r = plotRect(i);
      const mx = r.x + r.w / 2 - 8, my = r.y + r.h - 38;
      const glow = ctx.createRadialGradient(mx, my, 2, mx, my, 62);
      glow.addColorStop(0, `rgba(150,230,140,${0.20 + pulse * 0.08})`);
      glow.addColorStop(1, 'rgba(150,230,140,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(mx, my, 62, 0, Math.PI * 2); ctx.fill();
      // Reflected sheen streak on the soaked soil below the melon.
      ctx.fillStyle = `rgba(170,240,160,${0.10 + pulse * 0.05})`;
      ctx.beginPath(); ctx.ellipse(mx, r.y + r.h - 12, 30, 5, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function drawCalendar(ctx, state) {
  const { x, y, w, h } = hudPanels().calendar;
  woodPanel(ctx, x, y, w, h, 'Season Calendar — Spring');
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '13px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Day ${state.day} of ${SEASON_DAYS}  ·  ${daysLeft(state)} days to the Frost Moon`, x + 18, y + 52);
  // Frost countdown bar.
  ctx.fillStyle = '#1a1208';
  roundRect(ctx, x + 18, y + 60, w - 36, 10, 5); ctx.fill();
  ctx.fillStyle = '#7fa8d8';
  roundRect(ctx, x + 18, y + 60, (w - 36) * (state.day / SEASON_DAYS), 10, 5); ctx.fill();
  // 28 day cells, 7 per row — raised 4px so the forecast strip below them
  // gets real breathing room (the old strip touched cell "22").
  const cw = 44, ch = 24, gx = x + 18, gy = y + 78;
  for (let d = 1; d <= SEASON_DAYS; d++) {
    const cx = gx + ((d - 1) % 7) * (cw + 5);
    const cy = gy + Math.floor((d - 1) / 7) * (ch + 4);
    const isToday = d === state.day;
    const isPast = d < state.day;
    ctx.fillStyle = isToday ? '#f2c230' : isPast ? '#4a3a22' : '#5d4a2a';
    roundRect(ctx, cx, cy, cw, ch, 5); ctx.fill();
    ctx.fillStyle = isToday ? '#2e2018' : '#f5e9c8';
    ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(String(d), cx + cw / 2, cy + 17);
  }
  // Frost Moon marker: a small four-point star tucked in the top-right
  // corner of the last cell — never on top of the day number.
  const lx = gx + 6 * (cw + 5), ly = gy + 3 * (ch + 4);
  weatherGlyph(ctx, 'frost', lx + cw - 9, ly + 8, 5);
  // Forecast strip: words + one drawn glyph, never emoji. The glyph centre
  // sits 12px below the last cell row and the text baseline 16px above the
  // panel's bottom edge — clear of cell "22", the frame and the rivets
  // (the glyph's left edge stays 2px right of the bottom-left rivet).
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
    ctx.fillStyle = crop.fruit;
    ctx.beginPath(); ctx.arc(x + 150, cy - 4, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5e9c8';
    ctx.textAlign = 'left';
    ctx.fillText(`seeds ×${state.seeds[key]}`, x + 164, cy);
    ctx.textAlign = 'right';
    ctx.fillText(`harvested ×${state.harvest[key]}`, x + w - 18, cy);
    cy += 17;
  }
  // Footer 22px above the bottom edge — clear of the frame and the rivets
  // (the old y+h-12 sat exactly on the rivet line).
  ctx.fillStyle = '#c9a227';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Compost ×${state.compost}  ·  Bees helped ×${state.bees}`, x + 18, y + h - 22);
}

function drawMarket(ctx, state) {
  const { x, y, w, h } = hudPanels().market;
  woodPanel(ctx, x, y, w, h, 'Market Stall');
  // Drawn coin: a gold disc with a 'c', not an emoji.
  ctx.fillStyle = '#f2c230';
  ctx.beginPath(); ctx.arc(x + 28, y + 52, 10, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#b8933a'; ctx.lineWidth = 1.5; ctx.stroke();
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
  // Prices on ONE line (11px) so the footer below has room: the old two
  // lines pushed the footer onto the frame.
  const parts = CROP_KEYS.map((k) => `${CROPS[k].name} ${sellValue(state, k)}c`);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '11px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(parts.join('   ·   '), x + 18, y + 102);
  // Footer 22px above the bottom edge, clear of the frame and rivets.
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
      // A whisper of the jade glow, echoing the hook in the garden.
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
    // R3 coherence: in the rain the Water slot is NOT shown active — the
    // gardener is holding an umbrella, not a can, and every plot is already
    // soaked (the R2 rain screenshot kept [1] Water lit gold).
    const active = ui.tool === t.id && !(state.weather === 'rain' && t.id === 'water');
    ctx.fillStyle = active ? '#f2c230' : '#4a3a22';
    roundRect(ctx, tx, y + 10, tw, 44, 8); ctx.fill();
    if (active) {
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 2;
      roundRect(ctx, tx + 2, y + 12, tw - 4, 40, 7); ctx.stroke();
    }
    const iconColor = active ? '#2e2018' : '#f5e9c8';
    drawToolIcon(ctx, t.id, tx + 17, y + 30, iconColor);
    ctx.fillStyle = active ? '#2e2018' : '#f5e9c8';
    ctx.font = 'bold 12px Georgia, serif'; ctx.textAlign = 'left';
    ctx.fillText(t.label, tx + 30, y + 30);
    ctx.font = '10px Georgia, serif';
    ctx.fillStyle = active ? '#5d4a2a' : '#b8a888';
    ctx.textAlign = 'center';
    let sub = `[${t.key}]`;
    if (t.id.startsWith('seed-')) sub += ` ×${state.seeds[t.id.slice(5)]}`;
    ctx.fillText(sub, tx + tw / 2, y + 47);
  });
  // End Day button: drawn crescent moon + text, never an emoji.
  const bx = x + w - 132, by = y + 10;
  const pulse = 0.5 + 0.5 * Math.sin(time * 0.003);
  ctx.fillStyle = `rgba(242,194,48,${0.85 + pulse * 0.15})`;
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
    } else if (p.kind === 'spark') {
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(p.x, p.y - age * 24, 3, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'leaf') {
      ctx.fillStyle = '#7fae4c';
      ctx.beginPath(); ctx.ellipse(p.x + age * 20, p.y + age * 26, 4, 2.5, age * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const t of fx.texts) {
    const age = (time - t.born) / t.life;
    if (age >= 1) continue;
    // Coin popups are SHORT gold pills with a dark outline — readable on
    // any soil, and clamped inside their plot so the float can never carry
    // them onto the fence, a frame or a neighbouring plant. A text with a
    // `clamp` rect stays inside it (the old free-floating '+55c Moonmelon!'
    // drifted over the pepper bush and the fence).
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
  // Garden journal strip under the beds — never over the tool belt.
  ctx.fillStyle = 'rgba(20,12,6,0.6)';
  roundRect(ctx, 24, 614, 832, 24, 8); ctx.fill();
  ctx.fillStyle = '#e8d9b0';
  ctx.font = '10px Georgia, serif'; ctx.textAlign = 'left';
  state.log.slice(0, 2).forEach((line, i) => ctx.fillText(line.slice(0, 110), 36, 625 + i * 11));
}

export function draw(ctx, state, ui, fx, time) {
  drawSky(ctx, time, state.weather, ui.shot === 'rain');
  drawGround(ctx, time);
  for (let b = 0; b < 4; b++) drawBed(ctx, b, state, time);
  for (let i = 0; i < state.plots.length; i++) {
    const plot = state.plots[i];
    const r = plotRect(i);
    drawSoilPatch(ctx, plot, i, r);
    if (plot.crop) drawPlant(ctx, plot, i, r, time);
    else if (ui.hoverPlot === i) {
      ctx.strokeStyle = 'rgba(242,194,48,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      roundRect(ctx, r.x, r.y, r.w, r.h, 6); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Props after the beds, so the gate stall, scarecrow and beehive sit ON
  // the garden instead of being painted over by the bed soil.
  drawProps(ctx, state, ui, time);
  // Bed labels after the soil patches, so no corner plot covers them.
  for (let b = 0; b < 4; b++) drawBedLabel(ctx, b);
  drawGardener(ctx, state, ui, time);
  drawLighting(ctx, state, time);
  drawCalendar(ctx, state);
  drawInventory(ctx, state);
  drawMarket(ctx, state);
  drawBelt(ctx, ui, state, time);
  drawLog(ctx, state);
  drawFx(ctx, fx, time);
  drawBanner(ctx, state);
}
