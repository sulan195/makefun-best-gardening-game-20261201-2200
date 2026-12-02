// Mallowmere — deterministic screenshot scenes (?shot=<name>&seed=1).
// Each scene builds a fixed garden state so the four dossier screenshots are
// real renders of the game's own code, reproducible from the seed.

import { newGame, plant, water, CROPS } from './state.js';

// Plant a bed with crops at every stage of growth, deterministically.
function stagedGarden(seed) {
  const state = newGame(seed);
  const plan = [
    // [plot, crop, ageDays, moisture]
    [0, 'sunbean', 0.4, 80], [1, 'sunbean', 1.6, 45], [2, 'sunbean', 3.0, 70],
    [3, 'dewberry', 1.0, 60], [4, 'dewberry', 2.8, 40], [5, 'dewberry', 4.0, 85],
    [6, 'pepper', 1.2, 50], [7, 'pepper', 3.4, 75], [8, 'pepper', 5.0, 65],
    [9, 'moonmelon', 2.0, 55], [10, 'moonmelon', 4.6, 90], [11, 'moonmelon', 7.0, 70],
    [12, 'sunbean', 2.2, 30], [13, 'dewberry', 3.6, 95], [14, 'pepper', 4.4, 45],
    [15, 'moonmelon', 5.8, 60], [16, 'sunbean', 1.0, 88], [17, 'dewberry', 0.6, 50],
    [18, 'pepper', 2.0, 70], [19, 'moonmelon', 6.4, 40], [20, 'sunbean', 2.9, 65],
    [21, 'dewberry', 4.0, 80], [22, 'pepper', 5.0, 55], [23, 'moonmelon', 1.4, 75],
  ];
  for (const [idx, crop, age, moisture] of plan) {
    state.seeds[crop] = (state.seeds[crop] ?? 0) + 1;
    plant(state, idx, crop);
    state.plots[idx].age = age;
    state.plots[idx].moisture = moisture;
  }
  return state;
}

export function shotState(name, seed = 1) {
  const state = stagedGarden(seed);
  const fx = { particles: [], texts: [] };
  const ui = { tool: 'water', hoverPlot: 1, selectedPlot: 1, shot: name };
  if (name === 'watering') {
    // Cover: mid-action watering, can in hand, droplets flying, day 4.
    state.day = 4;
    state.coins = 86;
    state.harvest = { sunbean: 3, dewberry: 1, pepper: 0, moonmelon: 0 };
    state.seeds = { sunbean: 6, dewberry: 4, pepper: 2, moonmelon: 1 };
    state.weather = 'sunny';
    state.forecast = ['sunny', 'cloudy', 'rain'];
    ui.tool = 'water';
    ui.hoverPlot = 1;
    for (let i = 0; i < 14; i++) {
      fx.particles.push({ kind: 'drop', x: 330 + i * 9, y: 300 + (i % 3) * 12, born: 0, life: 3000 });
    }
    fx.texts.push({ text: '+moist', x: 330, y: 380, born: 0, life: 3000 });
  } else if (name === 'harvest') {
    // Harvest moment: ripe moonmelon + peppers glow, coin popups, day 12.
    state.day = 12;
    state.coins = 214;
    state.harvest = { sunbean: 9, dewberry: 6, pepper: 3, moonmelon: 1 };
    state.seeds = { sunbean: 3, dewberry: 2, pepper: 4, moonmelon: 2 };
    state.weather = 'sunny';
    state.forecast = ['sunny', 'sunny', 'cloudy'];
    ui.tool = 'harvest';
    ui.hoverPlot = 11;
    for (let i = 0; i < 10; i++) {
      fx.particles.push({ kind: 'spark', x: 620 + (i % 5) * 22, y: 300 + Math.floor(i / 5) * 26, born: 0, life: 3000 });
    }
    fx.texts.push({ text: '+55c Moonmelon!', x: 640, y: 300, born: 0, life: 3000 });
    fx.texts.push({ text: '+26c', x: 430, y: 420, born: 0, life: 3000 });
  } else if (name === 'market') {
    // Trader day: market stall + calendar prominent, day 18, trader present.
    state.day = 18;
    state.coins = 312;
    state.harvest = { sunbean: 14, dewberry: 11, pepper: 6, moonmelon: 3 };
    state.seeds = { sunbean: 8, dewberry: 5, pepper: 3, moonmelon: 2 };
    state.weather = 'cloudy';
    state.forecast = ['cloudy', 'rain', 'sunny'];
    state.trader = { crop: 'moonmelon', discount: 0.4, stock: 5, daysLeft: 2 };
    state.market = { sunbean: 1.12, dewberry: 0.9, pepper: 1.2, moonmelon: 1.05 };
    ui.tool = 'seed-moonmelon';
    ui.hoverPlot = 15;
  } else if (name === 'rain') {
    // Rainy day: wet soil glistening, rain streaks, full lush garden, day 22.
    state.day = 22;
    state.coins = 368;
    state.harvest = { sunbean: 18, dewberry: 15, pepper: 9, moonmelon: 4 };
    state.seeds = { sunbean: 5, dewberry: 6, pepper: 2, moonmelon: 1 };
    state.weather = 'rain';
    state.forecast = ['rain', 'cloudy', 'sunny'];
    state.plots.forEach((p) => { if (p.crop) p.moisture = 100; });
    ui.tool = 'water';
    ui.hoverPlot = 10;
    for (let i = 0; i < 8; i++) {
      fx.particles.push({ kind: 'leaf', x: 300 + i * 70, y: 220 + (i % 3) * 40, born: 0, life: 3000 });
    }
  } else {
    state.day = 4;
    state.weather = 'sunny';
  }
  state.log = [
    `Day ${state.day}: Bees pollinated a bed — growth quickened.`,
    `Day ${state.day}: The market pays well for ${CROPS.moonmelon.name} today.`,
  ];
  return { state, ui, fx };
}
