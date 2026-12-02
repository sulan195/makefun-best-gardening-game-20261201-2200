// Mallowmere — bootstrap, game loop, mouse + keyboard input.
// One canvas, requestAnimationFrame, no libraries, no network.

import { newGame, plant, water, harvestPlot, shovel, fertilize, buySeeds, endDay, shooPest, isMature, CROPS } from './state.js';
import { draw, W, H, plotRect, BELT } from './render.js';
import { sfx } from './audio.js';
import { shotState } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const rawSeed = Number(params.get('seed'));
const seed = Number.isFinite(rawSeed) && rawSeed > 0 ? Math.floor(rawSeed) : 20261202;

let state, ui, fx;
if (shotName) {
  const shot = shotState(shotName, seed || 1);
  state = shot.state; ui = shot.ui; fx = shot.fx;
} else {
  state = newGame(seed);
  ui = { tool: 'water', hoverPlot: null, selectedPlot: null, shot: null };
  fx = { particles: [], texts: [] };
}

let startTime = performance.now();
let shotReadyAt = null;

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function burst(x, y, kind, n, life = 900) {
  for (let i = 0; i < n; i++) {
    fx.particles.push({ kind, x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 14, born: performance.now() - startTime, life });
  }
}

function floatText(x, y, text) {
  fx.texts.push({ text, x, y, born: performance.now() - startTime, life: 1600 });
}

function useToolOnPlot(idx) {
  const plot = state.plots[idx];
  if (!plot || state.phase !== 'play') return;
  const r = plotRect(idx);
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  if (plot.pest) {
    shooPest(state, idx);
    burst(cx, cy, 'leaf', 6);
    announce('Aphids shooed away.');
    return;
  }
  if (ui.tool === 'water') {
    const res = water(state, idx);
    if (res.ok) { burst(cx, cy - 10, 'drop', 12); sfx.water(); announce('Watered. The soil darkens.'); }
    else { sfx.error(); announce(res.reason); }
  } else if (ui.tool.startsWith('seed-')) {
    const crop = ui.tool.slice(5);
    const res = plant(state, idx, crop);
    if (res.ok) { burst(cx, cy, 'spark', 8); sfx.plant(); announce(`${CROPS[crop].name} planted.`); }
    else { sfx.error(); announce(res.reason); }
  } else if (ui.tool === 'harvest') {
    const res = harvestPlot(state, idx);
    if (res.ok) {
      burst(cx, cy - 10, 'spark', 10);
      floatText(cx, cy - 20, `+${res.value}c`);
      sfx.harvest(); sfx.coin();
      announce(`Harvested for ${res.value} coins.`);
    } else { sfx.error(); announce(res.reason); }
  } else if (ui.tool === 'shovel') {
    const res = shovel(state, idx);
    if (res.ok) { burst(cx, cy, 'leaf', 8); sfx.shovel(); announce('Cleared to compost.'); }
    else { sfx.error(); announce(res.reason); }
  } else if (ui.tool === 'feed') {
    const res = fertilize(state, idx);
    if (res.ok) { burst(cx, cy, 'spark', 8); sfx.plant(); announce('Fed with compost — grows half as fast again.'); }
    else { sfx.error(); announce(res.reason); }
  }
}

function plotAt(mx, my) {
  const rect = canvas.getBoundingClientRect();
  const x = (mx - rect.left) * (W / rect.width);
  const y = (my - rect.top) * (H / rect.height);
  for (let i = 0; i < state.plots.length; i++) {
    const r = plotRect(i);
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return { idx: i, x, y };
  }
  return { idx: null, x, y };
}

function beltToolAt(x, y) {
  if (y < BELT.y || y > BELT.y + BELT.h) return null;
  const tools = ['water', 'seed-sunbean', 'seed-dewberry', 'seed-pepper', 'seed-moonmelon', 'harvest', 'shovel', 'feed'];
  const i = Math.floor((x - (BELT.x + 14)) / 136);
  if (i >= 0 && i < tools.length) return tools[i];
  return null;
}

function endDayAt(x, y) {
  const bx = BELT.x + BELT.w - 132;
  return x >= bx && x <= bx + 118 && y >= BELT.y + 10 && y <= BELT.y + 54;
}

canvas.addEventListener('mousemove', (e) => {
  const { idx } = plotAt(e.clientX, e.clientY);
  ui.hoverPlot = idx;
  if (idx !== null) ui.selectedPlot = idx;
});

canvas.addEventListener('click', (e) => {
  sfx.unlock();
  const { idx, x, y } = plotAt(e.clientX, e.clientY);
  const tool = beltToolAt(x, y);
  if (tool) { ui.tool = tool; sfx.plant(); return; }
  if (endDayAt(x, y)) { doEndDay(); return; }
  if (idx !== null) useToolOnPlot(idx);
});

function doEndDay() {
  if (state.phase !== 'play') return;
  const res = endDay(state);
  sfx.day();
  announce(res.frostTonight ? 'Frost tonight! Tender crops are at risk.' : `Day ${state.day} begins — ${state.weather}.`);
}

window.addEventListener('keydown', (e) => {
  const map = { 1: 'water', 2: 'seed-sunbean', 3: 'seed-dewberry', 4: 'seed-pepper', 5: 'seed-moonmelon', 6: 'harvest', 7: 'shovel', 8: 'feed' };
  if (map[e.key]) { ui.tool = map[e.key]; return; }
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); doEndDay(); return; }
  if ((e.key === 'r' || e.key === 'R') && state.phase !== 'play') {
    state = newGame(seed);
    ui = { tool: 'water', hoverPlot: null, selectedPlot: null, shot: null };
    fx = { particles: [], texts: [] };
  }
  if (e.key === 'b' || e.key === 'B') {
    // Seeds are always buyable at full price; the trader only discounts.
    // (Luna review: the sim bot buys freely, so the UI must allow it too.)
    const crop = ui.tool.startsWith('seed-') ? ui.tool.slice(5)
      : state.trader ? state.trader.crop : null;
    if (!crop) { announce('Select a seed first (keys 2–5), then press B to buy more.'); return; }
    const res = buySeeds(state, crop, 1);
    announce(res.ok ? `Bought ${CROPS[crop].name} seed for ${res.cost}c.` : res.reason);
  }
});

// Debug / playtest handles (used by the automated playtest + screenshots).
window.__game = {
  get state() { return state; },
  get ui() { return ui; },
  useToolOnPlot,
  doEndDay,
  plotRect,
};

function loop(now) {
  const time = now - startTime;
  // Prune spent particles.
  fx.particles = fx.particles.filter((p) => time - p.born < p.life);
  fx.texts = fx.texts.filter((t) => time - t.born < t.life);
  draw(ctx, state, ui, fx, time);
  if (shotName && shotReadyAt === null) {
    // One settled frame, then signal the screenshot runner.
    shotReadyAt = time;
    setTimeout(() => { window.__shotReady = true; }, 350);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
announce('Mallowmere loaded. Pick a tool, plant seeds, water them, and end the day to grow your garden.');
