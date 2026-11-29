// Layout audit via CDP: report overflow and key boxes.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2];
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9800 + Math.floor(Math.random() * 150);
const profile = mkdtempSync(join(tmpdir(), 'radar-audit-'));
const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1440,900', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getWs() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); return (await r.json()).webSocketDebuggerUrl; } catch { await sleep(250); }
  }
  throw new Error('no chrome');
}
const ws = new WebSocket(await getWs());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
function send(method, params = {}) { return new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })); }); }
await send('Runtime.enable'); await send('Page.enable');
const t = await send('Target.createTarget', { url: 'about:blank' });
const a = await send('Target.attachToTarget', { targetId: t.result.targetId, flatten: true });
const s = a.result.sessionId;
function sendTo(method, params = {}) { return new Promise((res) => { const mid = ++id; pending.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params, sessionId: s })); }); }
await sendTo('Runtime.enable'); await sendTo('Page.enable');
await sendTo('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sendTo('Page.navigate', { url });
await sleep(2500);
const expr = `(() => {
  const box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), e.scrollWidth, e.scrollHeight]; };
  const over = [...document.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible').slice(0, 8).map((e) => (e.className || e.tagName) + ' ' + e.scrollWidth + '/' + e.clientWidth);
  return {
    viewport: [innerWidth, innerHeight],
    body: [document.body.scrollWidth, document.body.scrollHeight],
    table: box('.tablewrap'),
    detail: box('.detail'),
    top: box('.top'),
    side: box('.side'),
    rows: document.querySelectorAll('#rows tr').length,
    firstRow: box('#rows tr'),
    th: getComputedStyle(document.querySelector('thead th')).fontSize,
    td: getComputedStyle(document.querySelector('td.name b')).fontSize,
    over,
  };
})()`;
const r = await sendTo('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(JSON.stringify(r.result?.result?.value, null, 2));
ws.close(); proc.kill(); process.exit(0);