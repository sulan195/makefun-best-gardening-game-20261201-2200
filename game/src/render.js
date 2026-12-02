// Mallowmere — painterly canvas renderer. One canvas, 1280x720, no assets:
// every texture is procedural (layered strokes, grain, soft shadows) so the
// game loads nothing over the network. Art direction: golden-hour painterly —
// terracotta loam, layered leaf greens, walnut-and-brass UI, Georgia serif.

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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function woodPanel(ctx, x, y, w, h, title) {
  // Dark walnut panel, double brass border, rivets — the per-game UI skin.
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#3a2a1c');
  g.addColorStop(1, '#241809');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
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
    ctx.strokeStyle = 'rgba(201,162,39,0.6)';
    ctx.beginPath(); ctx.moveTo(x + 18, y + 33); ctx.lineTo(x + w - 18, y + 33); ctx.stroke();
  }
}

function drawSky(ctx, time, weather) {
  const g = ctx.createLinearGradient(0, 0, 0, 120);
  if (weather === 'rain') { g.addColorStop(0, '#8a94a8'); g.addColorStop(1, '#5d6b7d'); }
  else if (weather === 'frost') { g.addColorStop(0, '#b8c8e0'); g.addColorStop(1, '#e8d9b0'); }
  else { g.addColorStop(0, '#f7c873'); g.addColorStop(0.55, '#eda06a'); g.addColorStop(1, '#a86a7d'); }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 120);
  // Sun with halo (hidden under rain clouds).
  const sx = 1140, sy = 52;
  if (weather !== 'rain') {
    const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 60);
    halo.addColorStop(0, 'rgba(255,236,170,0.95)');
    halo.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sx - 60, sy - 60, 120, 120);
    ctx.fillStyle = '#ffedb0';
    ctx.beginPath(); ctx.arc(sx, sy, 24, 0, Math.PI * 2); ctx.fill();
  }
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,244,220,0.85)';
  for (let i = 0; i < 4; i++) {
    const cx = ((time * 0.008 + i * 340) % 1400) - 60;
    const cy = 26 + i * 18;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30, cy + 4, 38, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Birds.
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
  if (weather === 'rain') {
    ctx.strokeStyle = 'rgba(200,220,255,0.45)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 90; i++) {
      const rx = (i * 53 + time * 0.9) % W;
      const ry = (i * 97 + time * 1.6) % H;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 16); ctx.stroke();
    }
  }
  // Title banner.
  ctx.fillStyle = '#2e2018';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Mallowmere', 28, 44);
  ctx.fillStyle = '#6b4a2a';
  ctx.font = 'italic 13px Georgia, serif';
  ctx.fillText('a garden before the Frost Moon', 28, 64);
}

function drawGround(ctx) {
  const g = ctx.createLinearGradient(0, 96, 0, H);
  g.addColorStop(0, '#7d9b52');
  g.addColorStop(0.4, '#6a8a44');
  g.addColorStop(1, '#55703a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 96, W, H - 96);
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
}

function drawBed(ctx, bedIdx, state, time) {
  const b = bedRect(bedIdx);
  // Timber frame with shadow.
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
  // Bed label.
  ctx.fillStyle = '#e8d9b0';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`BED ${bedIdx + 1}`, b.x + 14, b.y + 22);
}

function drawPlant(ctx, plot, rect, time) {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h - 8;
  const crop = CROPS[plot.crop];
  const stage = cropStage(plot);
  const sway = Math.sin(time * 0.0016 + rect.x * 0.05) * 2;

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
  // Moisture sheen on the soil.
  if (plot.moisture > 50) {
    ctx.fillStyle = 'rgba(40,60,120,0.25)';
    ctx.beginPath(); ctx.ellipse(cx, base + 2, rect.w * 0.42, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (stage === 0) {
    ctx.strokeStyle = crop.sprout; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx - 3, base - 10, cx - 8, base - 14);
    ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + 3, base - 10, cx + 8, base - 14);
    ctx.stroke();
    return;
  }
  // Bush: layered leaves with dark outline + highlight strokes.
  const size = stage === 1 ? 0.55 : stage === 2 ? 0.8 : 1;
  const leafR = 26 * size;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(cx, base + 3, leafR + 6, 8, 0, 0, Math.PI * 2); ctx.fill();
  const leaves = 7;
  for (let i = 0; i < leaves; i++) {
    const a = -Math.PI * (0.15 + 0.7 * (i / (leaves - 1))) + sway * 0.01;
    const lx = cx + Math.cos(a) * leafR * 0.75;
    const ly = base - 8 - Math.sin(a) * leafR * 0.85;
    ctx.fillStyle = i % 2 === 0 ? crop.leaf : shade(crop.leaf, 18);
    ctx.beginPath();
    ctx.ellipse(lx, ly, 13 * size + 4, 8 * size + 3, a * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,12,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Stem.
  ctx.strokeStyle = '#3d5a24'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, base); ctx.lineTo(cx + sway * 0.3, base - leafR); ctx.stroke();
  if (stage === 2) {
    // Buds / flowers.
    ctx.fillStyle = '#f5e9c8';
    for (let i = 0; i < 4; i++) {
      const fx = cx - 16 + i * 11 + sway * 0.2;
      const fy = base - leafR - 6 + (i % 2) * 8;
      ctx.beginPath(); ctx.arc(fx, fy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f2c230';
      ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f5e9c8';
    }
  }
  if (stage === 3) {
    // Fruit clusters, glowing when ripe.
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.004);
    if (isMature(plot)) {
      ctx.fillStyle = `rgba(242,194,48,${0.18 + pulse * 0.18})`;
      ctx.beginPath(); ctx.arc(cx, base - leafR * 0.7, leafR + 12, 0, Math.PI * 2); ctx.fill();
    }
    const fruits = crop.key === 'moonmelon' ? 2 : 5;
    for (let i = 0; i < fruits; i++) {
      const fx = cx - 18 + (i * 36) / Math.max(1, fruits - 1) + sway * 0.2;
      const fy = base - leafR * (0.55 + (i % 2) * 0.25);
      ctx.fillStyle = crop.fruit;
      ctx.beginPath(); ctx.arc(fx, fy, crop.key === 'moonmelon' ? 12 : 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,0,0.4)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(fx - 2, fy - 2, 2, 0, Math.PI * 2); ctx.fill();
    }
    if (isMature(plot)) {
      // Gold pill label — short, so neighbours never collide; the full
      // instruction lives in the status line. Clamped inside the plot.
      const label = '★ RIPE';
      ctx.font = 'bold 11px Georgia, serif';
      const tw = ctx.measureText(label).width + 12;
      const lx = Math.max(rect.x + 2, Math.min(cx - tw / 2, rect.x + rect.w - tw - 2));
      const ly = Math.max(rect.y + 2, base - leafR - 34);
      ctx.fillStyle = '#f2c230';
      roundRect(ctx, lx, ly, tw, 16, 8); ctx.fill();
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 1;
      roundRect(ctx, lx, ly, tw, 16, 8); ctx.stroke();
      ctx.fillStyle = '#2e2018';
      ctx.textAlign = 'center';
      ctx.fillText(label, lx + tw / 2, ly + 12);
    }
  }
  if (plot.pest) {
    ctx.fillStyle = '#1a1a1a';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(cx - 10 + i * 10, base - leafR - 14 + (i % 2) * 5, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#d84a1e';
    ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('aphids! click to shoo', cx, base - leafR - 26);
  }
  if (plot.fertilized) {
    ctx.fillStyle = '#f2c230';
    ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('✦ fed', cx, base + 12);
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (n >> 16) + amt));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 0xff) + amt));
  const b = Math.min(255, Math.max(0, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

function drawGardener(ctx, ui, time) {
  // The gardener stands on the stepping-stone path between the bed columns,
  // watering can in hand — never on top of a bed, so no plant or label is
  // ever covered. Faces the side of the hovered plot.
  const hoverBed = ui.hoverPlot != null ? Math.floor(ui.hoverPlot / 6) : 1;
  const face = hoverBed % 2 === 0 ? 1 : -1; // left beds → face left
  const x = 436, y = 478;
  const bob = Math.sin(time * 0.002) * 1.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 4, 22, 6, 0, 0, Math.PI * 2); ctx.fill();
  // Body: apron + shirt.
  ctx.fillStyle = '#7a4a3a';
  roundRect(ctx, -11, -52 + bob, 22, 34, 8); ctx.fill();
  ctx.fillStyle = '#e8d9b0';
  roundRect(ctx, -8, -48 + bob, 16, 30, 6); ctx.fill();
  // Head + straw hat.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath(); ctx.arc(0, -60 + bob, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8b64a';
  ctx.beginPath(); ctx.ellipse(0, -66 + bob, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b8933a';
  ctx.beginPath(); ctx.arc(0, -68 + bob, 8, Math.PI, 0); ctx.fill();
  // Arm + watering can in hand.
  ctx.strokeStyle = '#7a4a3a'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(8, -44 + bob); ctx.lineTo(22, -34 + bob); ctx.stroke();
  ctx.fillStyle = '#5d7d8a';
  roundRect(ctx, 18, -40 + bob, 20, 14, 4); ctx.fill();
  ctx.strokeStyle = '#4a6570'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(38, -36 + bob); ctx.lineTo(48, -28 + bob); ctx.stroke();
  ctx.fillStyle = '#7fa8b8';
  ctx.beginPath(); ctx.arc(49, -27 + bob, 4, 0, Math.PI * 2); ctx.fill();
  // Legs.
  ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-5, -18); ctx.lineTo(-6, 0); ctx.moveTo(5, -18); ctx.lineTo(6, 0); ctx.stroke();
  ctx.restore();
}

function drawProps(ctx, time) {
  // Fence along the top of the garden.
  ctx.fillStyle = '#6b4423';
  for (let x = 30; x < 850; x += 46) {
    ctx.fillRect(x, 96, 8, 14);
    ctx.beginPath(); ctx.moveTo(x, 96); ctx.lineTo(x + 4, 88); ctx.lineTo(x + 8, 96); ctx.fill();
  }
  ctx.fillRect(24, 102, 832, 5);
  // Scarecrow at the garden's right edge.
  const sx = 838, sy = 330;
  ctx.strokeStyle = '#4a2f1a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(sx, sy - 46); ctx.lineTo(sx, sy + 10); ctx.moveTo(sx - 18, sy - 26); ctx.lineTo(sx + 18, sy - 26); ctx.stroke();
  ctx.fillStyle = '#e8b98a'; ctx.beginPath(); ctx.arc(sx, sy - 52, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8b64a'; ctx.beginPath(); ctx.ellipse(sx, sy - 58, 15, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a5a2a'; ctx.fillRect(sx - 18, sy - 26, 36, 22);
  ctx.fillStyle = '#c9a227'; ctx.fillRect(sx - 18, sy - 26, 36, 4);
  // Beehive on a post, bottom-left of the garden (above the journal strip).
  const hx = 52, hy = 588;
  ctx.fillStyle = '#4a2f1a'; ctx.fillRect(hx - 3, hy, 6, 24);
  ctx.fillStyle = '#d8a83a';
  for (let i = 0; i < 3; i++) {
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
  // Stepping-stone path between beds.
  ctx.fillStyle = '#b8a888';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath(); ctx.ellipse(440 + (i % 2) * 10, 380 + i * 52, 14, 8, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCalendar(ctx, state) {
  const x = HUD.x, y = HUD.y, w = HUD.w, h = 208;
  woodPanel(ctx, x, y, w, h, 'Season Calendar — Spring');
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '13px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Day ${state.day} of ${SEASON_DAYS}  ·  ${daysLeft(state)} days to the Frost Moon`, x + 18, y + 52);
  // Frost countdown bar.
  ctx.fillStyle = '#1a1208';
  roundRect(ctx, x + 18, y + 60, w - 36, 10, 5); ctx.fill();
  ctx.fillStyle = '#7fa8d8';
  roundRect(ctx, x + 18, y + 60, (w - 36) * (state.day / SEASON_DAYS), 10, 5); ctx.fill();
  // 28 day cells, 7 per row.
  const cw = 44, ch = 24, gx = x + 18, gy = y + 82;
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
  // Frost Moon marker on the last cell.
  ctx.fillStyle = '#b8d9ff';
  ctx.font = '10px Georgia, serif'; ctx.textAlign = 'right';
  ctx.fillText('❄', gx + 6 * (cw + 5) + cw - 3, gy + 3 * (ch + 4) + 10);
  // Forecast strip.
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  const icons = { sunny: '☀ Sunny', cloudy: '☁ Cloudy', rain: '🌧 Rain', frost: '❄ Frost' };
  ctx.fillText(`Today: ${icons[state.weather]}  ·  Next: ${state.forecast.slice(1).map((f) => icons[f].split(' ')[0]).join(' ')}`, x + 18, y + h - 12);
}

function drawInventory(ctx, state) {
  const x = HUD.x, y = HUD.y + 220, w = HUD.w, h = 140;
  woodPanel(ctx, x, y, w, h, 'Seed & Harvest Inventory');
  let cy = y + 56;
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
    cy += 20;
  }
  ctx.fillStyle = '#c9a227';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`Compost ×${state.compost}  ·  Bees helped ×${state.bees}`, x + 18, y + h - 12);
}

function drawMarket(ctx, state) {
  const x = HUD.x, y = HUD.y + 372, w = HUD.w, h = 152;
  woodPanel(ctx, x, y, w, h, 'Market Stall');
  ctx.fillStyle = '#f2c230';
  ctx.font = 'bold 22px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(`🪙 ${state.coins}c`, x + 18, y + 60);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '12px Georgia, serif';
  ctx.fillText(`Goal ${GOAL_COINS}c before the Frost Moon`, x + 120, y + 58);
  ctx.fillStyle = '#1a1208';
  roundRect(ctx, x + 18, y + 70, w - 36, 12, 6); ctx.fill();
  ctx.fillStyle = state.coins >= GOAL_COINS ? '#7fae4c' : '#f2c230';
  roundRect(ctx, x + 18, y + 70, (w - 36) * Math.min(1, state.coins / GOAL_COINS), 12, 6); ctx.fill();
  let cy = y + 106;
  const parts = CROP_KEYS.map((k) => `${CROPS[k].name} ${sellValue(state, k)}c`);
  ctx.fillStyle = '#f5e9c8';
  ctx.font = '12px Georgia, serif'; ctx.textAlign = 'left';
  ctx.fillText(parts.slice(0, 2).join('   ·   '), x + 18, cy);
  ctx.fillText(parts.slice(2).join('   ·   '), x + 18, cy + 18);
  if (state.trader) {
    ctx.fillStyle = '#f2c230';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText(`Trader Bramble: ${CROPS[state.trader.crop].name} seeds 40% off ×${state.trader.stock}`, x + 18, y + h - 12);
  } else {
    ctx.fillStyle = '#b8a888';
    ctx.font = '12px Georgia, serif';
    ctx.fillText('Buy seeds: pick a seed (2–5) + press B.', x + 18, y + h - 12);
  }
}

function drawBelt(ctx, ui, state) {
  const { x, y, w, h } = BELT;
  woodPanel(ctx, x, y, w, h, null);
  const tools = [
    { id: 'water', label: 'Watering Can', key: '1', icon: '💧' },
    { id: 'seed-sunbean', label: 'Sunbean Seed', key: '2', icon: '🌱' },
    { id: 'seed-dewberry', label: 'Dewberry Seed', key: '3', icon: '🫐' },
    { id: 'seed-pepper', label: 'Pepper Seed', key: '4', icon: '🌶' },
    { id: 'seed-moonmelon', label: 'Moonmelon Seed', key: '5', icon: '🍈' },
    { id: 'harvest', label: 'Harvest', key: '6', icon: '🧺' },
    { id: 'shovel', label: 'Shovel / Compost', key: '7', icon: '⛏' },
    { id: 'feed', label: 'Feed (compost)', key: '8', icon: '✦' },
  ];
  const tw = 128;
  tools.forEach((t, i) => {
    const tx = x + 14 + i * (tw + 8);
    const active = ui.tool === t.id;
    ctx.fillStyle = active ? '#f2c230' : '#4a3a22';
    roundRect(ctx, tx, y + 10, tw, 44, 8); ctx.fill();
    if (active) {
      ctx.strokeStyle = '#2e2018'; ctx.lineWidth = 2;
      roundRect(ctx, tx + 2, y + 12, tw - 4, 40, 7); ctx.stroke();
    }
    ctx.fillStyle = active ? '#2e2018' : '#f5e9c8';
    ctx.font = '15px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(`${t.icon} ${t.label}`, tx + tw / 2, y + 30);
    ctx.font = '10px Georgia, serif';
    ctx.fillStyle = active ? '#5d4a2a' : '#b8a888';
    let sub = `[${t.key}]`;
    if (t.id.startsWith('seed-')) sub += ` ×${state.seeds[t.id.slice(5)]}`;
    ctx.fillText(sub, tx + tw / 2, y + 46);
  });
  // End Day button.
  const bx = x + w - 132, by = y + 10;
  const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.003);
  ctx.fillStyle = `rgba(242,194,48,${0.85 + pulse * 0.15})`;
  roundRect(ctx, bx, by, 118, 44, 8); ctx.fill();
  ctx.fillStyle = '#2e2018';
  ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('🌙 End Day', bx + 59, by + 28);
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
    ctx.globalAlpha = 1 - age;
    ctx.fillStyle = '#f2c230';
    ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(20,10,0,0.8)'; ctx.lineWidth = 3;
    ctx.strokeText(t.text, t.x, t.y - age * 34);
    ctx.fillText(t.text, t.x, t.y - age * 34);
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
  roundRect(ctx, 24, 612, 832, 26, 8); ctx.fill();
  ctx.fillStyle = '#e8d9b0';
  ctx.font = '11px Georgia, serif'; ctx.textAlign = 'left';
  state.log.slice(0, 2).forEach((line, i) => ctx.fillText(line.slice(0, 110), 36, 624 + i * 11));
}

export function draw(ctx, state, ui, fx, time) {
  drawSky(ctx, time, state.weather);
  drawGround(ctx);
  drawProps(ctx, time);
  for (let b = 0; b < 4; b++) drawBed(ctx, b, state, time);
  for (let i = 0; i < state.plots.length; i++) {
    const plot = state.plots[i];
    if (plot.crop) drawPlant(ctx, plot, plotRect(i), time);
    else if (ui.hoverPlot === i) {
      const r = plotRect(i);
      ctx.strokeStyle = 'rgba(242,194,48,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      roundRect(ctx, r.x, r.y, r.w, r.h, 6); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  drawGardener(ctx, ui, time);
  drawCalendar(ctx, state);
  drawInventory(ctx, state);
  drawMarket(ctx, state);
  drawBelt(ctx, ui, state);
  drawLog(ctx, state);
  drawFx(ctx, fx, time);
  drawBanner(ctx, state);
}
