/* global process, fetch, WebSocket, console, Buffer, setTimeout */
// Screenshots and frame times of the running game, from headless Chrome on the real GPU.
//
//   node scripts/shoot.mjs --out shots/a.png --url "/?course=meadow&hole=3&nointro" [options]
//
//   --base   http://localhost:5173   the dev server
//   --url    path + query            (repeatable: one picture each, numbered -1, -2, ...)
//   --out    file.png
//   --size   1600x900
//   --wait   seconds to let the scene settle (default 6)
//   --quality low|medium|high|ultra  (default ultra)
//   --eval   JavaScript run before the picture (may be async; `game` is the Game object).
//            A returned string is printed. Then --after seconds pass (default 0.5).
//   --perf   seconds: also measure GPU-synced frame times, printed as avg / p95 ms
//   --settings '{"movingSun":false}' extra settings
//   --hud 0  hides the HTML overlay
//
// No dependencies: it speaks the DevTools protocol over Node's own WebSocket.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const args = { url: [] };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k === 'url') args.url.push(process.argv[i + 1]);
  else args[k] = process.argv[i + 1];
}
const base = args.base ?? 'http://localhost:5173';
const urls = args.url.length ? args.url : ['/'];
const [W, H] = (args.size ?? '1600x900').split('x').map(Number);
const out = resolve(args.out ?? 'shot.png');
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

const chrome = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((p) => p && existsSync(p));
if (!chrome) throw new Error('No Chrome or Edge found (set CHROME)');

const dir = mkdtempSync(join(tmpdir(), 'ppp-shoot-'));
const port = 9300 + Math.floor(Math.random() * 600);
const proc = spawn(
  chrome,
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${dir}`,
    `--window-size=${W},${H}`,
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let ws;
let id = 0;
const waiting = new Map();
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const n = ++id;
    waiting.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });

let failed = false;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(0.25);
    target = await fetch(`http://127.0.0.1:${port}/json`)
      .then((r) => r.json())
      .then((l) => l.find((t) => t.type === 'page'))
      .catch(() => null);
  }
  if (!target) throw new Error('Chrome did not start');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  const seen = new Set();
  const note = (s) => {
    if (seen.has(s)) return;
    seen.add(s);
    console.log(s);
  };
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) {
      const w = waiting.get(d.id);
      waiting.delete(d.id);
      if (d.error) w?.rej(new Error(d.error.message));
      else w?.res(d.result);
    } else if (d.method === 'Runtime.exceptionThrown') {
      const e = d.params.exceptionDetails;
      note(`[exception] ${e.exception?.description ?? e.text}`.slice(0, 1500));
      failed = true;
    } else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) {
      note(
        `[${d.params.type}] ${d.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`.slice(0, 2500),
      );
    }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: Number(args.dpr ?? 1),
    mobile: false,
  });
  const settings = { quality: args.quality ?? 'ultra', ...JSON.parse(args.settings ?? '{}') };
  // Settings are read from localStorage at boot.
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `try { const k = 'ppp.settings.v1'; const s = JSON.parse(localStorage.getItem(k) || '{}');
      localStorage.setItem(k, JSON.stringify(Object.assign(s, ${JSON.stringify(settings)}))); } catch {}`,
  });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      console.log('[eval failed]', r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      failed = true;
    }
    return r.result?.value;
  };
  mkdirSync(dirname(out), { recursive: true });
  for (let u = 0; u < urls.length; u++) {
    await send('Page.navigate', { url: base + urls[u] });
    for (let i = 0; i < 240; i++) {
      await sleep(0.25);
      if (await run(`!!(window.game && window.game.state !== 'boot')`)) break;
    }
    await sleep(Number(args.wait ?? 6));
    if (args.hud === '0')
      await run(`(() => { const s = document.createElement('style');
        s.textContent = 'body *:not(#game-canvas):not(:has(#game-canvas)) { visibility: hidden !important }';
        document.head.append(s); })()`);
    if (args.eval) {
      const v = await run(`(async () => { ${args.eval} })()`);
      if (v !== undefined) console.log('[eval]', typeof v === 'string' ? v : JSON.stringify(v));
      await sleep(Number(args.after ?? 0.5));
    }
    if (args.perf) {
      // Render back to back with a one-pixel read after each frame, so the GPU has really finished.
      const r = await run(`(async () => {
        const R = game.renderer, gl = R.gl.getContext(), px = new Uint8Array(4), t = [];
        const end = performance.now() + ${Number(args.perf)} * 1000;
        while (performance.now() < end) {
          for (let i = 0; i < 10; i++) {
            const a = performance.now();
            if (game.scene) game.scene.update(1 / 60);
            R.render(1 / 60);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            t.push(performance.now() - a);
          }
          await new Promise((r) => setTimeout(r, 0));
        }
        t.sort((a, b) => a - b);
        const sum = t.reduce((a, b) => a + b, 0);
        return 'avg ' + (sum / t.length).toFixed(2) + ' ms, median ' + t[t.length >> 1].toFixed(2) +
          ' ms, p95 ' + t[Math.floor(t.length * 0.95)].toFixed(2) + ' ms over ' + t.length + ' frames';
      })()`);
      console.log(`[perf] ${urls[u]} ${settings.quality} ${W}x${H}: ${r}`);
    }
    const { data } = await send('Page.captureScreenshot', { format: out.endsWith('.jpg') ? 'jpeg' : 'png' });
    const file = urls.length > 1 ? out.replace(/(\.\w+)$/, `-${u + 1}$1`) : out;
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`[shot] ${file}`);
  }
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  try {
    await Promise.race([send('Browser.close'), sleep(2)]);
  } catch {
    // Already gone.
  }
  proc.kill();
  await sleep(0.5);
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Chrome may hold a file a moment longer; it is only a temp folder.
  }
}
process.exit(failed ? 1 : 0);
