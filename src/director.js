// 영상 시간표(0.4배 슬로모션), 카메라, 순위. 렌더러와 소리가 같은 결과를 쓴다
import { FINALISTS } from './course.js';
import { stateAt } from './sim.js';
export const FPS = 30; export const INTRO = 0.9; export const SLOW = 0.4; export const PODIUM = 4; const STEP = 1 / 240;
const smooth = (u) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); };

export function buildTimeline(m) {
  const a = m.win - 0.6; const b = m.win + 0.1; const end = m.thirdAt + 0.55; const speed = (s) => 1 - (1 - SLOW) * smooth((s - a + 0.08) / 0.08) * (1 - smooth((s - b) / 0.12)); const table = []; for (let s = 0; s < end; s += speed(s) * STEP) table.push(s);
  const raceEnd = INTRO + table.length * STEP; const frames = Math.round((raceEnd + PODIUM) * FPS); const podium = Math.round(raceEnd * FPS) / FPS;
  const sim = (v) => { const k = (v - INTRO) / STEP; if (k <= 0) return 0; const i = Math.min(table.length - 1, Math.floor(k)); const n = Math.min(table.length - 1, i + 1); return table[i] + (table[n] - table[i]) * Math.min(1, k - i); };
  const out = (s) => { let lo = 0; let hi = table.length - 1; if (s >= table[hi]) return Infinity; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (table[c] <= s) lo = c; else hi = c; } return INTRO + (lo + (s - table[lo]) / Math.max(1e-9, table[hi] - table[lo])) * STEP; };
  return { duration: frames / FPS, frames, podium, sim, out, speed: (v) => (v < INTRO || v >= podium ? 1 : speed(sim(v))), win: out(m.win), slowFrom: out(a), slowTo: out(b) };
}
// 프레임마다 [x, y, 보이는 폭], 순위 상위, 남은 인원
export function direct(course, run, m, tl) {
  const n = Math.round(tl.podium * FPS); const raw = []; const st = [0, 0, 0, 0]; const states = []; const top = []; const alive = []; let shown = null;
  for (let f = 0; f < n; f++) {
    const t = tl.sim(f / FPS); const list = []; for (let i = 0; i < run.n; i++) if (run.out[i] > t) { stateAt(run, i, t, st); list.push([i, st[1], st[0]]); } const done = run.finish.filter((i) => run.finishAt[i] <= t); const rank = (e) => { const k = done.indexOf(e[0]); return k < 0 ? 1e6 + e[1] : k; }; list.sort((p, q) => rank(p) - rank(q));
    const front = list.filter((e) => run.finishAt[e[0]] > t).slice(0, t > m.finalOpen ? 5 : FINALISTS * 2); const use = front.length ? front : list.slice(0, 3); const y = use.reduce((s, e) => s + e[1], 0) / use.length; const wi = list.find((e) => e[0] === m.winner);
    const near = smooth((t - m.win + 1.6) / 1.1); const yy = y * (1 - near) + Math.max(wi[1], course.finishY - 0.8) * near; raw.push([wi[2] * near * 0.45, Math.max(course.bottom + 4.6, yy + 0.6), 10.1 - 2.7 * near]);
    if (f % 8 === 0 || !shown || done.length) shown = list.slice(0, 3).map((e) => e[0]); top.push(shown); alive.push(list.length); states.push(t);
  }
  // 앞뒤 프레임을 함께 보는 부드러운 이동 (흔들림 없음)
  const S = 13; const kern = Array.from({ length: 6 * S + 1 }, (_, i) => Math.exp(-(((i - 3 * S) / S) ** 2) / 2)); const cam = raw.map((_, f) => { const o = [0, 0, 0]; let w = 0; kern.forEach((k, i) => { const r = raw[Math.max(0, Math.min(n - 1, f + i - 3 * S))]; w += k; for (let q = 0; q < 3; q++) o[q] += r[q] * k; }); return o.map((v) => v / w); });
  return { cam, top, alive, states };
}
