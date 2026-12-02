// Mallowmere — renderer / screenshot-scene tests (Node, no canvas needed:
// plotRect, gardenerPos and shotState are pure functions over state.js).
// These lock in the panel rework (slot 3, cycle 20261202-1528): the four
// dossier scenes must be genuinely different gardens, every popup must sit
// on the plot it pays for, the journal must never claim bees the counter
// does not show, and no OS emoji may appear in the renderer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plotRect, gardenerPos } from '../game/src/render.js';
import { shotState } from '../game/src/shots.js';
import { daysLeft, isMature, growingCount } from '../game/src/state.js';

test('daysLeft counts days after today: day 22 of 28 is 6, not 7', () => {
  const { state } = shotState('rain');
  assert.equal(state.day, 22);
  assert.equal(daysLeft(state), 6);
  const { state: w } = shotState('watering');
  assert.equal(w.day, 4);
  assert.equal(daysLeft(w), 24);
});

test('the four scenes are different gardens, not one frozen state', () => {
  const scenes = ['watering', 'harvest', 'market', 'rain'].map((n) => shotState(n).state);
  const counts = scenes.map((s) => growingCount(s));
  // Sparse spring start < mid-season < late-season lush.
  assert.ok(counts[0] < counts[1], `watering ${counts[0]} should be sparser than harvest ${counts[1]}`);
  assert.ok(counts[0] < counts[3], `watering ${counts[0]} should be sparser than rain ${counts[3]}`);
  assert.ok(counts[3] >= 20, `rain should be dense, got ${counts[3]}`);
  const days = scenes.map((s) => s.day);
  assert.deepEqual(days, [4, 12, 18, 22]);
  const weathers = scenes.map((s) => s.weather);
  assert.deepEqual(weathers, ['sunny', 'sunny', 'cloudy', 'rain']);
});

test('harvest popups sit on the mature plots they pay for', () => {
  const { state, fx } = shotState('harvest');
  const moon = fx.texts.find((t) => t.text.includes('Moonmelon'));
  const r11 = plotRect(11);
  assert.ok(moon, 'moonmelon popup exists');
  assert.ok(moon.x >= r11.x && moon.x <= r11.x + r11.w, 'popup x inside plot 11');
  assert.ok(moon.y >= r11.y && moon.y <= r11.y + r11.h, 'popup y inside plot 11');
  assert.equal(isMature(state.plots[11]), true, 'plot 11 moonmelon is actually mature');
  assert.equal(state.plots[11].crop, 'moonmelon');
  const pep = fx.texts.find((t) => t.text === '+26c');
  const r8 = plotRect(8);
  assert.ok(pep.x >= r8.x && pep.x <= r8.x + r8.w, 'pepper popup x inside plot 8');
  assert.equal(isMature(state.plots[8]), true, 'plot 8 pepper is actually mature');
  // Harvested furrows stay visibly empty.
  for (const empty of [14, 17, 20]) assert.equal(state.plots[empty].crop, null, `plot ${empty} is an empty furrow`);
});

test('watering droplets arc from the can spout to the hovered plot', () => {
  const { ui, fx } = shotState('watering');
  const gp = gardenerPos(ui);
  const drops = fx.particles.filter((p) => p.kind === 'drop');
  assert.ok(drops.length >= 10, 'a visible stream of droplets');
  // First drop leaves the spout, last drop lands on the hovered plot.
  const r = plotRect(ui.hoverPlot);
  const first = drops[0], last = drops[drops.length - 1];
  assert.ok(Math.abs(first.x - (gp.x + gp.face * 49)) < 2, 'stream starts at the spout');
  assert.ok(last.x >= r.x && last.x <= r.x + r.w, 'stream ends inside the hovered plot');
  assert.ok(last.y >= r.y && last.y <= r.y + r.h, 'stream lands on the hovered plot soil');
});

test('gardener faces the bed it waters and stands beside it', () => {
  // Bed 0 is the left column: the gardener faces left (-1).
  const left = gardenerPos({ hoverPlot: 1 });
  assert.equal(left.face, -1);
  // Bed 1 is the right column: faces right (+1).
  const right = gardenerPos({ hoverPlot: 11 });
  assert.equal(right.face, 1);
  // Row 0 beds stand higher than row 1 beds (bed 2 is row 1).
  const lower = gardenerPos({ hoverPlot: 15 });
  assert.ok(left.y < lower.y);
});

test('journal never claims bees the counter does not show', () => {
  for (const name of ['watering', 'harvest', 'market', 'rain']) {
    const { state } = shotState(name);
    const claimsBees = state.log.some((l) => l.includes('Bees pollinated'));
    if (claimsBees) assert.ok(state.bees > 0, `${name}: log claims bees but counter is ${state.bees}`);
  }
});

test('rain scene is soaked: every planted plot is wet', () => {
  const { state } = shotState('rain');
  for (const p of state.plots) if (p.crop) assert.equal(p.moisture, 100);
  assert.equal(state.weather, 'rain');
});

test('market scene parks the trader cart beside an empty furrow', () => {
  const { state } = shotState('market');
  assert.ok(state.trader, 'trader present');
  assert.equal(state.trader.crop, 'moonmelon');
  assert.equal(state.plots[9].crop, null, 'plot 9 empty so the cart covers no plant');
  assert.equal(state.weather, 'cloudy');
});

test('renderer uses no OS emoji — every icon is a drawn path', () => {
  const src = readFileSync(new URL('../game/src/render.js', import.meta.url), 'utf8');
  const osEmoji = ['💧', '🌱', '🫐', '🌶', '🍈', '🧺', '⛏', '🪙', '🌙', '☀', '☁', '🌧', '❄'];
  for (const e of osEmoji) assert.ok(!src.includes(e), `render.js must not contain OS emoji ${e}`);
});
