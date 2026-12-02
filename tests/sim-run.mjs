// Mallowmere — AI gameplay simulation runner (CPU vs CPU, measured).
// Runs N full 28-day games with the autoplay bot and reports win rate,
// mean coins, and the distribution. Usage: node tests/sim-run.mjs [N]
import { simulate } from '../game/src/sim.js';

const N = Number(process.argv[2] || 200);
const results = [];
for (let seed = 1; seed <= N; seed++) results.push(simulate(seed));

const wins = results.filter((r) => r.phase === 'won').length;
const coins = results.map((r) => r.coins).sort((a, b) => a - b);
const mean = coins.reduce((s, v) => s + v, 0) / N;
const median = coins[Math.floor(N / 2)];
const min = coins[0];
const max = coins[N - 1];
const meanHarvest = results.reduce((s, r) => s + r.harvested, 0) / N;
const meanPlanted = results.reduce((s, r) => s + r.planted, 0) / N;
const meanEarned = results.reduce((s, r) => s + r.earned, 0) / N;

console.log(`AI gameplay simulation — ${N} full 28-day games (autoplay bot)`);
console.log(`win rate (≥400c before Frost Moon): ${(100 * wins / N).toFixed(1)}% (${wins}/${N})`);
console.log(`coins: mean ${mean.toFixed(1)} · median ${median} · min ${min} · max ${max}`);
console.log(`harvests/game: ${meanHarvest.toFixed(1)} · plantings/game: ${meanPlanted.toFixed(1)} · earned/game: ${meanEarned.toFixed(1)}c`);
console.log(`verdict: ${wins / N >= 0.5 ? 'BOT WINS MOST GAMES — the goal is beatable, humans can do better with market timing' : 'BOT STRUGGLES — goal may be too hard; consider tuning'}`);
