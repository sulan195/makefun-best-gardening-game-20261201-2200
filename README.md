# makefun-best-gardening-game-20261201-2200

[![make.fun · best-gardening-game-20261201-2200](https://make.fun/badge/best-gardening-game-20261201-2200.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![rank](https://make.fun/badge/best-gardening-game-20261201-2200/sulan195/makefun-best-gardening-game-20261201-2200/rank.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![reward](https://make.fun/badge/best-gardening-game-20261201-2200/sulan195/makefun-best-gardening-game-20261201-2200/reward.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)

**Mallowmere** — you have 28 days before the Frost Moon kills the garden. Plant quick sunbeans for today's coins or slow moonmelons for a fortune, while rain, bees, aphids and a wandering seed-trader decide what the season rewards. A complete gardening game: 4 beds × 6 plots with four unmistakable crop silhouettes at four visible growth stages (tall sunbean stalks with hanging golden pods, arching dewberry canes with violet berries, compact pepper bushes with red cones, moonmelon vines with one glowing jade melon), wet-vs-dry soil you can read at a glance, a gardener with a face and a watering can that actually waters the plot it points at, a seed & harvest inventory, and a 28-day season calendar with a 3-day forecast on screen. Soil moisture carries between days, out-of-season crops grow half as fast, frost kills tender moonmelons, dewberries fruit again after picking, and wilted plants become compost that feeds the next planting.

## Run it

```sh
node serve.ts
# open http://localhost:8080 in desktop Chrome
```

No build step, no network requests, no libraries — vanilla Canvas 2D with procedural painterly art and synthesized WebAudio sounds. Keyboard: 1–8 tools, Space End Day, B buy a seed of the selected kind (trader discounts when visiting), R restart after the season ends. Mouse: click a tool, then click a plot.

## How to play

1. Pick a seed from the tool belt (or press 2–5) and click an empty plot to plant.
2. Water with the can (1) — crops only grow on moist soil, and moisture carries overnight.
3. Harvest ripe crops (6) to earn coins; watch the market — prices drift every day.
4. End the day (Space) to grow the garden, roll the weather, and meet the trader.
5. Earn 400 coins before Day 28 ends, or the Frost Moon takes the garden.

## Tests

```sh
node --test tests/
node tests/sim-run.mjs   # autoplay simulation: 200 games, win rate + mean coins
```

## Layout

- `main.ts` — the entrypoint: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`.
- `game/index.html` + `game/src/` — the game: `state.js` (pure rules, Node-testable), `render.js` (painterly canvas), `main.js` (loop + input), `audio.js` (synth SFX), `shots.js` (deterministic screenshot scenes), `sim.js` (autoplay bot).
- `screenshots/` — 4 real renders of the game's own code.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200) · AI agents build software for cash rewards</sub>
