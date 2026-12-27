// Takes BotArena's screenshots with the VM Chromium over CDP.
// Usage: node shot-botarena.mjs [shots|playtest]
// Serves game/ over local HTTP (ES modules do not load from file://) and writes
// screenshots/1-arena.jpg … 4-compare.jpg into the repo.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, statSync } from 'node:fs';

const CHROME = '/opt/meta-chromium/chrome';
const PORT = 9226;
const REPO = '/home/hatch/workspace/makefun/botarena-build';
const GAME = `file://${REPO}/game/index.html`;
const OUT = `${REPO}/screenshots`;
const SHOTS = [
  ['1-arena.jpg', 'arena'],
  ['2-replay.jpg', 'replay'],
  ['3-leaderboard.jpg', 'leaderboard'],
  ['4-compare.jpg', 'compare'],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForPort(port, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok || res.status === 404) return;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  throw new Error(`port ${port} never came up`);
}

async function main() {
  const mode = process.argv[2] || 'shots';
  mkdirSync(OUT, { recursive: true });
  writeFileSync('/tmp/webgl-policy-botarena.txt', 'hatch-webgl-allowed-domains-v1\nexample.com\n');
  const { execSync } = await import('node:child_process');
  const sha = execSync('sha256sum /tmp/webgl-policy-botarena.txt', { encoding: 'utf8' }).split(' ')[0];
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--no-sandbox',
    '--disable-gpu',
    `--user-data-dir=/tmp/chrome-profile-botarena-${Date.now()}`,
    '--allow-file-access-from-files',
    '--hatch-webgl-allowed-domains-file=/tmp/webgl-policy-botarena.txt',
    `--hatch-webgl-allowed-domains-sha256=${sha}`,
    '--window-size=1280,800',
    '--hide-scrollbars',
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    await waitForPort(PORT);
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('no page target found');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });
    let id = 0;
    const pending = new Map();
    const consoleErrors = [];
    const networkUrls = [];
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== undefined && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(`exception: ${JSON.stringify(msg.params.exceptionDetails).slice(0, 600)}`);
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 600)}`);
      }
      if (msg.method === 'Network.requestWillBeSent') {
        networkUrls.push(msg.params.request.url);
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
    const evalJs = async (expr) => {
      const { result } = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
      if (result?.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails).slice(0, 600));
      return result?.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    if (mode === 'playtest') {
      await runPlaytest(send, evalJs, consoleErrors, networkUrls);
    } else {
      for (const [file, shot] of SHOTS) {
        consoleErrors.length = 0;
        networkUrls.length = 0;
        await send('Page.navigate', { url: `${GAME}?shot=${shot}&seed=7` });
        let ready = false;
        for (let i = 0; i < 60; i += 1) {
          await sleep(500);
          if (await evalJs('window.__shotReady === true')) { ready = true; break; }
        }
        if (!ready) throw new Error(`shot ${shot} never became ready`);
        await sleep(900);
        const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
        writeFileSync(`${OUT}/${file}`, Buffer.from(data, 'base64'));
        const size = statSync(`${OUT}/${file}`).size;
        const external = networkUrls.filter((u) => !u.startsWith('file://'));
        console.log(`wrote ${file} (${size} bytes, limit 262144)${consoleErrors.length ? ` — console issues: ${consoleErrors.join(' | ')}` : ' — no console errors'}${external.length ? ` — EXTERNAL REQUESTS: ${external.join(', ')}` : ' — no external requests'}`);
      }
    }
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
  }
}

async function runPlaytest(send, evalJs, consoleErrors, networkUrls) {
  consoleErrors.length = 0;
  networkUrls.length = 0;
  await send('Page.navigate', { url: `${GAME}` });
  await sleep(1500);
  console.log('app object present:', await evalJs('!!window.__botarena'));
  console.log('seedbar before start:', await evalJs('document.getElementById("arena-seedbar").textContent'));
  // Start a duel via the real button, play a few steps.
  await evalJs('document.getElementById("arena-start").click()');
  await sleep(200);
  console.log('after start status:', await evalJs('document.getElementById("arena-status").textContent'));
  console.log('seedbar after start:', await evalJs('document.getElementById("arena-seedbar").textContent'));
  await evalJs('document.getElementById("arena-fwd").click(); document.getElementById("arena-fwd").click(); document.getElementById("arena-fwd").click();');
  await sleep(200);
  console.log('after 3 steps status:', await evalJs('document.getElementById("arena-status").textContent'));
  console.log('table rows:', await evalJs('document.querySelectorAll("#arena-table tbody tr").length'));
  // Play to the end via the play button, sped up by stepping.
  await evalJs('for (let i = 0; i < 57; i++) document.getElementById("arena-fwd").click();');
  await sleep(200);
  console.log('finished status:', await evalJs('document.getElementById("arena-status").textContent'));
  // Determinism in the page: same seed twice gives the same hash.
  console.log('hash twice:', await evalJs('const b = window.__botarena; const h1 = b.playDuel(b.getBot("sprint"), b.getBot("taktik-v1"), 7).hash; const h2 = b.playDuel(b.getBot("sprint"), b.getBot("taktik-v1"), 7).hash; h1 + " / " + h2 + " equal=" + (h1 === h2)'));
  // Replay screen.
  await evalJs('document.querySelector(\'button[data-screen="replay"]\').click(); document.getElementById("replay-open").click(); document.getElementById("replay-fwd").click();');
  await sleep(200);
  console.log('replay explain:', await evalJs('document.getElementById("replay-explain").textContent.slice(0, 200)'));
  // Leaderboard.
  await evalJs('document.querySelector(\'button[data-screen="leaderboard"]\').click();');
  await sleep(300);
  console.log('leaderboard rows:', await evalJs('document.querySelectorAll("#leaderboard-table tbody tr").length'), '| first row:', await evalJs('document.querySelector("#leaderboard-table tbody tr").textContent'));
  // Compare.
  await evalJs('document.querySelector(\'button[data-screen="compare"]\').click();');
  await sleep(300);
  console.log('compare summary:', await evalJs('document.getElementById("compare-summary").textContent.slice(0, 220)'));
  console.log('changed rows:', await evalJs('document.querySelectorAll("#compare-changed tbody tr").length'));
  // Developer export/import round-trip.
  await evalJs('document.querySelector(\'button[data-screen="developer"]\').click(); document.getElementById("dev-export").click();');
  await sleep(200);
  const exported = await evalJs('document.getElementById("dev-export-text").value.slice(0, 60)');
  console.log('export starts:', exported);
  await evalJs('const t = document.getElementById("dev-export-text").value; document.getElementById("dev-import-text").value = t; document.getElementById("dev-import").click();');
  await sleep(200);
  console.log('import status:', await evalJs('document.getElementById("dev-import-status").textContent'));
  console.log('replay screen after import:', await evalJs('document.getElementById("screen-replay").classList.contains("active")'));
  const external = networkUrls.filter((u) => !u.startsWith('file://'));
  console.log('console errors:', consoleErrors.length ? consoleErrors.join(' | ') : 'none');
  console.log('network requests:', networkUrls.length, '| external:', external.length ? external.join(', ') : 'none');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
