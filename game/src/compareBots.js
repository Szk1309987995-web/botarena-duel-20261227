// compareBots.js — version comparison: run bot version X and bot version Y against the same
// three opponents on the same seeds, and list the orders where the result changed.
//
// "Same opponents, same seeds" is what makes the comparison fair: the only difference between
// the two runs is the version under test. The score difference is (Y's total score − X's total
// score) across all the shared duels; a changed order is one where version X's result (won, lost
// or nobody) differs from version Y's on the same order of the same duel.

import { playDuel, roundResultForA } from './duelEngine.js';

/** The opponents and seeds a comparison runs on, fixed so it is the same on every visit. */
export const COMPARE_SEEDS = [101, 202, 303];

/**
 * Compare `versionX` against `versionY` over `opponents` on `seeds`.
 * Returns the per-opponent rows, the total score difference and every changed order.
 */
export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    for (const seed of seeds) {
      const logX = playDuel(versionX, opponent, seed);
      const logY = playDuel(versionY, opponent, seed);
      scoreX += logX.totalA;
      scoreY += logY.totalA;
      // Compare round by round: same leg, same order index, same seed and opponent.
      for (let leg = 0; leg < 2; leg += 1) {
        for (let index = 0; index < logX.legs[leg].rounds.length; index += 1) {
          const roundX = logX.legs[leg].rounds[index];
          const roundY = logY.legs[leg].rounds[index];
          const resultX = roundResultForA(roundX);
          const resultY = roundResultForA(roundY);
          if (resultX !== resultY) {
            changedOrders.push({
              seed,
              opponent: opponent.id,
              opponentName: opponent.name,
              leg,
              orderIndex: roundX.orderIndex,
              size: roundX.size,
              ceiling: roundX.ceiling,
              cost: roundX.cost,
              bidX: roundX.bidA,
              bidY: roundY.bidA,
              resultX,
              resultY,
              pointsX: resultX === 'won' ? roundX.points : 0,
              pointsY: resultY === 'won' ? roundY.points : 0,
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, diff: scoreY - scoreX });
  }
  return { versionX, versionY, perOpponent, totalX, totalY, diff: totalY - totalX, changedOrders };
}
