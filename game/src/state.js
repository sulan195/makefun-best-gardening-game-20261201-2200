// Mallowmere — pure game state & rules (no DOM). Importable from Node for
// tests and the autoplay simulation, and from the browser game loop.
// Every number below is a gameplay decision, not a placeholder.

export const SEASON_DAYS = 28;
export const GOAL_COINS = 400;
export const BED_COUNT = 4;
export const PLOTS_PER_BED = 6;
export const PLOT_COUNT = BED_COUNT * PLOTS_PER_BED;

// Crop catalogue: each crop is a bet on time, water and season.
export const CROPS = {
  sunbean: {
    key: 'sunbean', name: 'Sunbean', days: 3, seedCost: 4, sellPrice: 9,
    seasons: ['spring', 'summer'], waterNeed: 20, frostHardy: true, regrowDays: 0,
    sprout: '#7fae4c', leaf: '#4d7a2e', fruit: '#f2c230', fruitName: 'golden pods',
  },
  dewberry: {
    key: 'dewberry', name: 'Dewberry', days: 4, seedCost: 8, sellPrice: 7,
    seasons: ['spring', 'summer', 'autumn'], waterNeed: 25, frostHardy: true, regrowDays: 2,
    sprout: '#6fae7a', leaf: '#2e6b45', fruit: '#7a3fa0', fruitName: 'violet berries',
  },
  pepper: {
    key: 'pepper', name: 'Ember Pepper', days: 5, seedCost: 12, sellPrice: 26,
    seasons: ['summer', 'autumn'], waterNeed: 40, frostHardy: true, regrowDays: 0,
    sprout: '#5da24a', leaf: '#2f5d23', fruit: '#d84a1e', fruitName: 'ember pods',
  },
  moonmelon: {
    key: 'moonmelon', name: 'Moonmelon', days: 7, seedCost: 20, sellPrice: 55,
    seasons: ['autumn'], waterNeed: 30, frostHardy: false, regrowDays: 0,
    sprout: '#8ab06a', leaf: '#3d6b2f', fruit: '#b8d97a', fruitName: 'pale melons',
  },
};

export const CROP_KEYS = Object.keys(CROPS);

// No emoji icons here: weather is drawn with canvas paths (weatherGlyph
// in render.js), never with OS emoji characters.
export const WEATHERS = {
  sunny: { label: 'Sunny', water: 0 },
  cloudy: { label: 'Cloudy', water: 0 },
  rain: { label: 'Rain', water: 100 },
  frost: { label: 'Frost night', water: 0 },
};

// Deterministic RNG so simulations and screenshots reproduce exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function emptyPlot() {
  return { crop: null, age: 0, moisture: 35, fertilized: false, pest: false, wilted: false, regrowLeft: 0 };
}

export function newGame(seed = 20261202) {
  const rng = mulberry32(seed);
  const plots = Array.from({ length: PLOT_COUNT }, () => emptyPlot());
  const state = {
    seed, day: 1, season: 'spring', coins: 40,
    seeds: { sunbean: 4, dewberry: 2, pepper: 0, moonmelon: 0 },
    harvest: { sunbean: 0, dewberry: 0, pepper: 0, moonmelon: 0 },
    plots, compost: 1, fertilizerUsed: 0,
    weather: 'sunny', forecast: [],
    market: { sunbean: 1.0, dewberry: 1.0, pepper: 1.0, moonmelon: 1.0 },
    trader: null, // { crop, discount, daysLeft } when the wandering trader visits
    bees: 0, phase: 'play', // play | won | lost
    stats: { planted: 0, watered: 0, harvested: 0, earned: 0, spent: 0, daysPlayed: 0 },
    log: [],
    rngState: seed,
  };
  state._rng = rng;
  rollForecast(state);
  return state;
}

function rollForecast(state) {
  const rng = state._rng;
  state.forecast = [];
  for (let i = 0; i < 3; i++) {
    const r = rng();
    // Frost only ever threatens late in the season; rain is common mid-season.
    let w = 'sunny';
    if (state.day + i >= 24 && r < 0.22) w = 'frost';
    else if (r < 0.30) w = 'rain';
    else if (r < 0.55) w = 'cloudy';
    state.forecast.push(w);
  }
  state.weather = state.forecast[0];
}

export function cropStage(plot) {
  if (!plot.crop) return -1;
  if (plot.wilted) return 4; // wilted
  const crop = CROPS[plot.crop];
  const frac = Math.min(1, plot.age / crop.days);
  return Math.min(3, Math.floor(frac * 4));
}

export function isMature(plot) {
  return !!plot.crop && !plot.wilted && plot.age >= CROPS[plot.crop].days;
}

export function seasonFactor(cropKey, season) {
  return CROPS[cropKey].seasons.includes(season) ? 1 : 0.5;
}

export function sellValue(state, cropKey) {
  return Math.max(1, Math.round(CROPS[cropKey].sellPrice * state.market[cropKey]));
}

function note(state, text) {
  state.log.unshift(`Day ${state.day}: ${text}`);
  if (state.log.length > 12) state.log.length = 12;
}

// ---- Player actions: every one returns { ok, reason? } and never throws ----

export function plant(state, plotIdx, cropKey) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (plot.crop) return { ok: false, reason: 'plot already planted' };
  if (!CROPS[cropKey]) return { ok: false, reason: 'unknown crop' };
  if ((state.seeds[cropKey] ?? 0) <= 0) return { ok: false, reason: `no ${CROPS[cropKey].name} seeds` };
  if (!CROPS[cropKey].seasons.includes(state.season)) {
    note(state, `${CROPS[cropKey].name} is out of season — it will grow half as fast.`);
  }
  state.seeds[cropKey]--;
  state.plots[plotIdx] = { ...emptyPlot(), crop: cropKey, age: 0, moisture: plot.moisture, fertilized: false };
  state.stats.planted++;
  return { ok: true };
}

export function water(state, plotIdx) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (!plot.crop) return { ok: false, reason: 'nothing planted to water' };
  if (plot.wilted) return { ok: false, reason: 'wilted — clear it with the shovel' };
  plot.moisture = Math.min(100, plot.moisture + 45);
  state.stats.watered++;
  return { ok: true };
}

export function harvestPlot(state, plotIdx) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (!plot.crop) return { ok: false, reason: 'nothing to harvest' };
  if (!isMature(plot)) return { ok: false, reason: `${CROPS[plot.crop].name} is not ripe yet` };
  const crop = CROPS[plot.crop];
  const value = sellValue(state, plot.crop);
  state.harvest[plot.crop]++;
  state.coins += value;
  state.stats.harvested++;
  state.stats.earned += value;
  if (crop.regrowDays > 0) {
    // Dewberry bushes fruit again: no new seed needed, just two days of care.
    plot.age = 0; plot.regrowLeft = crop.regrowDays; plot.fertilized = false;
    note(state, `Dewberry picked (+${value}c) — the bush will fruit again in ${crop.regrowDays} days.`);
  } else {
    state.plots[plotIdx] = { ...emptyPlot(), moisture: plot.moisture };
    note(state, `${crop.name} harvested for ${value}c.`);
  }
  return { ok: true, value };
}

export function shovel(state, plotIdx) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (!plot.wilted) return { ok: false, reason: 'only wilted plants can be cleared' };
  state.plots[plotIdx] = { ...emptyPlot(), moisture: plot.moisture };
  state.compost++;
  note(state, 'Wilted plant composted (+1 compost).');
  return { ok: true };
}

export function fertilize(state, plotIdx) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (!plot.crop) return { ok: false, reason: 'nothing planted to feed' };
  if (plot.wilted) return { ok: false, reason: 'wilted — clear it first' };
  if (plot.fertilized) return { ok: false, reason: 'already fed this planting' };
  if (state.compost <= 0) return { ok: false, reason: 'no compost — clear a wilted plant first' };
  state.compost--;
  plot.fertilized = true;
  state.fertilizerUsed++;
  return { ok: true };
}

export function buySeeds(state, cropKey, qty = 1) {
  const crop = CROPS[cropKey];
  if (!crop) return { ok: false, reason: 'unknown crop' };
  if (qty < 1) return { ok: false, reason: 'quantity must be at least 1' };
  let unit = crop.seedCost;
  let fromTrader = false;
  if (state.trader && state.trader.crop === cropKey) {
    unit = Math.max(1, Math.round(crop.seedCost * (1 - state.trader.discount)));
    fromTrader = true;
  }
  const stock = state.trader && state.trader.crop === cropKey ? state.trader.stock : Infinity;
  const take = Math.min(qty, stock);
  if (take < 1) return { ok: false, reason: 'trader is out of stock' };
  const cost = unit * take;
  if (state.coins < cost) return { ok: false, reason: `need ${cost}c, have ${state.coins}c` };
  state.coins -= cost;
  state.seeds[cropKey] = (state.seeds[cropKey] ?? 0) + take;
  state.stats.spent += cost;
  if (fromTrader) state.trader.stock -= take;
  return { ok: true, bought: take, cost, unit };
}

// ---- Day cycle ----

export function endDay(state) {
  if (state.phase !== 'play') return { ok: false, reason: `game already ${state.phase}` };
  const rng = state._rng;
  const weather = state.weather;
  const frostTonight = weather === 'frost';

  for (const plot of state.plots) {
    if (!plot.crop || plot.wilted) continue;
    // Rain waters every bed for free; moisture carries between days.
    if (weather === 'rain') plot.moisture = 100;
    const crop = CROPS[plot.crop];
    if (frostTonight && !crop.frostHardy && !isMature(plot)) {
      plot.wilted = true;
      note(state, `Frost killed the ${crop.name}!`);
      continue;
    }
    if (plot.moisture > 0) {
      let growth = 1 * seasonFactor(plot.crop, state.season);
      if (plot.fertilized) growth *= 1.5;
      if (plot.pest) growth *= 0.5;
      if (plot.regrowLeft > 0) {
        plot.regrowLeft--;
        if (plot.regrowLeft === 0) plot.age = crop.days; // regrown fruit is ripe
      } else {
        plot.age = Math.min(crop.days, plot.age + growth);
      }
    }
    // Aphids left alone for a night wilt the plant.
    if (plot.pest && rng() < 0.5) {
      plot.wilted = true;
      note(state, `Aphids killed the ${crop.name} — shovel it for compost.`);
    }
    plot.moisture = Math.max(0, plot.moisture - 30);
    plot.pest = false; // pests are a one-day event; a new one may arrive tomorrow
  }

  // Bees: pollination boosts a random growing, watered plot.
  if (rng() < 0.45) {
    const growing = state.plots.filter((p) => p.crop && !p.wilted && !isMature(p) && p.moisture > 0);
    if (growing.length > 0) {
      const pick = growing[Math.floor(rng() * growing.length)];
      pick.age = Math.min(CROPS[pick.crop].days, pick.age + 0.5);
      state.bees++;
      note(state, 'Bees pollinated a bed — growth quickened.');
    }
  }
  // Aphids arrive on a random bed.
  if (rng() < 0.3) {
    const growing = state.plots.filter((p) => p.crop && !p.wilted);
    if (growing.length > 0) {
      growing[Math.floor(rng() * growing.length)].pest = true;
      note(state, 'Aphids on a bed! Click the plant to shoo them before nightfall.');
    }
  }
  // The wandering seed trader visits some days with one crop on offer.
  if (!state.trader && rng() < 0.35) {
    const keys = CROP_KEYS.filter((k) => CROPS[k].seedCost > state.coins * 0.2 || true);
    const crop = keys[Math.floor(rng() * keys.length)];
    state.trader = { crop, discount: 0.4, stock: 5, daysLeft: 2 };
    note(state, `Trader Bramble is here: ${CROPS[crop].name} seeds 40% off (5 left, 2 days).`);
  } else if (state.trader) {
    state.trader.daysLeft--;
    if (state.trader.daysLeft <= 0 || state.trader.stock <= 0) {
      note(state, 'Trader Bramble moved on.');
      state.trader = null;
    }
  }

  // Market drift: each crop's price wanders ±20% a day, mean-reverting.
  for (const key of CROP_KEYS) {
    const drift = (rng() - 0.5) * 0.4;
    state.market[key] = Math.min(1.25, Math.max(0.75, state.market[key] * (1 + drift) + (1 - state.market[key]) * 0.1));
  }

  state.day++;
  state.stats.daysPlayed++;
  state._rng = rng;
  rollForecast(state);

  if (state.day > SEASON_DAYS) {
    state.phase = state.coins >= GOAL_COINS ? 'won' : 'lost';
    note(state, state.phase === 'won'
      ? `The Frost Moon came — and the garden earned ${state.coins}c. A season well grown!`
      : `The Frost Moon came with only ${state.coins}c of ${GOAL_COINS}c. The garden sleeps.`);
  }
  return { ok: true, weather, frostTonight };
}

export function shooPest(state, plotIdx) {
  const plot = state.plots[plotIdx];
  if (!plot) return { ok: false, reason: 'no such plot' };
  if (!plot.pest) return { ok: false, reason: 'no aphids here' };
  plot.pest = false;
  return { ok: true };
}

export function score(state) {
  const harvestValue = CROP_KEYS.reduce((s, k) => s + state.harvest[k] * CROPS[k].sellPrice, 0);
  return state.coins + harvestValue + state.stats.harvested * 2;
}

export function daysLeft(state) {
  // Days still to come after today: on Day 22 of 28 the Frost Moon is
  // 6 days away (days 23–28), not 7.
  return Math.max(0, SEASON_DAYS - state.day);
}

export function matureCount(state) {
  return state.plots.filter(isMature).length;
}

export function growingCount(state) {
  return state.plots.filter((p) => p.crop && !p.wilted).length;
}
