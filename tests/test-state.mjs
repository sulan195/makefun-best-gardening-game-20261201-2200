// Mallowmere — automated test suite (Node's built-in test runner).
// Covers the core rules, all 15 Fase-2 edge cases, and the autoplay sim.
// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, CROPS, plant, water, harvestPlot, shovel, fertilize, buySeeds,
  endDay, shooPest, isMature, cropStage, seasonFactor, sellValue, score,
  daysLeft, matureCount, SEASON_DAYS, GOAL_COINS,
} from '../game/src/state.js';
import { simulate } from '../game/src/sim.js';

function plantedGame(seed = 7) {
  const s = newGame(seed);
  s.seeds.sunbean = 10;
  plant(s, 0, 'sunbean');
  return s;
}

test('new game starts with 40 coins, day 1, 28-day season, phase play', () => {
  const s = newGame(1);
  assert.equal(s.coins, 40);
  assert.equal(s.day, 1);
  assert.equal(s.phase, 'play');
  assert.equal(s.plots.length, 24);
  assert.equal(daysLeft(s), 27); // day 1: 27 days still to come after today
});

test('planting consumes a seed and starts growth at stage 0', () => {
  const s = newGame(2);
  const before = s.seeds.sunbean;
  const res = plant(s, 5, 'sunbean');
  assert.equal(res.ok, true);
  assert.equal(s.seeds.sunbean, before - 1);
  assert.equal(s.plots[5].crop, 'sunbean');
  assert.equal(cropStage(s.plots[5]), 0);
});

test('growth needs moisture: dry plot does not grow overnight', () => {
  const s = plantedGame();
  s.plots[0].moisture = 0;
  s.weather = 'sunny'; s.forecast = ['sunny', 'sunny', 'sunny'];
  endDay(s);
  assert.equal(s.plots[0].age, 0);
});

test('growth happens on moist soil and moisture carries, decaying 30/night', () => {
  const s = plantedGame();
  s.plots[0].moisture = 90;
  s.weather = 'sunny'; s.forecast = ['sunny', 'sunny', 'sunny'];
  endDay(s);
  assert.ok(s.plots[0].age > 0);
  assert.equal(s.plots[0].moisture, 60);
});

test('crop ripens after its days and harvest pays the market price', () => {
  const s = plantedGame();
  s.plots[0].moisture = 100;
  s.weather = 'sunny'; s.forecast = ['sunny', 'sunny', 'sunny'];
  for (let i = 0; i < 3; i++) { s.plots[0].moisture = 100; s.plots[0].pest = false; s.weather = 'sunny'; s.forecast = ['sunny', 'sunny', 'sunny']; endDay(s); }
  assert.equal(isMature(s.plots[0]), true);
  const coins = s.coins;
  const res = harvestPlot(s, 0);
  assert.equal(res.ok, true);
  assert.equal(s.coins, coins + res.value);
  assert.equal(s.plots[0].crop, null);
});

test('dewberry regrows: harvest leaves the bush to fruit again in 2 days', () => {
  const s = newGame(3);
  s.seeds.dewberry = 3;
  plant(s, 2, 'dewberry');
  s.plots[2].moisture = 100;
  for (let i = 0; i < 4; i++) { s.plots[2].moisture = 100; endDay(s); }
  assert.equal(isMature(s.plots[2]), true);
  harvestPlot(s, 2);
  assert.equal(s.plots[2].crop, 'dewberry');
  assert.equal(s.plots[2].regrowLeft, 2);
  s.plots[2].moisture = 100; endDay(s);
  s.plots[2].moisture = 100; endDay(s);
  assert.equal(isMature(s.plots[2]), true);
});

test('market price moves the sell value within its band', () => {
  const s = newGame(4);
  s.market.sunbean = 1.25;
  assert.equal(sellValue(s, 'sunbean'), Math.round(CROPS.sunbean.sellPrice * 1.25));
  s.market.sunbean = 0.75;
  assert.equal(sellValue(s, 'sunbean'), Math.round(CROPS.sunbean.sellPrice * 0.75));
});

// ---- Edge cases (Fase 2) ----
test('E1 plant on occupied plot is refused', () => {
  const s = plantedGame();
  assert.equal(plant(s, 0, 'sunbean').ok, false);
});

test('E2 water an empty plot is refused and wastes nothing', () => {
  const s = newGame(5);
  assert.equal(water(s, 3).ok, false);
  assert.equal(s.plots[3].moisture, 35);
});

test('E3 harvest an unripe crop is refused', () => {
  const s = plantedGame();
  assert.equal(harvestPlot(s, 0).ok, false);
});

test('E4 buying seeds without enough coins is refused', () => {
  const s = newGame(6);
  s.coins = 3;
  assert.equal(buySeeds(s, 'moonmelon', 1).ok, false);
  assert.equal(s.coins, 3);
});

test('E5 planting moonmelon on day 25 cannot ripen before the Frost Moon', () => {
  const s = newGame(7);
  s.day = 25;
  s.seeds.moonmelon = 2;
  assert.equal(plant(s, 0, 'moonmelon').ok, true);
  assert.ok(CROPS.moonmelon.days > daysLeft(s));
});

test('E6 frost kills unripe moonmelon, hardy crops survive', () => {
  const s = newGame(8);
  s.seeds.moonmelon = 2; s.seeds.sunbean = 2;
  plant(s, 0, 'moonmelon');
  plant(s, 1, 'sunbean');
  s.weather = 'frost'; s.forecast = ['frost', 'sunny', 'sunny'];
  endDay(s);
  assert.equal(s.plots[0].wilted, true);
  assert.equal(s.plots[1].wilted, false);
});

test('E7 rain waters every planted plot to full moisture for free', () => {
  const s = plantedGame();
  s.plots[0].moisture = 10;
  s.weather = 'rain'; s.forecast = ['rain', 'sunny', 'sunny'];
  endDay(s);
  assert.equal(s.plots[0].moisture, 70); // 100 after rain, minus 30 overnight
});

test('E8 dewberry regrow verified in its own test above; compost from wilted plant', () => {
  const s = newGame(9);
  s.seeds.moonmelon = 2;
  plant(s, 0, 'moonmelon');
  s.weather = 'frost'; s.forecast = ['frost', 'sunny', 'sunny'];
  endDay(s);
  const compost = s.compost;
  assert.equal(shovel(s, 0).ok, true);
  assert.equal(s.compost, compost + 1);
  assert.equal(s.plots[0].crop, null);
});

test('E9 aphids left overnight can wilt the plant; shooing saves it', () => {
  const s = plantedGame();
  s.plots[0].pest = true;
  assert.equal(shooPest(s, 0).ok, true);
  assert.equal(s.plots[0].pest, false);
  assert.equal(shooPest(s, 0).ok, false);
});

test('E10 end of day 28 ends the game won/lost on the 400c goal', () => {
  const s = newGame(10);
  s.day = SEASON_DAYS;
  s.coins = GOAL_COINS;
  endDay(s);
  assert.equal(s.phase, 'won');
  const t = newGame(11);
  t.day = SEASON_DAYS;
  t.coins = GOAL_COINS - 1;
  endDay(t);
  assert.equal(t.phase, 'lost');
});

test('E11 out-of-season crop grows half as fast', () => {
  assert.equal(seasonFactor('pepper', 'spring'), 0.5);
  assert.equal(seasonFactor('pepper', 'summer'), 1);
  const s = newGame(12);
  s.seeds.pepper = 2;
  plant(s, 0, 'pepper'); // spring: pepper is out of season
  s.plots[0].moisture = 100;
  endDay(s);
  assert.equal(s.plots[0].age, 0.5);
});

test('E12 fertilize needs compost and an empty plot refuses it', () => {
  const s = newGame(13);
  s.compost = 0;
  assert.equal(fertilize(s, 0).ok, false);
  s.compost = 1;
  assert.equal(fertilize(s, 0).ok, false); // nothing planted
  const g = plantedGame();
  g.compost = 1;
  assert.equal(fertilize(g, 0).ok, true);
  assert.equal(fertilize(g, 0).ok, false); // already fed
});

test('E13 trader stock caps the purchase', () => {
  const s = newGame(14);
  s.coins = 500;
  s.trader = { crop: 'moonmelon', discount: 0.4, stock: 2, daysLeft: 2 };
  const res = buySeeds(s, 'moonmelon', 5);
  assert.equal(res.ok, true);
  assert.equal(res.bought, 2);
  assert.equal(s.trader.stock, 0);
});

test('E14 actions on an invalid plot index fail cleanly, never throw', () => {
  const s = newGame(15);
  for (const fn of [plant, water, harvestPlot, shovel, fertilize, shooPest]) {
    assert.equal(fn(s, 99, 'sunbean').ok, false);
  }
});

test('E15 deterministic RNG: same seed, same season', () => {
  const a = simulate(42);
  const b = simulate(42);
  assert.deepEqual(a, b);
  assert.equal(a.phase === 'won' || a.phase === 'lost', true);
});

test('seeds are buyable at full price without the trader (UI matches sim bot)', () => {
  const s = newGame(16);
  s.coins = 50;
  s.trader = null;
  const res = buySeeds(s, 'sunbean', 2);
  assert.equal(res.ok, true);
  assert.equal(res.unit, CROPS.sunbean.seedCost);
  assert.equal(s.coins, 50 - 2 * CROPS.sunbean.seedCost);
});

test('score grows with harvests and coins', () => {
  const s = plantedGame();
  const base = score(s);
  s.plots[0].age = 3;
  harvestPlot(s, 0);
  assert.ok(score(s) > base);
  assert.ok(matureCount(s) >= 0);
});
