// Mallowmere — live browser playtest (dev tool).
// Loads the real game (no ?shot=), plays with the exposed __game handle:
// plants, waters, ends days, harvests, and asserts the state moves.
import { chromium } from '/home/hatch/workspace/tools/playwright-shot/node_modules/playwright-core/index.mjs';
import { spawn } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

const server = spawn('node', ['serve.ts', '--port', '8092'], { cwd: ROOT, stdio: 'ignore' });
try {
  await sleep(1500);
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text().slice(0, 200)); });
  await page.goto('http://localhost:8092/', { waitUntil: 'load' });
  await sleep(800);

  const check = async (label, fn) => {
    const r = await page.evaluate(fn);
    console.log(`${r ? 'PASS' : 'FAIL'} ${label}`);
    if (!r) errors.push(label);
  };

  await check('game handle present', () => !!window.__game);
  await check('starts day 1 with 40c', () => window.__game.state.day === 1 && window.__game.state.coins === 40);
  // Plant a sunbean on plot 0 via the real tool path.
  await page.evaluate(() => { window.__game.ui.tool = 'seed-sunbean'; window.__game.useToolOnPlot(0); });
  await check('planting works (plot 0 = sunbean)', () => window.__game.state.plots[0].crop === 'sunbean');
  // Water it.
  await page.evaluate(() => { window.__game.ui.tool = 'water'; window.__game.useToolOnPlot(0); });
  await check('watering raises moisture', () => window.__game.state.plots[0].moisture >= 80);
  // Grow it to ripe over 3 days (keep it watered).
  for (let d = 0; d < 3; d++) {
    await page.evaluate(() => {
      const g = window.__game;
      g.ui.tool = 'water'; g.useToolOnPlot(0);
      g.state.plots[0].pest = false;
      g.doEndDay();
    });
    await sleep(120);
  }
  await check('sunbean ripe after 3 watered days', () => window.__game.state.plots[0].age >= 3);
  const coinsBefore = await page.evaluate(() => window.__game.state.coins);
  await page.evaluate(() => { window.__game.ui.tool = 'harvest'; window.__game.state.plots[0].pest = false; window.__game.useToolOnPlot(0); });
  const coinsAfter = await page.evaluate(() => window.__game.state.coins);
  console.log(`${coinsAfter > coinsBefore ? 'PASS' : 'FAIL'} harvest banks coins (${coinsBefore}c -> ${coinsAfter}c)`);
  if (!(coinsAfter > coinsBefore)) errors.push('harvest banks coins');
  await check('plot cleared after harvest', () => window.__game.state.plots[0].crop === null);
  // Real mouse click on a plot: click Sunbean Seed tool then plot 1.
  const rect1 = await page.evaluate(() => { const r = window.__game.plotRect(1); return r; });
  await page.mouse.click(210, 678); // Sunbean Seed belt button
  await sleep(100);
  await page.mouse.click(rect1.x + rect1.w / 2, rect1.y + rect1.h / 2);
  await sleep(100);
  await check('mouse click plants (plot 1)', () => window.__game.state.plots[1].crop === 'sunbean');
  // Keyboard: Space ends the day.
  const dayBefore = await page.evaluate(() => window.__game.state.day);
  await page.keyboard.press('Space');
  await sleep(150);
  const dayAfter = await page.evaluate(() => window.__game.state.day);
  console.log(`${dayAfter === dayBefore + 1 ? 'PASS' : 'FAIL'} Space ends the day`);
  if (dayAfter !== dayBefore + 1) errors.push('Space ends the day');
  // Fast-forward to the season end: 24 more days via the bot-free path.
  await page.evaluate(() => {
    const g = window.__game;
    while (g.state.phase === 'play') { g.state.plots.forEach((p) => { p.pest = false; }); g.doEndDay(); }
  });
  await sleep(300);
  await check('season ends won or lost by day 28', () => ['won', 'lost'].includes(window.__game.state.phase));
  console.log('final phase:', await page.evaluate(() => window.__game.state.phase),
    'coins:', await page.evaluate(() => window.__game.state.coins));
  await browser.close();
} finally {
  server.kill();
}
console.log(errors.length === 0 ? 'PLAYTEST CLEAN — 0 errors' : `PLAYTEST ERRORS:\n${errors.join('\n')}`);
process.exit(errors.length === 0 ? 0 : 1);
