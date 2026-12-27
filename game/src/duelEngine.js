// duelEngine.js — the sealed-bid duel engine for BotArena.
//
// Rules (exactly as the bounty states them):
// - A duel is 30 delivery orders. Each order needs 1-5 capacity units and pays at most 8-28 points.
// - Each bot starts with 24 capacity units (fresh again for the second leg).
// - On every order both bots see the order size, the price ceiling and their own remaining capacity.
//   Each submits one hidden integer bid, or passes.
// - A bid is valid only if it is above the bot's cost (3 points per capacity unit) and not above the
//   price ceiling, and the bot has enough capacity left.
// - The lowest valid bid wins. On equal bids seat A has fixed priority (SEAT_PRIORITY, shown in the UI).
// - The winner spends the capacity and earns its own bid minus its cost.
// - Every order sequence is played twice with the seats swapped. Higher total score wins the duel;
//   equal totals are a draw. An order with no valid bid goes to nobody.
//
// Determinism: the order sequence comes from a seeded PRNG (mulberry32) and every bot is a pure
// function of the visible state plus a seeded random stream. No Math.random / Date.now anywhere in
// this engine: the same seed and the same two bots always produce exactly the same duel log.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const SEAT_PRIORITY = 'A';

/** mulberry32: a small seeded PRNG. Returns a function yielding numbers in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A tiny deterministic string hash, used to give each bot its own random stream per duel. */
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The 30 orders of a duel, drawn from the seed: size 1-5 units, ceiling 8-28 points. */
export function generateOrders(seed) {
  const rand = mulberry32(seed);
  const orders = [];
  for (let index = 0; index < ORDERS_PER_DUEL; index += 1) {
    orders.push({
      index,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
      cost: 0, // filled in below, once size is known
    });
    orders[index].cost = COST_PER_UNIT * orders[index].size;
  }
  return orders;
}

/**
 * Check one bid against the rules. Returns { valid, reason } where reason names the rule that
 * decided it, so the replay screen can explain every order.
 */
export function validateBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'bid is not a whole number' };
  if (bid <= order.cost) return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, reason: `bid ${bid} is above ceiling ${order.ceiling}` };
  if (capacityLeft < order.size) return { valid: false, reason: `needs ${order.size} capacity, has ${capacityLeft}` };
  return { valid: true, reason: 'valid bid' };
}

/** Canonical JSON: object keys sorted, so the same log always hashes the same way. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** FNV-1a 32-bit hash of a string, as 8 hex characters. */
export function fnv1aHex(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Short hash of a duel log (everything but the hash field itself). */
export function duelLogHash(log) {
  const { hash, ...rest } = log;
  return fnv1aHex(canonicalJson(rest));
}

/**
 * Play one leg (one pass over the 30 orders) with the given bots in the given seats.
 * Returns the leg record: every round, the capacities left and the leg totals.
 */
export function playLeg(orders, seatABot, seatBBot, legIndex, seed) {
  const capacity = { A: START_CAPACITY, B: START_CAPACITY };
  const score = { A: 0, B: 0 };
  const random = {
    A: mulberry32((seed ^ hashString(seatABot.id)) >>> 0),
    B: mulberry32((seed ^ hashString(seatBBot.id)) >>> 0),
  };
  const rounds = [];
  for (const order of orders) {
    const ordersLeft = ORDERS_PER_DUEL - order.index;
    const stateFor = (seat) => ({
      seat,
      leg: legIndex,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      capacityLeft: capacity[seat],
      ordersLeft,
      myScore: score[seat],
      oppScore: score[seat === 'A' ? 'B' : 'A'],
    });
    let bidA = null;
    let bidB = null;
    try { bidA = seatABot.bid(stateFor('A'), random.A); } catch { bidA = null; }
    try { bidB = seatBBot.bid(stateFor('B'), random.B); } catch { bidB = null; }
    const checkA = validateBid(bidA, order, capacity.A);
    const checkB = validateBid(bidB, order, capacity.B);
    let winner = null;
    let winReason = 'no valid bid — the order goes to nobody';
    if (checkA.valid && checkB.valid) {
      if (bidA < bidB) { winner = 'A'; winReason = `lowest valid bid (${bidA} < ${bidB})`; }
      else if (bidB < bidA) { winner = 'B'; winReason = `lowest valid bid (${bidB} < ${bidA})`; }
      else { winner = SEAT_PRIORITY; winReason = `equal bids ${bidA} = ${bidB} — seat ${SEAT_PRIORITY} priority`; }
    } else if (checkA.valid) { winner = 'A'; winReason = `only valid bid (${bidA}; B: ${checkB.reason})`; }
    else if (checkB.valid) { winner = 'B'; winReason = `only valid bid (${bidB}; A: ${checkA.reason})`; }
    let points = 0;
    if (winner !== null) {
      const winningBid = winner === 'A' ? bidA : bidB;
      points = winningBid - order.cost;
      capacity[winner] -= order.size;
      score[winner] += points;
    }
    rounds.push({
      leg: legIndex,
      orderIndex: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bidA,
      bidB,
      validA: checkA.valid,
      validB: checkB.valid,
      reasonA: checkA.reason,
      reasonB: checkB.reason,
      winner,
      winReason,
      points,
      capacityLeftA: capacity.A,
      capacityLeftB: capacity.B,
      scoreA: score.A,
      scoreB: score.B,
    });
  }
  return { leg: legIndex, seatA: seatABot.id, seatB: seatBBot.id, rounds, totalA: score.A, totalB: score.B };
}

/**
 * Play a full duel: the same 30 orders twice, seats swapped for the second leg, each bot starting
 * again with 24 capacity units. Returns the duel log, with its hash.
 */
export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg0 = playLeg(orders, botA, botB, 0, seed);
  const leg1 = playLeg(orders, botB, botA, 1, seed);
  // Leg totals are per seat; convert to per bot: in leg 0 bot A sits in A, in leg 1 bot A sits in B.
  const totalA = leg0.totalA + leg1.totalB;
  const totalB = leg0.totalB + leg1.totalA;
  const winner = totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw';
  const log = {
    version: 1,
    kind: 'botarena-duel-log',
    seed,
    botA: botA.id,
    botB: botB.id,
    botAName: botA.name,
    botBName: botB.name,
    seatPriority: SEAT_PRIORITY,
    orders,
    legs: [leg0, leg1],
    totalA,
    totalB,
    winner,
  };
  log.hash = duelLogHash(log);
  return log;
}

/** Flatten a duel log's two legs into one 60-round list, in play order. */
export function allRounds(log) {
  return [...log.legs[0].rounds, ...log.legs[1].rounds];
}

/** For one round, the result from bot A's point of view: 'won', 'lost' or 'none'. */
export function roundResultForA(round) {
  if (round.winner === null) return 'none';
  // Leg 0: bot A sits in seat A. Leg 1: bot A sits in seat B.
  const aSeat = round.leg === 0 ? 'A' : 'B';
  return round.winner === aSeat ? 'won' : 'lost';
}
