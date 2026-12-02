// Mallowmere — screenshot runner (dev tool, not part of the game).
// Serves game/, opens each ?shot= scene in headless Chromium at 1280x720,
// waits for window.__shotReady, and writes screenshots/<name>.jpg.
// Usage: node tests/shoot.mjs  (from the repository root)
import { chromium } from '/home/hatch/workspace/tools/playwright-shot/node_modules/playwright-core/index.mjs';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const shots = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['serve.ts', '--port', '8091'], { cwd: ROOT, stdio: 'ignore' });
try {
  await sleep(1500);
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR', m.text().slice(0, 300)); });
  for (const shot of shots) {
    await page.goto(`http://localhost:8091/${shot.query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 15000 });
    await sleep(250);
    await page.screenshot({ path: `${ROOT}screenshots/${shot.name}`, type: 'jpeg', quality: 88 });
    console.log('shot', shot.name);
  }
  await browser.close();
  console.log('done');
} finally {
  server.kill();
}
