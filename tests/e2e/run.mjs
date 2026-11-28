// End-to-end test: drives headless Chrome over the DevTools protocol with Node's built-in WebSocket.
// No npm dependencies. Starts its own static server, runs every flow at desktop and phone sizes,
// and writes screenshots to tests/e2e/shots/.
//   node tests/e2e/run.mjs            (CHROME=/path/to/chrome to override the browser)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SHOTS = join(ROOT, 'tests/e2e/shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain' };

function serve() {
  const srv = createServer(async (req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
    if (p.includes('..')) { res.writeHead(403).end(); return; }
    const f = join(ROOT, p || 'index.html');
    try { const body = await readFile(f.endsWith('/') ? f + 'index.html' : f); res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' }).end(body); }
    catch { res.writeHead(404).end('nf'); }
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

function findChrome() {
  const c = [process.env.CHROME, 'google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser'].filter(Boolean);
  for (const x of c) if (x.includes('/') ? existsSync(x) : true) return c.find(Boolean) === x ? x : x;
  return 'google-chrome-stable';
}

async function launch() {
  const prof = await mkdtemp(join(tmpdir(), 'fnfrb-e2e-'));
  const bin = findChrome();
  const proc = spawn(bin, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${prof}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    const t = setTimeout(() => rej(new Error('Chrome did not start (set CHROME=/path/to/chrome)')), 15000);
    proc.stderr.on('data', d => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) { clearTimeout(t); res(m[1]); } });
    proc.on('error', e => { clearTimeout(t); rej(e); });
  });
  return { proc, wsUrl, prof };
}

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); this.on = []; ws.onmessage = e => this.msg(JSON.parse(e.data)); }
  static open(url) { return new Promise((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(new CDP(ws)); ws.onerror = rej; }); }
  msg(m) { if (m.id && this.wait.has(m.id)) { const { res, rej } = this.wait.get(m.id); this.wait.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else for (const f of this.on) f(m); }
  send(method, params = {}, sessionId) { const id = ++this.id; this.ws.send(JSON.stringify({ id, method, params, sessionId })); return new Promise((res, rej) => this.wait.set(id, { res, rej })); }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const srv = await serve();
  const base = process.env.E2E_BASE || `http://127.0.0.1:${srv.address().port}/`; // E2E_BASE=https://… tests a published copy
  const { proc, wsUrl, prof } = await launch();
  const cdp = await CDP.open(wsUrl);
  await rm(SHOTS, { recursive: true, force: true }); await mkdir(SHOTS, { recursive: true });
  const errors = [];
  let passed = 0, failed = 0;

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: sid } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sid);
  cdp.on.push(m => {
    if (m.sessionId !== sid) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/fonts\.g/.test(m.params.entry.url || '')) errors.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
  });
  await s('Runtime.enable'); await s('Page.enable'); await s('Log.enable');

  const ev = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (expr, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(50); } throw new Error('timed out waiting for: ' + expr); };
  const goto = async url => { await s('Page.navigate', { url }); await until('document.body && document.body.dataset.ready === "1"', 10000); };
  const shot = async name => { const { data } = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await writeFile(join(SHOTS, name + '.png'), Buffer.from(data, 'base64')); };
  const center = async sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('no ' + ${JSON.stringify(sel)}); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
  const mouse = (type, x, y, extra = {}) => s('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse', ...extra });
  const click = async sel => { const p = await center(sel); await mouse('mouseMoved', p.x, p.y, { buttons: 0 }); await mouse('mousePressed', p.x, p.y); await mouse('mouseReleased', p.x, p.y); await sleep(60); };
  const drag = async (fromSel, toSel) => {
    const a = await center(fromSel); const b = await ev(`(() => { const r = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
    await mouse('mouseMoved', a.x, a.y, { buttons: 0 }); await mouse('mousePressed', a.x, a.y);
    for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10); await sleep(16); }
    // The target may have been off-screen: hover at the top edge until the page auto-scrolls it into view.
    const tgt = () => ev(`(() => { const r = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
    let c = await tgt();
    const topH = await ev(`document.querySelector('.topbar').getBoundingClientRect().bottom`);
    for (let k = 0; k < 120 && (c.y < topH + 40 || c.y > await ev('innerHeight')); k++) { await mouse('mouseMoved', c.x, c.y < topH + 40 ? topH + 8 : (await ev('innerHeight')) - 8); await sleep(30); c = await tgt(); }
    // Leave the edge zone so scrolling stops, then aim at the slot's settled position.
    for (let k = 0; k < 3; k++) { c = await tgt(); await mouse('mouseMoved', c.x, Math.max(c.y, topH + 90)); await sleep(60); }
    c = await tgt(); await mouse('mouseMoved', c.x, c.y); await sleep(40);
    await mouse('mouseReleased', c.x, c.y); await sleep(80);
  };
  const touchDrag = async (fromSel, toSel, hold = 0) => {
    const a = await center(fromSel); const b = await ev(`(() => { const r = document.querySelector(${JSON.stringify(toSel)}).getBoundingClientRect(); return { x: r.x + r.width/2, y: r.y + r.height/2 }; })()`);
    await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
    if (hold) await sleep(hold);
    for (let i = 1; i <= 10; i++) { await s('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }] }); await sleep(16); }
    await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(120);
  };
  const slots = () => ev(`JSON.parse(localStorage.getItem('fnfrb.current.v1')||'{}').slots`);
  const resetState = () => ev(`localStorage.clear(); location.hash = ''; true`);

  async function t(name, fn) {
    try { await fn(); passed++; console.log('  ✔ ' + name); }
    catch (e) { failed++; console.log('  ✖ ' + name + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n    ')); await shot('FAIL-' + name.replace(/\W+/g, '_')).catch(() => {}); }
  }

  const sizes = [
    { name: 'desktop', width: 1400, height: 1000, mobile: false },
    { name: 'tablet', width: 820, height: 1180, mobile: true },
    { name: 'phone', width: 390, height: 844, mobile: true },
  ];

  for (const vp of sizes) {
    console.log(`\n${vp.name} ${vp.width}x${vp.height}`);
    await s('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
    await s('Emulation.setTouchEmulationEnabled', { enabled: vp.mobile, maxTouchPoints: vp.mobile ? 5 : 1 });
    await goto(base); await resetState(); await goto(base);

    await t('library renders 100 cards and no horizontal scroll', async () => {
      assert.equal(await ev(`document.querySelectorAll('#grid .fc').length`), 100);
      assert.equal(await ev(`document.querySelectorAll('#lineup .slot').length`), 5);
      assert.ok(await ev(`document.documentElement.scrollWidth <= innerWidth + 1`), 'page scrolls sideways');
      await shot(`${vp.name}-01-start`);
    });

    await t('search and filters narrow the library', async () => {
      await ev(`(() => { const q = document.querySelector('#q'); q.value = 'heavyweight'; q.dispatchEvent(new Event('input')); })()`);
      await until(`document.querySelector('#cnt').textContent.includes(' of ')`);
      const n = await ev(`document.querySelectorAll('#grid .fc').length`);
      assert.ok(n > 0 && n < 100);
      await ev(`(() => { const f = document.querySelector('#fStyle'); f.value = 'Slugger'; f.dispatchEvent(new Event('change')); })()`);
      const m = await ev(`document.querySelectorAll('#grid .fc').length`);
      assert.ok(m > 0 && m <= n);
      await ev(`(() => { const q = document.querySelector('#q'); q.value = 'zzzz'; q.dispatchEvent(new Event('input')); })()`);
      await until(`!document.querySelector('#noHits').classList.contains('hidden')`);
      await click('#noHits [data-act="reset-filters"]');
      assert.equal(await ev(`document.querySelectorAll('#grid .fc').length`), 100);
    });

    await t('tap + adds fighters; duplicates and overflow are refused', async () => {
      for (let i = 1; i <= 6; i++) await click(`#grid .fc:nth-child(${i}) .add`);
      const sl = await slots();
      assert.equal(sl.filter(Boolean).length, 5);
      assert.equal(await ev(`document.querySelectorAll('#grid .fc.in').length`), 5);
      assert.match(await ev(`document.querySelector('#toast').textContent`), /full/);
      await shot(`${vp.name}-02-full`);
    });

    await t('remove and reorder with buttons and keyboard', async () => {
      const before = await slots();
      await click('#lineup [data-slot="1"] .x');
      assert.equal((await slots())[1], null);
      if (!vp.mobile) {
        await click('#lineup [data-slot="0"] [data-act="right"]');
        const after = await slots();
        assert.equal(after[1], before[0]);
      }
      await ev(`document.querySelector('#lineup .slot.filled').focus()`);
      const first = await ev(`document.querySelector('#lineup .slot.filled').dataset.slot`);
      await s('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
      await sleep(60);
      assert.equal((await slots())[+first], null);
    });

    await t(vp.mobile ? 'touch: drag between slots swaps them' : 'mouse: drag card onto a slot, and between slots', async () => {
      await ev(`localStorage.clear(); true`); await goto(base + '#'); await ev(`document.querySelector('[data-act=clear]').click(); true`);
      await click('#grid .fc:nth-child(1) .add'); await click('#grid .fc:nth-child(2) .add');
      const s0 = await slots();
      if (vp.mobile) {
        await touchDrag('#lineup [data-slot="0"]', '#lineup [data-slot="3"]');
        const s1 = await slots(); assert.equal(s1[3], s0[0]); assert.equal(s1[0], null);
        await touchDrag('#grid .fc:nth-child(5)', '#lineup [data-slot="4"]', 450);
        assert.ok((await slots())[4], 'held touch drag from the library fills the slot');
      } else {
        await drag('#grid .fc:nth-child(14)', '#lineup [data-slot="4"]');
        const s1 = await slots(); const want14 = await ev(`document.querySelector("#grid .fc:nth-child(14)").dataset.id`); assert.equal(s1[4], want14, 'drag from below the fold auto-scrolls to the lineup');
        await drag('#lineup [data-slot="0"]', '#lineup [data-slot="2"]');
        const s2 = await slots(); assert.equal(s2[2], s0[0]);
        await drag('#lineup [data-slot="2"]', '#grid');
        assert.equal((await slots())[2], null, 'dragging out of the lineup removes');
      }
      await shot(`${vp.name}-03-dragged`);
    });

    await t('spotlight / RPG sheet opens', async () => {
      await click('#grid .fc:nth-child(3)');
      const id = await ev(`document.querySelector('#grid .fc:nth-child(3)').dataset.id`);
      if (vp.width <= 860) {
        await until(`!document.querySelector('#modal').classList.contains('hidden')`);
        assert.equal(await ev(`document.querySelector('#modal .sheet').dataset.id`), id);
        await shot(`${vp.name}-04-sheet`);
        await click('#modal .close');
        assert.ok(await ev(`document.querySelector('#modal').classList.contains('hidden')`));
      } else {
        assert.equal(await ev(`document.querySelector('#spot .sheet').dataset.id`), id);
        assert.equal(await ev(`document.querySelectorAll('#spot .bar.big').length`), 6);
      }
    });

    await t('name, save, edit, duplicate and delete a roster', async () => {
      await ev(`(() => { const n = document.querySelector('#rname'); n.value = 'E2E Corner ${vp.name}'; n.dispatchEvent(new Event('input')); })()`);
      await click('[data-act="save"]');
      assert.equal(await ev(`JSON.parse(localStorage.getItem('fnfrb.rosters.v1')).length`), 1);
      assert.equal(await ev(`document.querySelector('#saveBtn').textContent`), 'Save changes');
      await click('#grid .fc:nth-child(10) .add');
      await click('[data-act="save"]');
      const saved = await ev(`JSON.parse(localStorage.getItem('fnfrb.rosters.v1'))`);
      assert.equal(saved.length, 1, 'save updates in place');
      assert.ok(saved[0].slots.includes(await ev(`document.querySelector('#grid .fc:nth-child(10)').dataset.id`)));
      await click('#navSaved');
      await until(`!document.querySelector('#viewSaved').classList.contains('hidden')`);
      assert.equal(await ev(`document.querySelectorAll('#savedList .sv').length`), 1);
      await click('#savedList [data-act="dupe"]');
      assert.equal(await ev(`document.querySelectorAll('#savedList .sv').length`), 2);
      await shot(`${vp.name}-05-saved`);
      await click('#savedList .sv:first-child [data-act="del"]');
      assert.equal(await ev(`document.querySelectorAll('#savedList .sv').length`), 1);
      await click('#toast [data-act="undo"]');
      assert.equal(await ev(`document.querySelectorAll('#savedList .sv').length`), 2, 'undo restores');
      await click('#savedList .sv:last-child [data-act="load"]');
      await until(`!document.querySelector('#viewBuild').classList.contains('hidden')`);
      assert.match(await ev(`document.querySelector('#rname').value`), /E2E Corner/);
    });

    await t('share link reproduces the roster in a fresh session', async () => {
      await click('[data-act="share"]');
      const url = await ev(`document.querySelector('#shareUrl').value`);
      const want = await slots();
      await click('#modal .close');
      await ev(`localStorage.clear(); true`);
      await goto('about:blank'.replace('about:blank', base)); // load app without the hash first
      await goto(url);
      assert.deepEqual(await slots(), want);
      assert.match(await ev(`document.querySelector('#rname').value`), /E2E Corner/);
      await goto(base + '#r=Ghosts&f=not-a-boxer,' + want.filter(Boolean)[0]);
      await until(`/no longer/.test(document.querySelector('#toast').textContent)`, 3000);
      assert.equal((await slots()).filter(Boolean).length, 1);
    });

    await t('Corner-man builds a themed team and fills open slots', async () => {
      await click('[data-act="theme"][data-theme="knockout"]');
      await until(`document.querySelector('#log [data-act="ai-use"]')`);
      await click('#log .msg:last-child [data-act="ai-use"]');
      assert.equal((await slots()).filter(Boolean).length, 5);
      await click('#lineup [data-slot="2"] .x'); await click('#lineup [data-slot="4"] .x');
      await ev(`(() => { document.querySelector('#askIn').value = 'who should I add?'; document.querySelector('#askForm').requestSubmit(); })()`);
      await until(`document.querySelector('#log .msg:last-child [data-act="ai-fill"]')`);
      assert.ok(await ev(`document.querySelectorAll('#log .msg:last-child .pick').length`) >= 1);
      await click('#log .msg:last-child [data-act="ai-fill"]');
      assert.equal((await slots()).filter(Boolean).length, 5);
      await ev(`(() => { document.querySelector('#askIn').value = 'mexican legends'; document.querySelector('#askForm').requestSubmit(); })()`);
      await until(`/Mexico|MX/.test(document.querySelector('#log .msg:last-child').textContent)`);
      await ev(`document.querySelector('#ai').scrollIntoView({block:'start'}); true`); await sleep(150);
      await shot(`${vp.name}-06-ai`);
    });

    await t('no horizontal overflow with a full roster', async () => {
      await ev(`scrollTo(0,0); true`); await sleep(100);
      assert.ok(await ev(`document.documentElement.scrollWidth <= innerWidth + 1`));
      await shot(`${vp.name}-07-final`);
    });
  }

  await t('no console errors or failed requests', async () => { assert.deepEqual(errors, []); });

  console.log(`\n${passed} passed, ${failed} failed · screenshots in tests/e2e/shots/`);
  await cdp.send('Browser.close').catch(() => {});
  proc.kill(); srv.close();
  await rm(prof, { recursive: true, force: true }).catch(() => {});
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(1); });
