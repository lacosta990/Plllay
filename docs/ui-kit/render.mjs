#!/usr/bin/env node
/*
 * Renders UI kit fixtures to PNG using Chrome DevTools Protocol.
 *
 * Usage:
 *   node render.mjs --list
 *   node render.mjs --fixture play-panel-paused --scale 2
 *   node render.mjs --all --scale 2 --out out
 *
 * No npm packages are required. Node 22+ (built-in WebSocket) and Chrome/Chromium.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = { scale: 2, out: 'out' };
let all = false;
let list = false;
let fixtureArg = null;
let groupArg = null;

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--all') all = true;
  else if (a === '--list') list = true;
  else if (a === '--fixture') fixtureArg = args[++i];
  else if (a === '--scale') opt.scale = Number(args[++i]);
  else if (a === '--out') opt.out = args[++i];
  else if (a === '--group') groupArg = args[++i];
  else if (a === '--help' || a === '-h') {
    console.log('Usage: node render.mjs [--all] [--fixture ID] [--group NAME] [--scale N] [--out DIR] [--list]');
    process.exit(0);
  } else {
    console.error('Unknown argument: ' + a);
    process.exit(1);
  }
}
if (!Number.isFinite(opt.scale) || opt.scale <= 0) {
  console.error('--scale must be a positive number');
  process.exit(1);
}

function chromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('Chrome/Chromium not found. Set CHROME_PATH.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJsonList(port, timeoutMs = 12000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch (e) {}
    await sleep(120);
  }
  throw new Error('Chrome remote debugging did not start');
}

function cdpClient(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
      else resolve(msg.result);
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket error')), { once: true });
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  return { ready, send, close: () => ws.close() };
}

async function main() {
  const chrome = chromePath();
  const port = 9300 + Math.floor(Math.random() * 600);
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-kit-chrome-'));
  const proc = spawn(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--disable-extensions',
    '--disable-background-networking',
    '--no-first-run',
    '--no-default-browser-check',
    '--allow-file-access-from-files',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + userDir,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'ignore'] });

  let client;
  try {
    const page = await waitForJsonList(port);
    client = cdpClient(page.webSocketDebuggerUrl);
    await client.ready;
    await client.send('Page.enable');
    await client.send('Runtime.enable');

    async function navigate(url) {
      await client.send('Page.navigate', { url });
      for (let i = 0; i < 80; i++) {
        try {
          const r = await client.send('Runtime.evaluate', {
            expression: 'window.__uiKitReady === true',
            returnByValue: true
          });
          if (r && r.result && r.result.value === true) return;
        } catch (e) {}
        await sleep(60);
      }
      throw new Error('Fixture did not become ready: ' + url);
    }

    async function evaluateJson(expression) {
      const r = await client.send('Runtime.evaluate', { expression, returnByValue: true });
      return r && r.result ? r.result.value : undefined;
    }

    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 760, height: 760, deviceScaleFactor: 1, mobile: true,
      screenWidth: 760, screenHeight: 760
    });
    await client.send('Page.navigate', { url: pathToFileURL(path.join(HERE, 'render.html')).href });
    await sleep(400);
    const fixturesRaw = await evaluateJson('JSON.stringify((window.UI_KIT_FIXTURES || []).map(f => ({id:f.id, group:f.group, title:f.title, width:f.width, height:f.height})))');
    const fixtures = JSON.parse(fixturesRaw || '[]');
    if (!fixtures.length) throw new Error('No fixtures found');

    if (list) {
      fixtures.forEach((f) => console.log(f.group + '\t' + f.id + '\t' + f.width + 'x' + f.height + '\t' + f.title));
      return;
    }

    let selected = fixtures;
    if (fixtureArg) selected = fixtures.filter((f) => f.id === fixtureArg);
    if (groupArg) selected = selected.filter((f) => f.group === groupArg);
    if (!fixtureArg && !all && !groupArg) all = true;
    if (!all && !fixtureArg && !groupArg) selected = [];
    if (!selected.length) throw new Error('No matching fixtures');

    const outRoot = path.resolve(HERE, opt.out);
    fs.mkdirSync(outRoot, { recursive: true });
    const wd = await client.send('Page.getLayoutMetrics');
    void wd;

    for (const f of selected) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: f.width,
        height: f.height,
        deviceScaleFactor: opt.scale,
        mobile: true,
        screenWidth: f.width,
        screenHeight: f.height
      });
      const url = pathToFileURL(path.join(HERE, 'render.html')).href + '?fixture=' + encodeURIComponent(f.id);
      await navigate(url);
      await sleep(80);
      const shot = await client.send('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: false
      });
      const suffix = 'x' + String(opt.scale).replace('.', '_');
      const file = path.join(outRoot, f.id + '@' + suffix + '.png');
      fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
      console.log(f.id + ' -> ' + path.relative(HERE, file));
    }
  } finally {
    try { client?.close(); } catch (e) {}
    try { proc.kill('SIGTERM'); } catch (e) {}
    await sleep(150);
    try { fs.rmSync(userDir, { recursive: true, force: true }); } catch (e) {}
  }
}

main().catch((e) => {
  console.error(e.stack || String(e));
  process.exit(1);
});
