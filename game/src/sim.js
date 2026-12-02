// Mallowmere — autoplay bot used for the AI gameplay simulation (Fase 4).
// Policy: water every dry planted plot, harvest what's ripe, plant the best
// expected-value crop for the days left in the season, buy seeds as needed.
// Pure logic over state.js — no DOM — so Node can run hundreds of games.

import {
  CROPS, CROP_KEYS, SEASON_DAYS, GOAL_COINS, newGame,
  isMature, plant, water, harvestPlot, buySeeds, endDay, shovel, daysLeft,
} from './state.js';

function cropEV(state, key) {
  const crop = CROPS[key];
  const left = daysLeft(state);
  if (crop.days > left) return -1; // cannot ripen before the Frost Moon
  const inSeason = crop.seasons.includes(state.season) ? 1 : 0.5;
  const cycles = Math.floor(left / crop.days);
  const perCycle = (crop.sellPrice * state.market[key] - crop.seedCost) * (key === 'dewberry' ? 2.2 : 1);
  return (perCycle * cycles * inSeason) / crop.days;
}

export function botTurn(state) {
  // 1. Harvest ripe plots first (frees the bed and banks coins).
  for (let i = 0; i < state.plots.length; i++) {
    if (isMature(state.plots[i])) harvestPlot(state, i);
    else if (state.plots[i].wilted) shovel(state, i);
  }
  // 2. Water every planted plot below the moisture line.
  for (let i = 0; i < state.plots.length; i++) {
    const p = state.plots[i];
    if (p.crop && !p.wilted && p.moisture < 60) water(state, i);
  }
  // 3. Plant the best-EV crop on every empty plot, buying seeds as needed.
  const ranked = [...CROP_KEYS].sort((a, b) => cropEV(state, b) - cropEV(state, a));
  for (let i = 0; i < state.plots.length; i++) {
    const p = state.plots[i];
    if (p.crop) continue;
    for (const key of ranked) {
      if (cropEV(state, key) <= 0) continue;
      if ((state.seeds[key] ?? 0) <= 0) {
        const bought = buySeeds(state, key, 2);
        if (!bought.ok) continue;
      }
      if (plant(state, i, key).ok) break;
    }
  }
  return endDay(state);
}

export function simulate(seed) {
  const state = newGame(seed);
  let days = 0;
  while (state.phase === 'play' && days < SEASON_DAYS) {
    botTurn(state);
    days++;
  }
  return {
    seed,
    phase: state.phase,
    coins: state.coins,
    day: state.day,
    harvested: state.stats.harvested,
    planted: state.stats.planted,
    watered: state.stats.watered,
    earned: state.stats.earned,
    spent: state.stats.spent,
    bees: state.bees,
    goal: GOAL_COINS,
  };
}
