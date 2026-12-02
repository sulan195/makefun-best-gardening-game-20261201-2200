// Mallowmere — a best-gardening-game-20261201-2200 entry (Node 22, stdlib only).
// The program hands the game in: it copies this repository's game/ and
// screenshots/ to /output and writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library. The game itself is plain
// static files a desktop browser loads offline (game/index.html and its ES
// modules, no library, no network request).
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countTree(dir) {
  let entries = 0;
  let bytes = 0;
  let longestPath = '';
  const stack = [dir];
  while (stack.length > 0) {
    const d = stack.pop();
    for (const e of readdirSync(d, { withFileTypes: true })) {
      entries++;
      const p = join(d, e.name);
      const rel = p.slice(dir.length + 1);
      if (rel.length > longestPath.length) longestPath = rel;
      const st = lstatSync(p);
      if (st.isDirectory()) stack.push(p);
      else if (st.isFile()) bytes += st.size;
      else throw new Error(`game/${rel} is not a plain file`);
    }
  }
  return { entries, bytes, longestPath };
}

function preflight() {
  const problems = [];
  if (!existsSync(join(here, 'game', 'index.html'))) problems.push('game/index.html is missing');
  const tree = countTree(join(here, 'game'));
  if (tree.entries > caps.game_max_files) problems.push(`game/ has ${tree.entries} entries (max ${caps.game_max_files})`);
  if (tree.bytes > caps.game_max_bytes) problems.push(`game/ is ${tree.bytes} bytes (max ${caps.game_max_bytes})`);
  if (Buffer.byteLength(tree.longestPath) > caps.game_path_max_bytes) problems.push(`game/${tree.longestPath} is over ${caps.game_path_max_bytes} bytes long`);
  const shots = existsSync(join(here, 'screenshots'))
    ? readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.'))
    : [];
  if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/ holds ${shots.length} images (need 3 or 4)`);
  for (const name of shots) {
    const size = lstatSync(join(here, 'screenshots', name)).size;
    if (size > caps.screenshots.max_bytes) problems.push(`screenshots/${name} is ${size} bytes (max ${caps.screenshots.max_bytes})`);
  }
  return problems;
}

const problems = preflight();
if (problems.length > 0) {
  for (const p of problems) console.error(`main.ts: ${p}`);
  process.exitCode = 1;
} else {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
    const tree = countTree(join(out, 'game'));
    console.log(`main.ts: dossier written (${tree.entries} game entries, ${tree.bytes} bytes)`);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: ${err.message}`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  }
}
