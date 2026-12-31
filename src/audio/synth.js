// 충돌 기록만으로 만드는 48kHz 스테레오 소리. 녹음 파일은 쓰지 않는다.
// 나무 톡(핀), 유리 딱(구슬끼리), 낮은 퉁(레일·벽), 황동 팅(날개·진자), 구르는 소리, 결승 화음
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { FPS } from '../director.js';
import { KIND } from '../physics/world.js';
import { makeRng } from '../rng.js';

export const SR = 48000; const TAU = 2 * Math.PI;
// [주파수, 세기, 감쇠(초)] 와 타격음(잡음)의 길이·세기
const VOICE = {
  wood: { modes: [[540, 1, 0.045], [1130, 0.55, 0.026], [2050, 0.25, 0.014]], noise: [0.004, 0.5], gain: 0.5 },
  glass: { modes: [[2650, 1, 0.05], [4470, 0.5, 0.034], [7100, 0.28, 0.018]], noise: [0.0012, 0.35], gain: 0.34 },
  thud: { modes: [[142, 1, 0.07], [263, 0.6, 0.045], [640, 0.3, 0.02]], noise: [0.005, 0.3], gain: 0.42 },
  brass: { modes: [[830, 0.7, 0.2], [2210, 0.6, 0.15], [3890, 0.3, 0.09]], noise: [0.002, 0.25], gain: 0.3 },
};
const voiceOf = (e) => (e.kind === KIND.BALL ? 'glass' : e.kind === KIND.PIN ? 'wood' : e.kind === KIND.ROTOR || e.kind === KIND.BOB ? 'brass' : 'thud');

function strike(buf, at, name, { level, bright, pitch, pan }, rng) {
  const v = VOICE[name]; const s0 = Math.round(at * SR); const gl = Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2; const gr = Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2; const N = buf[0].length;
  const len = Math.min(N - s0, Math.round(SR * 6 * Math.max(...v.modes.map((m) => m[2])))); if (len <= 0 || s0 < 0) return;
  v.modes.forEach(([f, a, d], q) => { const w = (TAU * f * pitch) / SR; const k = 2 * Math.cos(w); const dec = Math.exp(-1 / (d * SR)); let y1 = 0; let y2 = -Math.sin(w); const g = v.gain * level * a * (q ? bright ** q : 1); let e = g; // 공진기 두 항으로 감쇠 사인파를 만든다
    for (let i = 0; i < len; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; const o = y1 * e * Math.min(1, i / 24); e *= dec; buf[0][s0 + i] += o * gl; buf[1][s0 + i] += o * gr; } });
  const n = Math.min(len, Math.round(v.noise[0] * SR * 5)); let lp = 0; const c = 0.15 + 0.7 * bright; for (let i = 0; i < n; i++) { lp += (rng.range(-1, 1) - lp) * c; const o = lp * v.noise[1] * v.gain * level * Math.exp(-i / (v.noise[0] * SR)); buf[0][s0 + i] += o * gl; buf[1][s0 + i] += o * gr; }
}
// 결승의 맑은 종소리 화음
function ding(buf, at) {
  const N = buf[0].length; const s0 = Math.round(at * SR);
  [[1046.5, 0, -0.35, 1], [1318.5, 0.045, 0.2, 0.8], [1568, 0.09, -0.1, 0.75], [2093, 0.14, 0.4, 0.7]].forEach(([f, dt, pan, a]) => { const s = s0 + Math.round(dt * SR); const L = 0.17 * a * (1 - pan * 0.5); const R = 0.17 * a * (1 + pan * 0.5);
    for (let i = 0; i < SR * 2.9 && s + i < N; i++) { const t = i / SR; const o = Math.min(1, i / 60) * (Math.sin(TAU * f * t) * Math.exp(-t / 0.85) + 0.32 * Math.sin(TAU * f * 2.756 * t) * Math.exp(-t / 0.22) + 0.14 * Math.sin(TAU * f * 5.404 * t) * Math.exp(-t / 0.07) + 0.3 * Math.sin(TAU * f * 0.5 * t) * Math.exp(-t / 1.1)); buf[0][s + i] += o * L; buf[1][s + i] += o * R; } });
}
function reverb(inp, seconds) { // 병렬 빗살 4개와 전역통과 2개
  return inp.map((x, ch) => { const N = x.length; const out = new Float32Array(N);
    for (const d0 of [1687, 1931, 2293, 2647]) { const d = d0 + ch * 37; const g = 10 ** ((-3 * d) / SR / seconds); const b = new Float32Array(d); let lp = 0; for (let i = 0, p = 0; i < N; i++) { const y = b[p]; lp += (y - lp) * 0.42; b[p] = x[i] + lp * g; out[i] += y * 0.25; if (++p === d) p = 0; } }
    for (const d0 of [241, 83]) { const d = d0 + ch * 11; const b = new Float32Array(d); for (let i = 0, p = 0; i < N; i++) { const y = b[p] - 0.6 * out[i]; b[p] = out[i] + 0.6 * y; out[i] = y; if (++p === d) p = 0; } }
    return out; });
}
export function synthesize({ p, tl, cam, speedAt }) {
  const N = Math.round(tl.duration * SR); const mk = () => [new Float32Array(N), new Float32Array(N)]; const dry = mk(); const rng = makeRng(p.runNo + 1); let count = 0;
  const camAt = (t) => cam[Math.max(0, Math.min(cam.length - 1, Math.round(t * FPS)))]; const { hero, rival, climax } = p.verdict; const last = new Map(); const streak = new Map();
  for (const e of p.run.events) {
    if (e.j < 0.22) continue; const at = tl.out(e.t); if (at >= tl.duration - 0.02) break; const [cx, cy, vw] = camAt(at); const dx = (e.x - cx) / (vw / 2); const dy = Math.abs(e.y - cy) / ((vw * 16) / 18); if (dy > 1.6) continue;
    const key = `${e.a}:${e.kind}:${e.kind === KIND.BALL ? e.b : ''}`; if (at - (last.get(key) ?? -1) < 0.035) continue; last.set(key, at); // 맞붙어 떨리는 접촉은 한 번만
    const k = e.t - (streak.get(e.a)?.t ?? -9) < 0.45 ? Math.min(7, streak.get(e.a).k + 1) : 0; streak.set(e.a, { t: e.t, k });
    const main = e.a === hero || e.a === rival || e.b === hero || e.b === rival; const near = Math.max(0, 1 - Math.abs(climax - e.t) / 6); const f = Math.min(1, e.j / 5); const slow = tl.speed(at);
    strike(dry, at, voiceOf(e), { level: (0.03 + 0.97 * f ** 1.25) * (main ? 1.15 : 0.8) * Math.max(0.12, 1 - 0.85 * Math.max(0, dy - 0.85)), bright: 0.35 + 0.65 * f, pitch: (1 + 0.022 * k + (main ? 0.07 * near : 0)) * (0.9 + 0.1 * slow) * rng.range(0.96, 1.04), pan: Math.max(-0.8, Math.min(0.8, dx * 0.7)) }, rng); count++;
  }
  // 구르는 소리: 화면 안 구슬의 평균 속력이 클수록 커지고 밝아진다
  let a = 0; let b = 0; let c = 0; let g = 0; for (let i = 0; i < N; i++) { const t = i / SR; if (i % 480 === 0) g = Math.min(1, speedAt(t) / 4); const w = rng.range(-1, 1); a += (w - a) * 0.035; b += (a - b) * (0.02 + 0.05 * g); c += ((b - c) * 40) / SR; const o = (b - c) * 0.13 * g; dry[0][i] += o; dry[1][i] += o * 0.9 + (a - b) * 0.012 * g; }
  // 슬로모션에서는 소리가 물속처럼 가라앉고 잔향이 남는다
  const send = mk(); for (let ch = 0; ch < 2; ch++) { let y1 = 0; let y2 = 0; let s = 0; for (let i = 0; i < N; i++) { if (i % 64 === 0) s = Math.min(1, (1 - tl.speed(i / SR)) / 0.6); const k = 1 - Math.exp((-TAU * 18000 * (850 / 18000) ** s) / SR); y1 += (dry[ch][i] - y1) * k; y2 += (y1 - y2) * k; dry[ch][i] = y2 * (1 - 0.35 * s); send[ch][i] = y2 * (0.12 + 0.5 * s); } }
  ding(dry, tl.win); const chime = mk(); ding(chime, tl.win); for (let ch = 0; ch < 2; ch++) for (let i = 0; i < N; i++) send[ch][i] += chime[ch][i] * 0.22;
  const wet = reverb(send, 1.5); const pcm = Buffer.alloc(N * 4); let peak = 0;
  for (let i = 0; i < N; i++) { const fade = Math.min(1, i / 480, (N - 1 - i) / (SR * 0.35)); for (let ch = 0; ch < 2; ch++) { const v = Math.tanh((dry[ch][i] + wet[ch][i]) * 1.25) * 0.8 * fade; if (!Number.isFinite(v)) throw new Error('소리에 NaN·무한대'); peak = Math.max(peak, Math.abs(v)); pcm.writeInt16LE(Math.round(v * 32767), i * 4 + ch * 2); } }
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
