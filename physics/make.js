#!/usr/bin/env node
// 물리 법칙 릴스 제작 (무음)
//   node physics/make.js --law 1            1 최단 시간 곡선, 2 진자 파동, 3 카오스
//   node physics/make.js --law 1 --still 2.5   한 프레임만 PNG 로
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FONT, INK, raster, text } from '../src/type.js';
import { FPS, LAWS, SUB, VIEW } from './laws.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({ options: { law: { type: 'string', default: '1' }, still: { type: 'string' }, lite: { type: 'boolean', default: process.env.RENDER_LITE === '1' }, out: { type: 'string' } } });
const make = LAWS[Number(a.law) - 1];
if (!make) throw new Error(`--law 는 1~${LAWS.length}`);
const law = make();
const FR = Math.round(law.duration * FPS);
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-'));
const outDir = path.resolve(a.out ?? path.join(ROOT, 'out', 'physics', law.id));

function writeScene() {
  const n = (v) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(6)));
  const zmax = Math.max(1.3, ...law.ribbons.map((r) => r.zc + r.hd + 0.02), ...law.pegs.map((p) => p[3] + 0.02));
  const L = [`video 1080 1920 ${FPS} ${FR} ${SUB}`, `view ${VIEW.w} ${VIEW.lift} ${VIEW.zp} ${zmax}`];
  for (const r of law.ribbons) L.push(`ribbon ${r.pts.length} ${r.hh} ${r.zc} ${r.hd} ${r.color} ${r.seed} ${r.pts.map((p) => p.map(n).join(' ')).join(' ')}`);
  for (const p of law.pegs) L.push(`peg ${p.join(' ')}`);
  for (const b of law.balls) L.push(`ball ${b.r} ${b.color}`);
  for (const r of law.rods) L.push(`rod ${r.r} ${r.kind}`);
  law.text.forEach((d, i) => { // 벽에 인쇄된 글자. 큰 두 줄뿐
    const w = 1600; const h = 420;
    fs.writeFileSync(path.join(work, `t${i}.rgba`), raster(ROOT, w, h, d.lines.map((s, k) => text(w / 2, 165 + k * 178, 168, s, { fill: INK, font: FONT.B, anchor: 'middle', track: -0.015 })).join('')));
    L.push(`decal t${i}.rgba ${w} ${h} -4.6 6.75 9.2 ${n((9.2 * h) / w)} ${d.t0} ${d.t1} ${d.fade}`);
  });
  if (law.paint) { fs.writeFileSync(path.join(work, 'ink.bin'), Buffer.from(Float32Array.from(law.paint.flat()).buffer)); L.push(`ink ink.bin ${law.decay ?? 0}`); }
  const v = [];
  for (let f = 0; f < FR; f++) {
    v.push(...law.fills(f / FPS));
    for (let s = 0; s <= SUB; s++) { const p = law.frame((f + (s / SUB) * 0.5) / FPS); for (const b of p.balls) v.push(...b); for (const r of p.rods) v.push(...r); } // 180도 셔터
  }
  fs.writeFileSync(path.join(work, 'tracks.bin'), Buffer.from(Float32Array.from(v).buffer));
  L.push('tracks tracks.bin');
  fs.writeFileSync(path.join(work, 'scene.txt'), `${L.join('\n')}\n`);
}
function renderer() {
  const src = path.join(ROOT, 'physics', 'render.cpp'); const bin = path.join(ROOT, '.cache', 'physics');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(src).mtimeMs) { fs.mkdirSync(path.dirname(bin), { recursive: true }); execFileSync(process.env.CXX ?? 'g++', ['-O3', '-march=native', '-ffast-math', '-std=c++17', '-pthread', src, '-o', bin], { stdio: 'inherit' }); }
  return bin;
}
const scene = path.join(work, 'scene.txt');
function still(t, file, scale = 1) {
  const f = Math.min(FR - 1, Math.round(t * FPS));
  const raw = execFileSync(renderer(), [scene, '--scale', String(scale), '--spp', '16', '--from', String(f), '--to', String(f + 1)], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${1080 * scale}x${1920 * scale}`, '-i', '-', '-q:v', '2', file], { input: raw });
}

try {
  writeScene();
  fs.mkdirSync(outDir, { recursive: true });
  if (a.still) for (const t of a.still.split(',')) still(Number(t), path.join(outDir, `still-${t}.png`), a.lite ? 0.5 : 1);
  else {
    const scale = a.lite ? 0.5 : 1; const t0 = Date.now(); const mp4 = path.join(outDir, 'reel.mp4');
    const r = spawn(renderer(), [scene, '--scale', String(scale), '--spp', a.lite ? '8' : '10'], { stdio: ['ignore', 'pipe', 'inherit'] });
    // 소리는 없다. 업로드 호환을 위해 빈 오디오 트랙만 넣는다
    const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${1080 * scale}x${1920 * scale}`, '-framerate', String(FPS), '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', `${a.lite ? 'scale=1080:1920:flags=lanczos,' : ''}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-g', '60',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '96k', '-t', String(law.duration), '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
    r.stdout.pipe(f.stdin);
    const done = (p, name) => new Promise((ok, no) => { p.on('error', no); p.on('close', (c) => (c === 0 ? ok() : no(new Error(`${name} 종료 코드 ${c}`)))); });
    await Promise.all([done(r, '렌더러'), done(f, 'ffmpeg')]);
    fs.writeFileSync(path.join(outDir, 'caption.txt'), `${law.caption}\n`);
    console.log(`완료 ${path.relative(process.cwd(), mp4)} (${((Date.now() - t0) / 1000).toFixed(0)}초, ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB)`);
  }
} finally { fs.rmSync(work, { recursive: true, force: true }); }
