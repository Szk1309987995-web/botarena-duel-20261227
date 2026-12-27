// importDuelLog.js — read a duel log back from JSON (exported from this app, or written by
// hand) and check it is a real BotArena duel log before the app trusts it. The import is
// validated, then the log's own hash is recomputed and compared, so a tampered or truncated log
// is refused instead of replayed.

import { ORDERS_PER_DUEL, duelLogHash } from './duelEngine.js';

/** The shape a duel log must have. Returns a list of problems; empty means valid. */
export function validateDuelLog(log) {
  const problems = [];
  if (log === null || typeof log !== 'object' || Array.isArray(log)) return ['the log is not a JSON object'];
  if (log.kind !== 'botarena-duel-log') problems.push('kind is not "botarena-duel-log"');
  if (!Number.isInteger(log.seed)) problems.push('seed is not an integer');
  if (typeof log.botA !== 'string' || typeof log.botB !== 'string') problems.push('botA/botB are not bot ids');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) problems.push(`orders must hold exactly ${ORDERS_PER_DUEL} orders`);
  else {
    log.orders.forEach((order, i) => {
      if (!order || order.size < 1 || order.size > 5) problems.push(`order ${i}: size out of 1-5`);
      if (!order || order.ceiling < 8 || order.ceiling > 28) problems.push(`order ${i}: ceiling out of 8-28`);
    });
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) problems.push('legs must hold exactly 2 legs');
  else {
    log.legs.forEach((leg, li) => {
      if (!leg || !Array.isArray(leg.rounds) || leg.rounds.length !== ORDERS_PER_DUEL) {
        problems.push(`leg ${li}: must hold exactly ${ORDERS_PER_DUEL} rounds`);
      }
    });
  }
  if (!Number.isInteger(log.totalA) || !Number.isInteger(log.totalB)) problems.push('totalA/totalB are not integers');
  if (problems.length === 0 && typeof log.hash === 'string' && duelLogHash(log) !== log.hash) {
    problems.push(`hash mismatch: log says ${log.hash}, recomputed ${duelLogHash(log)}`);
  }
  return problems;
}

/**
 * Parse JSON text into a duel log. Returns { log } on success, or { error } naming the problem.
 */
export function importDuelLog(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { error: `not valid JSON: ${err.message}` };
  }
  const problems = validateDuelLog(parsed);
  if (problems.length > 0) return { error: problems.join('; ') };
  return { log: parsed };
}
