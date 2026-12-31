// 헤드리스 Chromium(Three.js) 에서 프레임을 받아 ffmpeg 로 MP4 를 만든다
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { FPS } from './director.js';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png' };
export function serve({ port = 0, bundle, rec, onFrame } = {}) {
  const s = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); if (req.method === 'POST' && url.pathname === '/__frame') { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => onFrame(Buffer.concat(c)).then(() => res.end('ok'), (e) => res.writeHead(500).end(String(e)))); return; }
    if (url.pathname === '/__bundle') return res.end(bundle); if (url.pathname === '/__rec') return res.end(rec); if (url.pathname === '/favicon.ico') return res.writeHead(204).end(); let f = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname))); if (!f.startsWith(ROOT + path.sep) || path.relative(ROOT, f).split(path.sep).some((p) => p.startsWith('.'))) return res.writeHead(403).end(); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (e, d) => (e ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' }).end(d)));
  }); return new Promise((ok) => s.listen(port, '127.0.0.1', () => ok(s)));
}
export function bundleOf(st, streak = 1) {
  const { run, tl, plan } = st; const r3 = (v) => Math.round(v * 1e3) / 1e3;
  return { bundle: JSON.stringify({ course: st.course, cast: st.cast, m: st.m, hook: st.hook, champion: st.champion, colors: st.colors, streak, plan: { cam: plan.cam, top: plan.top, alive: plan.alive }, tl: { ...tl, table: plan.states }, run: { n: run.n, finish: run.finish, finishAt: Array.from(run.finishAt), out: Array.from(run.out), gates: run.gates.map(({ open, close }) => ({ open, close })), events: run.events.filter((e) => e.j > 1.5).map((e) => [r3(e.t), e.kind, e.a, e.b, r3(e.j), r3(e.x), r3(e.y), r3(e.z)]) } }), rec: Buffer.from(run.rec.buffer, run.rec.byteOffset, run.rec.byteLength) };
}
const browserPath = () => process.env.CHROMIUM_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined); // 없으면 playwright 가 설치한 것을 쓴다
export async function openRenderer(st, { streak = 1, scale = 1 } = {}) {
  let sink = async () => {}; const server = await serve({ ...bundleOf(st, streak), onFrame: (b) => sink(b) }); const browser = await chromium.launch({ executablePath: browserPath(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }).catch((e) => { server.close(); throw e; });
  const close = async () => { await browser.close(); server.close(); };
  try {
    const page = await browser.newPage({ viewport: { width: 540, height: 960 } }); page.on('pageerror', (e) => console.error('[page]', e)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) console.error('[page]', m.text()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/render/?scale=${scale}`); await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 180000 }); const err = await page.evaluate(() => window.__error); if (err) throw new Error(err);
    const still = async (f, type = 'image/png') => Buffer.from((await page.evaluate(([k, t]) => window.__still(k, t), [f, type])).split(',')[1], 'base64');
    const video = async (wav, file, log = () => {}) => {
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${1080 * scale}x${1920 * scale}`, '-framerate', String(FPS), '-i', '-', '-i', wav, '-map', '0:v', '-map', '1:a', '-vf', 'scale=1080:1920:in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-g', '60', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-t', String(st.tl.duration), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
      let dead = null; ff.stdin.on('error', (e) => { dead ??= e; }); const done = new Promise((ok, no) => ff.on('close', (c) => (c === 0 ? ok() : no(new Error(`ffmpeg 종료 코드 ${c}`))))); done.catch((e) => { dead ??= e; }); sink = async (b) => { if (dead) throw dead; if (!ff.stdin.write(b)) await new Promise((r) => { const go = () => { ff.stdin.off('drain', go); ff.off('close', go); r(); }; ff.stdin.on('drain', go); ff.on('close', go); }); };
      const t0 = Date.now(); for (let f = 0; f < st.tl.frames; f++) { await page.evaluate((k) => window.__frame(k), f); if (dead) throw dead; if (f % 60 === 59) log(`${f + 1}/${st.tl.frames} 프레임 (${((f + 1) / ((Date.now() - t0) / 1000)).toFixed(2)} fps)`); } ff.stdin.end(); await done;
    };
    return { still, video, close };
  } catch (e) { await close(); throw e; }
}
