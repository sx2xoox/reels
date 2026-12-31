// 충돌 기록만으로 만드는 48kHz 스테레오 소리. 녹음 파일은 쓰지 않는다. 소리는 부딪힌 캐릭터의 재질을 따른다
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { FPS } from '../director.js';
import { makeRng } from '../rng.js';
import { KIND, stateAt } from '../sim.js';

export const SR = 48000; const TAU = 2 * Math.PI;
// [주파수, 세기, 감쇠(초)] 와 타격 잡음의 길이·세기
export const VOICE = {
  wood: { modes: [[610, 1, 0.04], [1280, 0.5, 0.022], [2240, 0.22, 0.012]], noise: [0.004, 0.5], gain: 0.5 }, // 톡
  ceramic: { modes: [[1480, 1, 0.026], [2890, 0.6, 0.016], [4620, 0.34, 0.01]], noise: [0.0015, 0.6], gain: 0.42 }, // 딱
  enamel: { modes: [[1960, 1, 0.05], [3720, 0.45, 0.03], [5900, 0.22, 0.014]], noise: [0.0014, 0.4], gain: 0.36 },
  glass: { modes: [[3130, 1, 0.13], [5270, 0.55, 0.08], [8210, 0.3, 0.035]], noise: [0.001, 0.25], gain: 0.27 }, // 칭
  brass: { modes: [[1175, 0.9, 0.26], [2720, 0.5, 0.17], [4660, 0.28, 0.09]], noise: [0.0018, 0.2], gain: 0.27 }, // 딩
  marble: { modes: [[960, 1, 0.03], [2110, 0.65, 0.02], [3850, 0.3, 0.012]], noise: [0.0022, 0.55], gain: 0.46 },
  cork: { modes: [[330, 1, 0.028], [690, 0.35, 0.015]], noise: [0.006, 0.6], gain: 0.52 },
  obsidian: { modes: [[1240, 1, 0.045], [2570, 0.7, 0.03], [4980, 0.3, 0.018]], noise: [0.0016, 0.5], gain: 0.4 },
  plank: { modes: [[172, 1, 0.075], [318, 0.6, 0.05], [705, 0.35, 0.022]], noise: [0.005, 0.35], gain: 0.4 }, // 원목 장치의 낮은 울림
};
function strike(buf, at, name, { level, bright, pitch, pan }, rng) {
  const v = VOICE[name]; const s0 = Math.round(at * SR); const gl = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2; const gr = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2; const N = buf[0].length;
  v.modes.forEach(([f, a, d], q) => { const len = Math.min(N - s0, Math.round(SR * 5.5 * d)); if (len <= 0 || s0 < 0) return; const w = (TAU * f * pitch) / SR; const k = 2 * Math.cos(w); const dec = Math.exp(-1 / (d * SR)); let y1 = 0; let y2 = -Math.sin(w); let e = v.gain * level * a * (q ? bright ** q : 1);
    for (let i = 0; i < len; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; const o = y1 * e * Math.min(1, i / 24); e *= dec; buf[0][s0 + i] += o * gl; buf[1][s0 + i] += o * gr; } });
  const n = Math.min(N - s0, Math.round(v.noise[0] * SR * 5)); let lp = 0; const c = 0.15 + 0.7 * bright; for (let i = 0; i < n; i++) { lp += (rng.range(-1, 1) - lp) * c; const o = lp * v.noise[1] * v.gain * level * Math.exp(-i / (v.noise[0] * SR)); buf[0][s0 + i] += o * gl; buf[1][s0 + i] += o * gr; }
}
function chord(buf, at, notes, gain) { // 맑은 종소리 화음
  const N = buf[0].length; notes.forEach(([f, dt, pan, a]) => { const s = Math.round((at + dt) * SR); const L = gain * a * (1 - pan * 0.5); const R = gain * a * (1 + pan * 0.5);
    for (let i = 0; i < SR * 2.9 && s + i < N; i++) { const t = i / SR; const o = Math.min(1, i / 60) * (Math.sin(TAU * f * t) * Math.exp(-t / 0.85) + 0.32 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t / 0.22) + 0.14 * Math.sin(TAU * f * 5.404 * t) * Math.exp(-t / 0.07) + 0.3 * Math.sin(TAU * f * 0.5 * t) * Math.exp(-t / 1.1)); buf[0][s + i] += o * L; buf[1][s + i] += o * R; } });
}
function reverb(inp, seconds) { // 병렬 빗살 4개와 전역통과 2개
  return inp.map((x, ch) => { const N = x.length; const out = new Float32Array(N);
    for (const d0 of [1687, 1931, 2293, 2647]) { const d = d0 + ch * 37; const g = 10 ** ((-3 * d) / SR / seconds); const b = new Float32Array(d); let lp = 0; for (let i = 0, p = 0; i < N; i++) { const y = b[p]; lp += (y - lp) * 0.42; b[p] = x[i] + lp * g; out[i] += y * 0.25; if (++p === d) p = 0; } }
    for (const d0 of [241, 83]) { const d = d0 + ch * 11; const b = new Float32Array(d); for (let i = 0, p = 0; i < N; i++) { const y = b[p] - 0.6 * out[i]; b[p] = out[i] + 0.6 * y; out[i] = y; if (++p === d) p = 0; } }
    return out; });
}
export function synthesize({ run, tl, plan, cast, seed }) {
  const N = Math.round(tl.duration * SR); const mk = () => [new Float32Array(N), new Float32Array(N)]; const dry = mk(); const rng = makeRng(seed ^ 0x5bd1); let count = 0; const podium = new Set(run.finish.slice(0, 3)); const BIN = 0.03; const bins = [];
  for (const e of run.events) {
    if (e.j < 1) continue; const at = tl.out(e.t); if (at >= tl.podium) continue; const [cx, cy, vw] = plan.cam[Math.min(plan.cam.length - 1, Math.round(at * FPS))]; const dy = Math.abs(e.y - cy) / ((vw * 16) / 18); if (dy > 1.3) continue;
    const lead = plan.top[Math.min(plan.top.length - 1, Math.round(at * FPS))].includes(e.a) || (tl.sim(at) > run.gates[4].open && podium.has(e.a)); const f = Math.min(1, e.j / 7.5); (bins[Math.floor(at / BIN)] ??= []).push({ e, at, f, lead, w: f * (lead ? 2.2 : 1) * (1 - 0.7 * Math.max(0, dy - 0.8)), pan: Math.max(-0.8, Math.min(0.8, ((e.x - cx) / (vw / 2)) * 0.75)) });
  }
  // 30ms 마다 큰 것부터 6개까지 재질 소리로, 나머지는 '와르르' 잔알갱이의 양으로 쌓인다
  const mass = new Float32Array(Math.ceil(tl.duration / BIN) + 2);
  bins.forEach((b, k) => { b.sort((p, q) => q.w - p.w); mass[k] = b.reduce((s, h) => s + h.f, 0); const crowd = 1 / Math.sqrt(Math.max(1, b.length / 2)); for (const h of b.slice(0, 6)) { const { e, at, f } = h; const level = (0.05 + 0.95 * f ** 1.2) * (h.lead ? 1.25 : 0.8 * crowd); const o = { level, bright: 0.35 + 0.65 * f, pan: h.pan }; const slow = 0.88 + 0.12 * tl.speed(at);
    strike(dry, at, cast[e.a].material, { ...o, pitch: rng.range(0.93, 1.07) * slow }, rng); count++; if (e.kind !== KIND.BODY) strike(dry, at, 'plank', { ...o, level: level * (e.kind === KIND.PEG ? 0.35 : 0.8), pitch: (e.kind === KIND.PEG ? 2.1 : e.kind === KIND.HAMMER ? 0.7 : 1) * rng.range(0.94, 1.06) * slow }, rng); } });
  let env = 0; let a = 0; let b = 0; let gl = 0; let gr = 0; let r = 0; const st = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) { const t = i / SR; const m = Math.min(1, mass[Math.floor(t / BIN)] / 9); env += (m - env) * (m > env ? 0.0009 : 0.00016); // 낱알이 구르는 소리: 아주 짧은 나무 알갱이를 무작위로 흩뿌린다
    if (rng.next() < (env * 260) / SR) strike(dry, t, rng.next() < 0.6 ? 'wood' : 'marble', { level: 0.05 + 0.13 * env * rng.next(), bright: 0.5, pitch: rng.range(0.7, 1.7), pan: rng.range(-0.8, 0.8) }, rng);
    if (i % 1600 === 0) { r = 0; if (t < tl.podium) { const s = tl.sim(t); const top = plan.top[Math.min(plan.top.length - 1, Math.floor(t * FPS))]; for (const q of top) { stateAt(run, q, s, st); const [x, y] = st; stateAt(run, q, Math.max(0, s - 0.05), st); r += Math.min(1, Math.hypot(x - st[0], y - st[1]) / 0.35) / 3; } } }
    const w = rng.range(-1, 1); a += (w - a) * 0.03; b += (a - b) * 0.05; gl += (r - gl) * 0.0003; gr = 0.008 + 0.07 * env + 0.03 * gl; dry[0][i] += (a - b) * gr * 3 + b * gr * 2; dry[1][i] += (a - b) * gr * 2.4 + b * gr * 2.3; }
  for (const [q, at] of [0.1, 0.36, 0.62].entries()) strike(dry, at, 'wood', { level: 0.5, bright: 0.7, pitch: 0.8 + q * 0.12, pan: 0 }, rng); // 출발 신호 톡 톡 톡
  for (const g of run.gates) for (const [s, p] of [[g.open, 0.8], [g.close, 1.15]]) if (s < Infinity && tl.out(s) < tl.podium) for (const [dt, l] of [[0, 1.3], [0.06, 0.7]]) strike(dry, tl.out(s) + dt, 'plank', { level: l, bright: 0.8, pitch: p, pan: 0 }, rng);
  // 슬로모션에서는 소리가 가라앉고 잔향이 남는다
  const send = mk(); for (let ch = 0; ch < 2; ch++) { let y1 = 0; let y2 = 0; let s = 0; for (let i = 0; i < N; i++) { if (i % 64 === 0) s = Math.min(1, (1 - tl.speed(i / SR)) / 0.6); const k = 1 - Math.exp((-TAU * 18000 * (1100 / 18000) ** s) / SR); y1 += (dry[ch][i] - y1) * k; y2 += (y1 - y2) * k; dry[ch][i] = y2 * (1 - 0.25 * s); send[ch][i] = y2 * (0.1 + 0.45 * s); } }
  const bell = mk(); const maj = [[1046.5, 0, -0.35, 1], [1318.5, 0.045, 0.2, 0.8], [1568, 0.09, -0.1, 0.75], [2093, 0.14, 0.4, 0.7]]; chord(bell, tl.win, maj, 0.2); [2, 1, 0].forEach((q, i) => { const at = tl.podium + 0.38 + i * 0.2; const v = cast[run.finish[q]].material; strike(bell, at, 'plank', { level: 0.9, bright: 0.6, pitch: 0.9, pan: [0, -0.5, 0.5][q] }, rng); strike(bell, at, v, { level: 0.8, bright: 0.8, pitch: 1, pan: [0, -0.5, 0.5][q] }, rng); }); chord(bell, tl.podium + 0.8, [[523.25, 0, -0.3, 0.9], [783.99, 0.05, 0.3, 0.8], [1046.5, 0.1, 0, 0.9], [1318.5, 0.15, -0.2, 0.7], [1568, 0.2, 0.3, 0.6]], 0.17);
  for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) { dry[ch][i] += bell[ch][i]; send[ch][i] += bell[ch][i] * 0.22; }
  const wet = reverb(send, 1.3); const pcm = Buffer.alloc(N * 4); let peak = 0;
  for (let i = 0; i < N; i++) { const fade = Math.min(1, i / 480, (N - 1 - i) / (SR * 0.35)); for (let ch = 0; ch < 2; ch++) { const v = Math.tanh((dry[ch][i] + wet[ch][i]) * 1.1) * 0.8 * fade; if (!Number.isFinite(v)) throw new Error('소리에 NaN·무한대'); peak = Math.max(peak, Math.abs(v)); pcm.writeInt16LE(Math.round(v * 32767), i * 4 + ch * 2); } }
  return { pcm, count, peak };
}
export function writeWav(file, pcm) {
  const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); fs.writeFileSync(file, Buffer.concat([h, pcm]));
}
// 두 번 재서 -14 LUFS 로 맞춘다. AAC 로 바뀌면 피크가 커지므로, 실제로 압축해 재 보고 -1.2 dBTP 아래로 내려갈 때까지 목표를 낮춘다
export function master(input, output) {
  const probe = `${output}.m4a`;
  for (let tp = -2; tp > -6;) {
    const base = `loudnorm=I=-14:TP=${tp.toFixed(1)}:LRA=11`; const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', input, '-af', `${base}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/\{[^{}]*\}\s*$/); if (!m) throw new Error('음량 측정 실패'); const j = JSON.parse(m[0]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-af', `${base}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}`, '-ar', String(SR), '-c:a', 'pcm_s16le', output]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', output, '-c:a', 'aac', '-b:a', '192k', probe]); const { peak } = loudness(probe); fs.rmSync(probe);
    if (peak <= -1.2) return peak; tp -= Math.max(0.3, peak + 1.2);
  }
  throw new Error('피크를 -1 dBTP 아래로 맞추지 못했어요');
}
export function loudness(file) { const s = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.split('Summary:').pop(); return { lufs: Number(s.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), peak: Number(s.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]) }; }
