// sealedBidBot.js — the bot interface and the built-in bots for BotArena.
//
// A bot is a plain function (or module) with this interface:
//
//   bidOrder(state, random) -> integer bid, or null to pass
//
// `state` is everything a bot may see on one order:
//   seat         'A' or 'B' — which seat this bot sits in this leg
//   leg          0 or 1 — first or second playing of the order sequence
//   orderIndex   0-29 — which order this is
//   size         1-5 — capacity units the order needs
//   ceiling      8-28 — the most the order pays
//   cost         3 * size — the bot's own cost for this order
//   capacityLeft the bot's remaining capacity units
//   ordersLeft   how many orders remain, including this one
//   myScore      the bot's score so far this leg
//   oppScore     the opponent's score so far this leg
// `random` is a seeded function returning numbers in [0, 1): the same duel seed always gives the
// same stream, so a bot that uses it stays deterministic. Bots never see the opponent's bid, the
// opponent's capacity, or future orders.
//
// To add a bot: write a bidOrder function, register it in BUILTIN_BOTS (or pass it straight to
// playDuel as { id, name, bid }), and it appears in the Arena pickers, the leaderboard and the
// version comparison. See the Developer screen in the app and README.md.

/** Sprint — bids low to win volume: always the cheapest bid above cost. */
export function sprintBid(state) {
  const bid = state.cost + 1;
  if (bid > state.ceiling) return null;
  if (state.capacityLeft < state.size) return null;
  return bid;
}

/** Marge — bids for margin: takes about 60% of the headroom above cost, capped by the ceiling. */
export function margeBid(state) {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 2) return null;
  const margin = Math.max(2, Math.floor(headroom * 0.6));
  return Math.min(state.ceiling, state.cost + margin);
}

/**
 * Taktik v1 — adapts to remaining capacity and orders left: when capacity is tight against the
 * orders still to come it bids the cheapest winning price to keep winning volume; when capacity
 * is plentiful it asks for half the headroom as margin.
 */
export function taktikV1Bid(state) {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.capacityLeft <= state.ordersLeft) return state.cost + 1;
  return state.cost + Math.ceil(headroom / 2);
}

/**
 * Taktik v2 — a different adaptation: the margin it asks scales with the share of capacity it
 * still holds (plenty left means it can afford to ask more), and it skips low-margin orders
 * entirely instead of chasing them at cost + 1.
 */
export function taktikV2Bid(state) {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 4) return null;
  const capacityShare = state.capacityLeft / 24;
  const margin = Math.ceil(headroom * (0.35 + 0.5 * capacityShare));
  return Math.min(state.ceiling, state.cost + margin);
}

/**
 * Zufall-fix — seeded pseudo-random: picks a bid uniformly between cost + 1 and the ceiling.
 * It only ever draws from the seeded `random` stream, so the same seed replays identically.
 */
export function zufallFixBid(state, random) {
  if (state.capacityLeft < state.size) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  return state.cost + 1 + Math.floor(random() * headroom);
}

/** Every built-in bot, in the order the Arena, leaderboard and comparison list them. */
export const BUILTIN_BOTS = [
  { id: 'sprint', name: 'Sprint', version: 'v1', bid: sprintBid, describe: 'Bids low to win volume: always cost + 1.' },
  { id: 'marge', name: 'Marge', version: 'v1', bid: margeBid, describe: 'Bids for margin: about 60% of the headroom above cost.' },
  { id: 'taktik-v1', name: 'Taktik', version: 'v1', bid: taktikV1Bid, describe: 'Adapts: cheapest price when capacity is tight, half the headroom when it is plentiful.' },
  { id: 'taktik-v2', name: 'Taktik', version: 'v2', bid: taktikV2Bid, describe: 'Adapts differently: margin scales with capacity left, and it skips low-margin orders.' },
  { id: 'zufall-fix', name: 'Zufall-fix', version: 'v1', bid: zufallFixBid, describe: 'Seeded pseudo-random bid between cost + 1 and the ceiling.' },
];

/** Look a built-in bot up by id; throws on an unknown id. */
export function getBot(id) {
  const bot = BUILTIN_BOTS.find((b) => b.id === id);
  if (!bot) throw new Error(`unknown bot: ${id}`);
  return bot;
}

/** The display name of a bot, with its version when it has one. */
export function botLabel(bot) {
  return `${bot.name} ${bot.version}`;
}
