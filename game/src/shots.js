// Mallowmere — deterministic screenshot scenes (?shot=<name>&seed=1).
// Each scene builds a fixed garden state so the four dossier screenshots are
// real renders of the game's own code, reproducible from the seed.
//
// The four scenes are genuinely DIFFERENT gardens (the old set planted the
// same 24 plots in every shot, so the garden froze identical across Day 4 /
// 12 / 18 / 22 — the panels' catastrophic finding):
//   watering — early spring, sparse: a few young sprouts, the rest empty
//              furrows, dry soil, gardener watering the hovered plot.
//   harvest  — mid-season, ripe moonmelons + peppers glowing, coin popups
//              anchored on the mature plots, empty furrows where beds were
//              already picked, basket + sickle on the path.
//   market   — overcast trader day: Trader Bramble's striped cart parked on
//              the path, mid-growth beds, one empty furrow beside the cart.
//   rain     — late season, dense and lush, every plot wet and dark under
//              heavy rain, most crops mature.
// Every popup and droplet is placed from plotRect()/gardenerPos() of the
// plot it belongs to — never at a hard-coded guess. The journal lines only
// ever claim bees that the counter shows (state.bees > 0).

import { newGame, plant } from './state.js';
import { plotRect, gardenerPos } from './render.js';

function stagedGarden(seed, plan) {
  const state = newGame(seed);
  for (const [idx, crop, age, moisture] of plan) {
    state.seeds[crop] = (state.seeds[crop] ?? 0) + 1;
    plant(state, idx, crop);
    state.plots[idx].age = age;
    state.plots[idx].moisture = moisture;
  }
  return state;
}

// [plot, crop, ageDays, moisture]
const PLANS = {
  // R2 cover: a WORKED spring garden, not an empty field — 17 of 24 plots
  // planted (71%), multi-stage (sprout → bud/flower → ripe sunbean), spread
  // evenly so no bed reads as a hole (bed 1: 5, bed 2: 4, bed 3: 4,
  // bed 4: 4). Ages stay ≤3 days (day 4: planted day 1 at the oldest), so
  // the staging stays honest for the calendar.
  watering: [
    [0, 'sunbean', 3.0, 70], [1, 'sunbean', 1.6, 80], [2, 'sunbean', 2.2, 60],
    [3, 'dewberry', 3.0, 55], [4, 'dewberry', 1.0, 45],
    [6, 'pepper', 2.4, 50], [7, 'pepper', 1.2, 35],
    [9, 'moonmelon', 2.8, 55], [10, 'moonmelon', 1.4, 40],
    [12, 'sunbean', 2.8, 55], [13, 'dewberry', 3.2, 70], [14, 'pepper', 1.8, 45],
    [16, 'sunbean', 0.6, 30],
    [18, 'pepper', 2.8, 60], [19, 'moonmelon', 2.6, 65],
    [21, 'dewberry', 2.0, 50], [23, 'sunbean', 1.2, 40],
  ],
  // Mid-season harvest: ripe beds + picked-empty furrows (14, 17, 20).
  harvest: [
    [0, 'sunbean', 3.0, 70], [1, 'sunbean', 1.6, 45], [2, 'sunbean', 3.0, 65],
    [3, 'dewberry', 4.0, 85], [4, 'dewberry', 2.8, 40], [5, 'dewberry', 4.0, 60],
    [6, 'pepper', 3.4, 75], [7, 'pepper', 5.0, 65], [8, 'pepper', 5.0, 70],
    [9, 'moonmelon', 4.6, 90], [10, 'moonmelon', 7.0, 70], [11, 'moonmelon', 7.0, 75],
    [12, 'sunbean', 2.2, 30], [13, 'dewberry', 3.6, 95], [15, 'moonmelon', 5.8, 60],
    [16, 'sunbean', 1.0, 88], [18, 'pepper', 2.0, 70], [19, 'moonmelon', 6.4, 40],
    [21, 'dewberry', 4.0, 80], [22, 'pepper', 5.0, 55], [23, 'moonmelon', 1.4, 75],
  ],
  // Trader day: mid-growth everywhere, plot 9 left empty for the cart.
  market: [
    [0, 'sunbean', 1.6, 60], [1, 'sunbean', 2.2, 50], [2, 'sunbean', 0.4, 40],
    [3, 'dewberry', 2.8, 55], [4, 'dewberry', 1.0, 45], [5, 'dewberry', 3.6, 65],
    [6, 'pepper', 3.4, 70], [7, 'pepper', 1.2, 50], [8, 'pepper', 4.4, 60],
    [10, 'moonmelon', 4.6, 65], [11, 'moonmelon', 2.0, 55],
    [12, 'sunbean', 2.9, 45], [13, 'dewberry', 4.0, 80], [14, 'pepper', 5.0, 55],
    [15, 'moonmelon', 5.8, 70], [16, 'sunbean', 1.0, 50], [17, 'dewberry', 0.6, 40],
    [18, 'pepper', 2.0, 65], [19, 'moonmelon', 6.4, 75], [20, 'sunbean', 2.9, 60],
    [21, 'dewberry', 4.0, 70], [22, 'pepper', 5.0, 50], [23, 'moonmelon', 1.4, 55],
  ],
  // Late season: dense, lush, nearly everything mature, soil soaked.
  rain: [
    [0, 'sunbean', 3.0, 100], [1, 'sunbean', 2.9, 100], [2, 'sunbean', 3.0, 100],
    [3, 'dewberry', 4.0, 100], [4, 'dewberry', 3.6, 100], [5, 'dewberry', 4.0, 100],
    [6, 'pepper', 5.0, 100], [7, 'pepper', 4.4, 100], [8, 'pepper', 5.0, 100],
    [9, 'moonmelon', 6.4, 100], [10, 'moonmelon', 7.0, 100], [11, 'moonmelon', 7.0, 100],
    [12, 'sunbean', 3.0, 100], [13, 'dewberry', 4.0, 100], [14, 'pepper', 5.0, 100],
    [15, 'moonmelon', 5.8, 100], [16, 'sunbean', 2.2, 100], [17, 'dewberry', 4.0, 100],
    [18, 'pepper', 5.0, 100], [19, 'moonmelon', 7.0, 100], [20, 'sunbean', 3.0, 100],
    [21, 'dewberry', 4.0, 100], [22, 'pepper', 5.0, 100], [23, 'moonmelon', 6.4, 100],
  ],
};

export function shotState(name, seed = 1) {
  const state = stagedGarden(seed, PLANS[name] || PLANS.watering);
  const fx = { particles: [], texts: [] };
  const ui = { tool: 'water', hoverPlot: 1, selectedPlot: 1, shot: name };
  if (name === 'watering') {
    // Cover: mid-action watering on a WORKED spring garden, day 4.
    // The gardener waters plot 2 — the furrow right beside the path — so
    // the arc is short and lands on the plot it points at.
    state.day = 4;
    state.coins = 86;
    state.harvest = { sunbean: 3, dewberry: 1, pepper: 0, moonmelon: 0 };
    state.seeds = { sunbean: 6, dewberry: 4, pepper: 2, moonmelon: 1 };
    state.weather = 'sunny';
    state.forecast = ['sunny', 'cloudy', 'rain'];
    state.bees = 2;
    ui.tool = 'water';
    ui.hoverPlot = 2;
    // Droplets arc from the can's spout to the hovered plot's soil.
    const gp = gardenerPos(ui);
    const spout = { x: gp.x + gp.face * 49, y: gp.y - 27 };
    const r = plotRect(2);
    const target = { x: r.x + r.w / 2, y: r.y + r.h - 12 };
    const mx = (spout.x + target.x) / 2, my = Math.min(spout.y, target.y) - 34;
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      fx.particles.push({
        kind: 'drop',
        x: (1 - t) * (1 - t) * spout.x + 2 * (1 - t) * t * mx + t * t * target.x,
        y: (1 - t) * (1 - t) * spout.y + 2 * (1 - t) * t * my + t * t * target.y,
        born: 0, life: 3000,
      });
    }
    // "+moist" as a pill at the TOP of the plot (clear of the plant crown),
    // clamped inside the plot so it can never float onto the fence or a
    // neighbouring plant. The crop name is redundant here — the plot shows it.
    fx.texts.push({
      text: '+moist', x: target.x, y: r.y + 12, born: 0, life: 3000,
      clamp: { x: r.x, y: r.y + 2, w: r.w, h: 22 },
    });
  } else if (name === 'harvest') {
    // Harvest moment: ripe moonmelon + peppers glow, coin popups anchored
    // on the mature plots they pay for, day 12.
    state.day = 12;
    state.coins = 214;
    state.harvest = { sunbean: 9, dewberry: 6, pepper: 3, moonmelon: 1 };
    state.seeds = { sunbean: 3, dewberry: 2, pepper: 4, moonmelon: 2 };
    state.weather = 'sunny';
    state.forecast = ['sunny', 'sunny', 'cloudy'];
    state.bees = 5;
    ui.tool = 'harvest';
    ui.hoverPlot = 11;
    const r11 = plotRect(11); // mature moonmelon
    const r8 = plotRect(8); // mature pepper
    // Harvest sparkles scattered organically over the vine — never a rigid
    // grid of dots (a panel complaint about the old 5x2 lattice).
    const sparkJitter = [[6, 10], [30, 44], [52, 8], [76, 40], [96, 14], [18, 52], [44, 60], [70, 54], [92, 62], [34, 70]];
    for (let i = 0; i < sparkJitter.length; i++) {
      fx.particles.push({
        kind: 'spark',
        x: r11.x + sparkJitter[i][0],
        y: r11.y + sparkJitter[i][1],
        born: 0, life: 3000,
      });
    }
    // Coin popups: SHORT labels as gold pills, anchored in the free strip
    // between the ★ RIPE pill (ends plot-top +32) and the plant crown
    // (starts ~+50), clamped inside their own plots so they can never drift
    // onto the fence or a neighbouring plant. The crop is visible in the
    // plot itself, so the name is dropped from the label.
    fx.texts.push({
      text: '+55c', x: r11.x + r11.w / 2, y: r11.y + 43, born: 0, life: 3000,
      clamp: { x: r11.x, y: r11.y + 34, w: r11.w, h: 18 },
    });
    fx.texts.push({
      text: '+26c', x: r8.x + r8.w / 2, y: r8.y + 43, born: 0, life: 3000,
      clamp: { x: r8.x, y: r8.y + 34, w: r8.w, h: 18 },
    });
  } else if (name === 'market') {
    // Trader day: market stall + calendar prominent, day 18, trader present.
    state.day = 18;
    state.coins = 312;
    state.harvest = { sunbean: 14, dewberry: 11, pepper: 6, moonmelon: 3 };
    state.seeds = { sunbean: 8, dewberry: 5, pepper: 3, moonmelon: 2 };
    state.weather = 'cloudy';
    state.forecast = ['cloudy', 'rain', 'sunny'];
    // Bees helped MUST be monotone across the four days: 2 (day 4) → 5
    // (day 12) → 6 (day 18) → 7 (day 22). The old ×4 here regressed from ×5.
    state.bees = 6;
    state.trader = { crop: 'moonmelon', discount: 0.4, stock: 5, daysLeft: 2 };
    state.market = { sunbean: 1.12, dewberry: 0.9, pepper: 1.2, moonmelon: 1.05 };
    ui.tool = 'seed-moonmelon';
    // Hover a lower-row plot so the gardener stands on the LOWER path with
    // the seed pouch — a different spot from the watering (upper path) and
    // harvest (upper path, right bed) scenes, and clear of the trader cart
    // parked on plot 9 above.
    ui.hoverPlot = 20;
  } else if (name === 'rain') {
    // Rainy day: wet soil glistening, rain streaks, full lush garden, day 22.
    state.day = 22;
    state.coins = 368;
    state.harvest = { sunbean: 18, dewberry: 15, pepper: 9, moonmelon: 4 };
    state.seeds = { sunbean: 5, dewberry: 6, pepper: 2, moonmelon: 1 };
    state.weather = 'rain';
    state.forecast = ['rain', 'cloudy', 'sunny'];
    state.bees = 7;
    state.plots.forEach((p) => { if (p.crop) p.moisture = 100; });
    // Tool stays 'water' on the belt (the selected tool), but the gardener
    // holds an UMBRELLA in the rain — no can, no arc, no droplets: nobody
    // waters a garden that is already soaked. (heldItem() in render.js.)
    ui.tool = 'water';
    // Lower path, right bed — the fourth distinct gardener spot.
    ui.hoverPlot = 22;
    for (let i = 0; i < 8; i++) {
      fx.particles.push({ kind: 'leaf', x: 300 + i * 70, y: 220 + (i % 3) * 40, born: 0, life: 3000 });
    }
  } else {
    state.day = 4;
    state.weather = 'sunny';
  }
  // One journal line per scene — the old set repeated the same two lines
  // verbatim in every screenshot (a panel complaint); the bees line stays
  // because every scene's counter shows bees > 0.
  const journal2 = {
    watering: 'The soil drinks the morning water.',
    harvest: 'Moonmelons glow jade on the vine.',
    market: "Trader Bramble's cart rattles in.",
    rain: 'Rain drums on the beds — every plot is soaked.',
  };
  state.log = [
    `Day ${state.day}: Bees pollinated a bed — growth quickened.`,
    `Day ${state.day}: ${journal2[name] || 'The market pays well for Moonmelon today.'}`,
  ];
  return { state, ui, fx };
}
