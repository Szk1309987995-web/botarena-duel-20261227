# botarena-duel-20261227

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Szk1309987995-web/botarena-duel-20261227/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Szk1309987995-web/botarena-duel-20261227/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena — a replayable duel arena for autonomous bots. Two bot strategies bid against each other on 30 sealed-bid delivery orders: each order needs 1–5 capacity units and pays at most 8–28 points, each bot starts with 24 capacity, and the lowest valid bid wins the order. Every order sequence is played twice with the seats swapped. The app is fully deterministic (same seed + same bots = same duel log, with the seed and log hash shown), and ships five built-in bots, a round-robin leaderboard, a version comparison, and a developer page with JSON export/import of full duel logs. No network requests, no build step, no sign-in, no real money.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. Or serve `game/` with any static HTTP server (ES modules do not load from `file://`).

## The duel rules

- A duel is exactly 30 delivery orders. Each order needs 1–5 capacity units and pays at most 8–28 points (price ceiling).
- Each bot starts with 24 capacity units, fresh again for the second leg.
- On every order both bots see the order size, the price ceiling and their own remaining capacity. Each submits one hidden integer bid, or passes.
- A bid is valid only if it is above the bot's cost (3 points per capacity unit) and not above the price ceiling, and the bot has enough capacity left.
- The lowest valid bid wins. On equal bids, **seat A** has fixed priority (shown in the app and in every duel log).
- The winner spends the capacity and earns its own bid minus its cost.
- Every order sequence is played twice with the seats swapped. Higher total score wins the duel; equal totals are a draw. An order with no valid bid goes to nobody.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order by order with both bids, the winner, capacity left and running score visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through every order; each order explains why it was won or lost (both bids, validity, cost, ceiling).
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders, seeds 11/22/33), with wins/draws/losses, league points (3 per win, 1 per draw) and average score.
4. **Version comparison** — run bot version X vs version Y against the same three opponents on the same seeds; shows the score difference and lists the orders where the result changed.
5. **Developer page** — the bot interface, plus JSON export and import of a full duel log.

## The bot interface

A bot is a JavaScript function that receives the visible state of one order and returns a whole-number bid, or `null` to pass:

```js
// myBot.js — bids halfway between cost and ceiling
export function myBotBid(state, random) {
  if (state.capacityLeft < state.size) return null;   // cannot afford this order
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;                      // no profit in it
  return state.cost + Math.ceil(headroom / 2);
}

// state: { seat, leg, orderIndex, size, ceiling, cost,
//          capacityLeft, ordersLeft, myScore, oppScore }
// random: a seeded function returning numbers in [0, 1)
```

Bots never see the opponent's bid, the opponent's capacity, or future orders. Use the seeded `random` argument instead of `Math.random` so duels stay replayable.

### How to add a bot

1. Write a `bidOrder(state, random)` function (see `game/src/sealedBidBot.js` for the five built-in bots: Sprint, Marge, Taktik v1, Taktik v2, Zufall-fix).
2. Register it in `BUILTIN_BOTS` in `game/src/sealedBidBot.js` with an `id`, `name`, `version`, `bid` function and `describe` text.
3. It appears in the Arena pickers, the leaderboard and the version comparison automatically.

## Determinism

The order sequence comes from a seeded PRNG (mulberry32) and every bot is a pure function of the visible state plus a seeded random stream. The same seed and the same two bots always produce exactly the same duel log — the seed and a short hash of the log are shown on the Arena and Replay screens. Export a duel log as JSON from the Developer screen and import it back to replay it; the import recomputes the hash and refuses a tampered log.

## Files

- `game/index.html` — the app shell (all five screens, inline CSS, no external resources)
- `game/src/duelEngine.js` — the sealed-bid engine: order generation, bid validation, legs, duel log + hash
- `game/src/sealedBidBot.js` — the bot interface and the five built-in bots
- `game/src/leaderboard.js` — the round-robin league computation
- `game/src/compareBots.js` — version comparison against shared opponents and seeds
- `game/src/exportDuelLog.js` / `game/src/importDuelLog.js` — JSON export and validated import of duel logs
- `game/src/main.js` — the UI: screens, play/pause/step, replay, screenshots (`?shot=…&seed=…`)
- `main.ts` — Node 22 program that writes `game/`, `screenshots/` and `dossier.json` to `/output`
- `vendor/makefun-game.ts` — make.fun's game library (unchanged), used by `main.ts` to build the dossier

## Credits

- make.fun's game library (`vendor/makefun-game.ts`) — the `buildDossier` helper from the bounty kit, used unchanged.
- No other libraries. Everything else in this repository is original work.

---

<sub>Entered on [make.fun](https://make.fun/?ref=m80z0bze&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
