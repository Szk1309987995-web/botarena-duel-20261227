// exportDuelLog.js — write a finished duel out as JSON, for the Developer screen and for
// sharing a duel with anyone else. The exported log carries everything needed to replay it:
// the seed, both bots, the 30 orders, every round's bids and validity, and the log hash.

/** Serialise a duel log to indented JSON text. */
export function exportDuelLog(log) {
  return JSON.stringify(log, null, 2);
}

/** The file name an exported duel log is saved under. */
export function exportDuelLogFileName(log) {
  return `botarena-duel-seed-${log.seed}-${log.botA}-vs-${log.botB}.json`;
}

/**
 * Offer a duel log as a download in the browser. (A Blob URL, not a network request: the file
 * never leaves the page.)
 */
export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLog(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = exportDuelLogFileName(log);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
