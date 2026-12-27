// leaderboard.js — the round-robin league of the built-in bots.
//
// Every pair of bots plays one duel per seed (a duel already plays both seat orders: the same 30
// orders twice, seats swapped). A duel win is worth 3 league points, a draw 1, a loss 0. Rows are
// sorted by league points, then by wins, then by average score.

import { playDuel } from './duelEngine.js';

/** The seeds each pair plays on, fixed so the leaderboard is the same on every visit. */
export const LEADERBOARD_SEEDS = [11, 22, 33];

/** Play the full round-robin for `bots` on `seeds` and return one row per bot. */
export function computeLeaderboard(bots, seeds = LEADERBOARD_SEEDS) {
  const rows = new Map();
  for (const bot of bots) {
    rows.set(bot.id, { bot, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, duels: 0 });
  }
  for (let i = 0; i < bots.length; i += 1) {
    for (let j = i + 1; j < bots.length; j += 1) {
      for (const seed of seeds) {
        const log = playDuel(bots[i], bots[j], seed);
        const rowA = rows.get(bots[i].id);
        const rowB = rows.get(bots[j].id);
        rowA.scoreSum += log.totalA;
        rowB.scoreSum += log.totalB;
        rowA.duels += 1;
        rowB.duels += 1;
        if (log.winner === 'A') { rowA.wins += 1; rowA.points += 3; rowB.losses += 1; }
        else if (log.winner === 'B') { rowB.wins += 1; rowB.points += 3; rowA.losses += 1; }
        else { rowA.draws += 1; rowB.draws += 1; rowA.points += 1; rowB.points += 1; }
      }
    }
  }
  return [...rows.values()]
    .map((row) => ({ ...row, avgScore: row.duels === 0 ? 0 : row.scoreSum / row.duels }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins || b.avgScore - a.avgScore);
}
