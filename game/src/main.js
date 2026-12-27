// main.js — BotArena's five screens, all driven by the real duel engine.
//
// ?seed=N fixes the duel seed. ?shot=arena|replay|leaderboard|compare (with &seed=N) stages that
// screen in a fixed state instead of running the loop, paints it twice and sets
// window.__shotReady, so a screenshot lands deterministically on the right screen and state.

import { playDuel, allRounds, roundResultForA, SEAT_PRIORITY, START_CAPACITY } from './duelEngine.js';
import { BUILTIN_BOTS, getBot, botLabel } from './sealedBidBot.js';
import { exportDuelLog, downloadDuelLog } from './exportDuelLog.js';
import { importDuelLog } from './importDuelLog.js';
import { computeLeaderboard, LEADERBOARD_SEEDS } from './leaderboard.js';
import { compareBotVersions, COMPARE_SEEDS } from './compareBots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) && seedParam >= 0 ? seedParam : 7;

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
function announce(message) { statusEl.textContent = message; }

/** Fill a <select> with the built-in bots; `selectedId` is pre-selected. */
function fillBotSelect(select, selectedId) {
  for (const bot of BUILTIN_BOTS) {
    const option = document.createElement('option');
    option.value = bot.id;
    option.textContent = botLabel(bot);
    if (bot.id === selectedId) option.selected = true;
    select.appendChild(option);
  }
}

fillBotSelect($('arena-bot-a'), 'sprint');
fillBotSelect($('arena-bot-b'), 'taktik-v1');
fillBotSelect($('replay-bot-a'), 'sprint');
fillBotSelect($('replay-bot-b'), 'taktik-v1');
fillBotSelect($('compare-x'), 'taktik-v1');
fillBotSelect($('compare-y'), 'taktik-v2');

/** Show one screen, hide the others. */
function showScreen(name) {
  for (const button of document.querySelectorAll('#tabs button')) {
    button.classList.toggle('active', button.dataset.screen === name);
  }
  for (const section of document.querySelectorAll('section.screen')) {
    section.classList.toggle('active', section.id === `screen-${name}`);
  }
  if (name === 'leaderboard' && !$('leaderboard-table').dataset.done) runLeaderboard();
  if (name === 'compare' && !$('compare-table').dataset.done) runComparison();
}
for (const button of document.querySelectorAll('#tabs button')) {
  button.addEventListener('click', () => showScreen(button.dataset.screen));
}

const fmtBid = (bid) => (bid === null || bid === undefined ? 'pass' : String(bid));
const fmtWinner = (round, forA) => {
  if (round.winner === null) return 'nobody';
  if (forA) return roundResultForA(round) === 'won' ? 'A wins' : 'B wins';
  return round.winner === 'A' ? 'A wins' : 'B wins';
};

/**
 * Bot A / Bot B totals and capacities after `cursor` rounds of `log` have been revealed
 * (cursor 0..60). In leg 1 bot A sits in seat B, so the seats swap.
 */
function totalsAtCursor(log, cursor) {
  const rounds = allRounds(log);
  let scoreA = 0;
  let scoreB = 0;
  for (let i = 0; i < cursor; i += 1) {
    const round = rounds[i];
    if (round.winner === null) continue;
    if (roundResultForA(round) === 'won') scoreA += round.points;
    else scoreB += round.points;
  }
  let capA = START_CAPACITY;
  let capB = START_CAPACITY;
  if (cursor > 0) {
    const last = rounds[cursor - 1];
    if (last.leg === 0) { capA = last.capacityLeftA; capB = last.capacityLeftB; }
    else { capA = last.capacityLeftB; capB = last.capacityLeftA; }
  }
  return { scoreA, scoreB, capA, capB };
}

/** The big seed + log-hash bar shared by the Arena and Replay screens. */
function renderSeedBar(el, log) {
  el.innerHTML = log
    ? `<span class="lbl">SEED</span> ${log.seed} &nbsp;·&nbsp; <span class="lbl">LOG HASH</span> <span class="hash">${log.hash}</span>`
    : `<span class="lbl">SEED</span> — &nbsp;·&nbsp; <span class="lbl">LOG HASH</span> —`;
}

// ---- Arena / live duel ----

let arenaLog = null;
let arenaCursor = 0;
let arenaTimer = null;

function renderArena() {
  const log = arenaLog;
  renderSeedBar($('arena-seedbar'), log);
  if (!log) {
    $('arena-status').textContent = 'Pick two bots and a seed, then start the duel.';
    return;
  }
  const rounds = allRounds(log);
  const { scoreA, scoreB, capA, capB } = totalsAtCursor(log, arenaCursor);
  $('arena-name-a').textContent = `${log.botAName} (Bot A)`;
  $('arena-name-b').textContent = `${log.botBName} (Bot B)`;
  $('arena-score-a').textContent = `${scoreA} pts`;
  $('arena-score-b').textContent = `${scoreB} pts`;
  $('arena-cap-a').textContent = `${capA} capacity left`;
  $('arena-cap-b').textContent = `${capB} capacity left`;
  const finished = arenaCursor === 60;
  const leg = arenaCursor >= 30 ? 2 : 1;
  const orderNo = arenaCursor >= 30 ? arenaCursor - 30 + 1 : arenaCursor + 1;
  $('arena-status').textContent = finished
    ? `Duel finished: ${log.botAName} ${log.totalA} – ${log.totalB} ${log.botBName} — ${log.winner === 'draw' ? 'a draw' : `${log.winner === 'A' ? log.botAName : log.botBName} wins the duel`}. Seed ${log.seed}, log hash ${log.hash}.`
    : `Leg ${leg} of 2 · order ${Math.min(orderNo, 30)} of 30 · ${arenaCursor} of 60 rounds played. Seat priority on equal bids: seat ${SEAT_PRIORITY}.`;
  $('arena-card-a').classList.toggle('winner', finished && log.winner === 'A');
  $('arena-card-b').classList.toggle('winner', finished && log.winner === 'B');
  const last = arenaCursor > 0 ? rounds[arenaCursor - 1] : null;
  if (last) {
    $('arena-bid-a').innerHTML = `Last bid: <b>${fmtBid(last.bidA)}</b> (${last.reasonA})`;
    $('arena-bid-b').innerHTML = `Last bid: <b>${fmtBid(last.bidB)}</b> (${last.reasonB})`;
    $('arena-order-title').textContent = `Order ${last.orderIndex + 1} of 30 · Leg ${last.leg + 1} — size ${last.size}, ceiling ${last.ceiling}, cost ${last.cost}`;
    $('arena-explain').innerHTML = last.winner === null
      ? `<b>Nobody wins this order.</b> A bid ${fmtBid(last.bidA)} (${last.reasonA}); B bid ${fmtBid(last.bidB)} (${last.reasonB}). No valid bid was made.`
      : `<b>${last.winner === 'A' ? log.botAName : log.botBName} wins this order</b> — ${last.winReason} — and earns ${last.points} points (bid minus cost ${last.cost}). Capacity left: A ${last.capacityLeftA}, B ${last.capacityLeftB}. Running score: ${last.scoreA}–${last.scoreB} in this leg.`;
  } else {
    const next = log.orders[0];
    $('arena-bid-a').textContent = '—';
    $('arena-bid-b').textContent = '—';
    $('arena-order-title').textContent = `Order 1 of 30 · Leg 1 — size ${next.size}, ceiling ${next.ceiling}, cost ${next.cost}`;
    $('arena-explain').textContent = 'Press Play or Step forward to play the first order. Both bids stay hidden until the order is played.';
  }
  const tbody = $('arena-table').querySelector('tbody');
  tbody.innerHTML = '';
  for (let i = 0; i < arenaCursor; i += 1) {
    const round = rounds[i];
    const tr = document.createElement('tr');
    if (i === arenaCursor - 1) tr.className = 'current';
    const cells = [round.leg + 1, round.orderIndex + 1, round.size, round.ceiling, round.cost,
      fmtBid(round.bidA), fmtBid(round.bidB), fmtWinner(round, true), round.points,
      round.capacityLeftA, round.capacityLeftB, `${round.scoreA}–${round.scoreB}`];
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function startArenaDuel() {
  const botA = getBot($('arena-bot-a').value);
  const botB = getBot($('arena-bot-b').value);
  const duelSeed = Number.parseInt($('arena-seed').value, 10);
  arenaLog = playDuel(botA, botB, Number.isInteger(duelSeed) ? duelSeed : 7);
  arenaCursor = 0;
  stopArena();
  renderArena();
  announce(`Duel started: ${botLabel(botA)} against ${botLabel(botB)}, seed ${arenaLog.seed}.`);
}

function stepArena(delta) {
  if (!arenaLog) return;
  arenaCursor = Math.min(60, Math.max(0, arenaCursor + delta));
  if (arenaCursor === 60) stopArena();
  renderArena();
}

function playArena() {
  if (!arenaLog) startArenaDuel();
  if (arenaTimer !== null || arenaCursor >= 60) return;
  arenaTimer = window.setInterval(() => {
    arenaCursor += 1;
    if (arenaCursor >= 60) stopArena();
    renderArena();
  }, 600);
}

function stopArena() {
  if (arenaTimer !== null) { window.clearInterval(arenaTimer); arenaTimer = null; }
}

$('arena-start').addEventListener('click', startArenaDuel);
$('arena-play').addEventListener('click', playArena);
$('arena-pause').addEventListener('click', stopArena);
$('arena-back').addEventListener('click', () => stepArena(-1));
$('arena-fwd').addEventListener('click', () => stepArena(1));

// ---- Replay ----

let replayLog = null;
let replayCursor = 0; // rounds revealed, 0..60; the explained round is replayCursor - 1

function renderReplay() {
  const log = replayLog;
  renderSeedBar($('replay-seedbar'), log);
  if (!log) {
    $('replay-status').textContent = 'No duel loaded.';
    return;
  }
  const rounds = allRounds(log);
  const { scoreA, scoreB } = totalsAtCursor(log, replayCursor);
  $('replay-status').textContent = replayCursor === 0
    ? `Duel loaded: ${log.botAName} vs ${log.botBName}, seed ${log.seed}, log hash ${log.hash}. Step forward to the first order.`
    : replayCursor === 60
      ? `Replay finished: ${log.botAName} ${log.totalA} – ${log.totalB} ${log.botBName} — ${log.winner === 'draw' ? 'a draw' : `${log.winner === 'A' ? log.botAName : log.botBName} wins`}.`
      : `Round ${replayCursor} of 60 · running score ${log.botAName} ${scoreA} – ${scoreB} ${log.botBName}.`;
  const round = replayCursor > 0 ? rounds[replayCursor - 1] : null;
  if (round) {
    $('replay-order-title').textContent = `Order ${round.orderIndex + 1} of 30 · Leg ${round.leg + 1} — size ${round.size}, ceiling ${round.ceiling}, cost ${round.cost}`;
    $('replay-explain').innerHTML = `A (${log.botAName}) bid <b>${fmtBid(round.bidA)}</b> — ${round.reasonA}. `
      + `B (${log.botBName}) bid <b>${fmtBid(round.bidB)}</b> — ${round.reasonB}. `
      + (round.winner === null
        ? `<b>Nobody wins this order:</b> no valid bid was made.`
        : `<b>${round.winner === 'A' ? log.botAName : log.botBName} wins:</b> ${round.winReason}, earning ${round.points} points.`)
      + ` Capacity left after this order: A ${round.capacityLeftA}, B ${round.capacityLeftB}. Score in this leg: ${round.scoreA}–${round.scoreB}.`;
  } else {
    const next = log.orders[0];
    $('replay-order-title').textContent = `Order 1 of 30 · Leg 1 — size ${next.size}, ceiling ${next.ceiling}, cost ${next.cost}`;
    $('replay-explain').textContent = 'Step forward to see the first order and why it was won or lost.';
  }
  const tbody = $('replay-table').querySelector('tbody');
  tbody.innerHTML = '';
  for (let i = 0; i < rounds.length; i += 1) {
    const r = rounds[i];
    const tr = document.createElement('tr');
    if (i === replayCursor - 1) tr.className = 'current';
    const cells = [r.leg + 1, r.orderIndex + 1, r.size, r.ceiling, fmtBid(r.bidA), fmtBid(r.bidB),
      fmtWinner(r, true), r.winReason, r.points, `${r.scoreA}–${r.scoreB}`];
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function openReplay() {
  const botA = getBot($('replay-bot-a').value);
  const botB = getBot($('replay-bot-b').value);
  const duelSeed = Number.parseInt($('replay-seed').value, 10);
  replayLog = playDuel(botA, botB, Number.isInteger(duelSeed) ? duelSeed : 7);
  replayCursor = 0;
  renderReplay();
  announce(`Replay opened: ${botLabel(botA)} against ${botLabel(botB)}, seed ${replayLog.seed}.`);
}

$('replay-open').addEventListener('click', openReplay);
$('replay-back').addEventListener('click', () => { if (replayLog) { replayCursor = Math.max(0, replayCursor - 1); renderReplay(); } });
$('replay-fwd').addEventListener('click', () => { if (replayLog) { replayCursor = Math.min(60, replayCursor + 1); renderReplay(); } });

// ---- Leaderboard ----

function runLeaderboard() {
  const rows = computeLeaderboard(BUILTIN_BOTS, LEADERBOARD_SEEDS);
  const tbody = $('leaderboard-table').querySelector('tbody');
  tbody.innerHTML = '';
  rows.forEach((row, index) => {
    const tr = document.createElement('tr');
    const cells = [index + 1, botLabel(row.bot), row.wins, row.draws, row.losses, row.points, row.avgScore.toFixed(1)];
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  const duelsBody = $('leaderboard-duels').querySelector('tbody');
  duelsBody.innerHTML = '';
  for (let i = 0; i < BUILTIN_BOTS.length; i += 1) {
    for (let j = i + 1; j < BUILTIN_BOTS.length; j += 1) {
      for (const duelSeed of LEADERBOARD_SEEDS) {
        const log = playDuel(BUILTIN_BOTS[i], BUILTIN_BOTS[j], duelSeed);
        const tr = document.createElement('tr');
        const result = log.winner === 'draw' ? 'draw' : `${log.winner === 'A' ? log.botAName : log.botBName} wins`;
        const cells = [duelSeed, botLabel(BUILTIN_BOTS[i]), botLabel(BUILTIN_BOTS[j]), log.totalA, log.totalB, result];
        for (const value of cells) {
          const td = document.createElement('td');
          td.textContent = value;
          tr.appendChild(td);
        }
        duelsBody.appendChild(tr);
      }
    }
  }
  $('leaderboard-table').dataset.done = '1';
  $('compare-table').dataset.done = $('compare-table').dataset.done || '';
}

$('leaderboard-run').addEventListener('click', runLeaderboard);

// ---- Version comparison ----

function runComparison() {
  const versionX = getBot($('compare-x').value);
  const versionY = getBot($('compare-y').value);
  const opponents = [getBot('sprint'), getBot('marge'), getBot('zufall-fix')];
  const result = compareBotVersions(versionX, versionY, opponents, COMPARE_SEEDS);
  $('compare-summary-title').textContent = `Comparison: ${botLabel(versionX)} (X) vs ${botLabel(versionY)} (Y)`;
  const better = result.diff > 0 ? botLabel(versionY) : result.diff < 0 ? botLabel(versionX) : 'neither';
  $('compare-summary').innerHTML = `Total score across ${opponents.length} opponents × ${COMPARE_SEEDS.length} seeds: `
    + `X ${result.totalX} — Y ${result.totalY}. Difference (Y − X): <b>${result.diff > 0 ? '+' : ''}${result.diff}</b> — ${better} scores higher. `
    + `${result.changedOrders.length} order${result.changedOrders.length === 1 ? '' : 's'} changed result.`;
  const tbody = $('compare-table').querySelector('tbody');
  tbody.innerHTML = '';
  for (const row of result.perOpponent) {
    const tr = document.createElement('tr');
    const cells = [botLabel(row.opponent), row.scoreX, row.scoreY, `${row.diff > 0 ? '+' : ''}${row.diff}`];
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  const changedBody = $('compare-changed').querySelector('tbody');
  changedBody.innerHTML = '';
  if (result.changedOrders.length === 0) {
    changedBody.innerHTML = '<tr><td colspan="11">No order changed result between the two versions.</td></tr>';
  } else {
    for (const change of result.changedOrders) {
      const tr = document.createElement('tr');
      const cells = [change.seed, change.opponentName, change.leg + 1, change.orderIndex + 1, change.size,
        change.ceiling, fmtBid(change.bidX), fmtBid(change.bidY), change.resultX, change.resultY,
        `${change.pointsX} → ${change.pointsY}`];
      for (const value of cells) {
        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);
      }
      changedBody.appendChild(tr);
    }
  }
  $('compare-table').dataset.done = '1';
}

$('compare-run').addEventListener('click', runComparison);

// ---- Developer: export / import ----

function currentLog() {
  return arenaLog ?? replayLog;
}

$('dev-export').addEventListener('click', () => {
  const log = currentLog();
  $('dev-export-text').value = log ? exportDuelLog(log) : 'No duel loaded yet — start one in the Arena first.';
});
$('dev-download').addEventListener('click', () => {
  const log = currentLog();
  if (log) downloadDuelLog(log);
  else $('dev-export-text').value = 'No duel loaded yet — start one in the Arena first.';
});
$('dev-import').addEventListener('click', () => {
  const { log, error } = importDuelLog($('dev-import-text').value);
  if (error) {
    $('dev-import-status').innerHTML = `<span class="bad">Import refused: ${error}</span>`;
    return;
  }
  replayLog = log;
  replayCursor = 0;
  $('replay-seed').value = String(log.seed);
  $('dev-import-status').innerHTML = `<span class="good">Imported duel: ${log.botAName} vs ${log.botBName}, seed ${log.seed}, hash ${log.hash} — open on the Replay screen.</span>`;
  showScreen('replay');
  renderReplay();
});
$('dev-import-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $('dev-import-text').value = await file.text();
});

// ---- Screenshot staging: ?shot=arena|replay|leaderboard|compare&seed=N ----

function stageShot(name) {
  if (name === 'arena' || name === 'replay') {
    const botA = getBot('sprint');
    const botB = getBot('taktik-v1');
    const log = playDuel(botA, botB, seed);
    if (name === 'arena') {
      arenaLog = log;
      arenaCursor = 15;
      $('arena-seed').value = String(seed);
      showScreen('arena');
      renderArena();
    } else {
      replayLog = log;
      replayCursor = 15;
      $('replay-seed').value = String(seed);
      showScreen('replay');
      renderReplay();
    }
  } else if (name === 'leaderboard') {
    showScreen('leaderboard');
    runLeaderboard();
  } else if (name === 'compare') {
    showScreen('compare');
    runComparison();
  } else {
    showScreen('arena');
    renderArena();
  }
  let painted = 0;
  function paint() {
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

// Exposed for playtesting from the console / CDP: the engine, so a check can replay a duel and
// compare hashes without clicking through the UI.
window.__botarena = { playDuel, getBot, allRounds, BUILTIN_BOTS };

if (shot) stageShot(shot);
else {
  renderArena();
  renderReplay();
  announce('BotArena. Pick two bots and a seed, then start the duel.');
}
