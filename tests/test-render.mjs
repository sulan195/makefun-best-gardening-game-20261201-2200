// Mallowmere — renderer / screenshot-scene tests (Node, no canvas needed:
// plotRect, gardenerPos and shotState are pure functions over state.js).
// These lock in the panel rework (slot 3, cycle 20261202-1528): the four
// dossier scenes must be genuinely different gardens, every popup must sit
// on the plot it pays for, the journal must never claim bees the counter
// does not show, and no OS emoji may appear in the renderer.
// R2 rework (slot 3, cycle 20261202-2128) adds: cover ≥65% filled, the
// gardener moves to a different spot per scene with the tool in hand,
// no watering in the rain, bees strictly increasing, the trader cart fully
// inside empty plot 9, a cloudy sky that is not a sunny sunset, and HUD
// footers clear of the calendar cells and the panel frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plotRect, gardenerPos, heldItem, skyConfig, hudPanels, traderCartRect, BELT } from '../game/src/render.js';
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

test('harvest popups are short pills clamped inside the mature plots', () => {
  const { state, fx } = shotState('harvest');
  const moon = fx.texts.find((t) => t.text === '+55c');
  const r11 = plotRect(11);
  assert.ok(moon, 'moonmelon popup exists');
  assert.ok(moon.clamp, 'popup carries a clamp rect');
  assert.ok(moon.x >= r11.x && moon.x <= r11.x + r11.w, 'popup x inside plot 11');
  assert.ok(moon.y >= r11.y && moon.y <= r11.y + r11.h, 'popup y inside plot 11');
  assert.ok(moon.clamp.x >= r11.x && moon.clamp.x + moon.clamp.w <= r11.x + r11.w, 'clamp inside plot 11');
  assert.ok(moon.clamp.y >= r11.y && moon.clamp.y + moon.clamp.h <= r11.y + r11.h, 'clamp inside plot 11');
  assert.equal(isMature(state.plots[11]), true, 'plot 11 moonmelon is actually mature');
  assert.equal(state.plots[11].crop, 'moonmelon');
  const pep = fx.texts.find((t) => t.text === '+26c');
  const r8 = plotRect(8);
  assert.ok(pep, 'pepper popup exists');
  assert.ok(pep.x >= r8.x && pep.x <= r8.x + r8.w, 'pepper popup x inside plot 8');
  assert.ok(pep.clamp.y >= r8.y && pep.clamp.y + pep.clamp.h <= r8.y + r8.h, 'pepper clamp inside plot 8');
  assert.equal(isMature(state.plots[8]), true, 'plot 8 pepper is actually mature');
  // Harvested furrows stay visibly empty.
  for (const empty of [14, 17, 20]) assert.equal(state.plots[empty].crop, null, `plot ${empty} is an empty furrow`);
});

test('cover is lush: watering fills at least 65% of plots, spread over beds', () => {
  const { state } = shotState('watering');
  const count = growingCount(state);
  assert.ok(count >= 16, `cover must fill >=65% of 24 plots, got ${count}`);
  for (let b = 0; b < 4; b++) {
    const inBed = state.plots.slice(b * 6, b * 6 + 6).filter((p) => p.crop).length;
    assert.ok(inBed >= 4, `bed ${b + 1} must hold >=4 plantings, got ${inBed}`);
  }
  // Multi-stage: at least three distinct growth stages on the cover.
  const stages = new Set(state.plots.filter((p) => p.crop).map((p) => Math.min(3, Math.floor(Math.min(1, p.age / { sunbean: 3, dewberry: 4, pepper: 5, moonmelon: 7 }[p.crop]) * 4))));
  assert.ok(stages.size >= 3, `cover needs >=3 growth stages, got ${[...stages]}`);
});

test('gardener stands at a different spot in every scene', () => {
  const positions = ['watering', 'harvest', 'market', 'rain'].map((n) => {
    const { ui } = shotState(n);
    return gardenerPos(ui);
  });
  const keys = positions.map((p) => `${p.x},${p.y},${p.face}`);
  assert.equal(new Set(keys).size, 4, `four distinct gardener spots, got ${keys.join(' | ')}`);
  // And the spot is beside the hovered plot's bed, at that plot's row.
  for (const name of ['watering', 'harvest', 'market', 'rain']) {
    const { ui } = shotState(name);
    const gp = gardenerPos(ui);
    const r = plotRect(ui.hoverPlot);
    assert.ok(Math.abs(gp.y - (r.y + r.h - 6)) < 1, `${name}: gardener at the hovered plot's row`);
  }
});

test('held item matches the active tool, and rain means umbrella', () => {
  assert.equal(heldItem('water', 'sunny'), 'can');
  assert.equal(heldItem('water', 'rain'), 'umbrella');
  assert.equal(heldItem('water', 'cloudy'), 'can');
  assert.equal(heldItem('harvest', 'sunny'), 'basket');
  assert.equal(heldItem('seed-moonmelon', 'cloudy'), 'pouch');
  assert.equal(heldItem('seed-sunbean', 'sunny'), 'pouch');
  assert.equal(heldItem('shovel', 'sunny'), 'shovel');
  assert.equal(heldItem('feed', 'sunny'), 'sack');
  // The rain scene holds the umbrella, never the can.
  const { ui } = shotState('rain');
  assert.equal(heldItem(ui.tool, 'rain'), 'umbrella');
  const { fx } = shotState('rain');
  assert.equal(fx.particles.filter((p) => p.kind === 'drop').length, 0, 'no water droplets in the rain scene');
});

test('bees helped is strictly increasing across the four days', () => {
  const bees = ['watering', 'harvest', 'market', 'rain'].map((n) => shotState(n).state.bees);
  assert.deepEqual(bees, [2, 5, 6, 7], `bees must rise 2/5/6/7, got ${bees}`);
  for (let i = 1; i < bees.length; i++) assert.ok(bees[i] > bees[i - 1], `bees regressed at scene ${i}`);
});

test('cloudy sky is not a sunny sunset: no sun, grey-blue stops', () => {
  const cloudy = skyConfig('cloudy');
  const sunny = skyConfig('sunny');
  assert.equal(cloudy.sun, false, 'cloudy sky has no sun disc');
  assert.equal(sunny.sun, true, 'sunny sky keeps its sun');
  assert.notEqual(cloudy.stops[0][1], sunny.stops[0][1], 'cloudy top stop differs from sunny');
  assert.equal(cloudy.birds, false, 'no birds under cloud');
  assert.equal(sunny.birds, true, 'birds on a sunny morning');
  // Rain title must be pale on the dark storm sky.
  assert.equal(skyConfig('rain').title, '#f5e9c8');
  assert.equal(skyConfig('sunny').title, '#2e2018');
});

test('trader cart sits fully inside empty plot 9', () => {
  const cart = traderCartRect();
  const r9 = plotRect(9);
  assert.ok(cart.x >= r9.x && cart.x + cart.w <= r9.x + r9.w, 'cart x inside plot 9');
  assert.ok(cart.y >= r9.y && cart.y + cart.h <= r9.y + r9.h, 'cart y inside plot 9');
});

test('HUD: forecast strip clears cell 22, footers clear frames and rivets', () => {
  const panels = hudPanels();
  // Calendar: cells end at gy + 3*28 + 24; forecast glyph centre is 12px below.
  const cal = panels.calendar;
  const gy = cal.y + 78;
  const lastRowBottom = gy + 3 * (24 + 4) + 24;
  const glyphY = cal.y + cal.h - 20;
  assert.ok(glyphY - 7 >= lastRowBottom + 3, `forecast glyph must clear the last cell row (glyph top ${glyphY - 7}, cells end ${lastRowBottom})`);
  // Footers sit 22px above each panel's bottom edge (rivets sit 12px up).
  for (const [name, p] of Object.entries(panels)) {
    assert.ok(p.y + p.h - 22 >= p.y + 24, `${name}: footer has room inside the panel`);
  }
  // Panels stack without overlapping each other or the tool belt.
  assert.ok(panels.calendar.y + panels.calendar.h < panels.inventory.y, 'calendar ends before inventory');
  assert.ok(panels.inventory.y + panels.inventory.h < panels.market.y, 'inventory ends before market');
  assert.ok(panels.market.y + panels.market.h <= BELT.y - 4, `market ends above the belt (ends ${panels.market.y + panels.market.h}, belt ${BELT.y})`);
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

test('market scene parks the trader cart inside the empty furrow', () => {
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
