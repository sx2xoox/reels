// 고른 판을 어떻게 보여줄지 정한다: 시간(슬로모션), 카메라, 자막. 구슬의 움직임 자체는 기록 그대로다
import { stateAt } from './physics/world.js';
import { rankY } from './scenarios/score.js';

export const FPS = 30; export const PRE = 1.7; export const END = 3.1; export const SLOW = 0.4;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 화면 시각 -> 물리 시각. 결정적 순간 앞뒤만 0.4배속
export function timeline(p) {
  const { climax } = p.verdict; const { tw } = p.m; const a = climax - 0.35; const b = climax + 0.42; const speed = (s) => 1 - (1 - SLOW) * smooth(a - 0.12, a + 0.05, s) * (1 - smooth(b - 0.05, b + 0.18, s));
  const N = 600; const map = []; let s = 0; let win = null; let peak = null;
  for (let k = 0; ; k++) { const t = PRE + k / N; map.push(s); if (peak === null && s >= climax) peak = t; if (win === null && s >= tw) win = t; if (win !== null && t >= win + END) break; s += speed(s) / N; }
  const sim = (t) => { const f = (t - PRE) * N; if (f <= 0) return 0; const k = Math.min(map.length - 2, Math.floor(f)); return map[k] + (map[k + 1] - map[k]) * Math.min(1, f - k); };
  const out = (st) => { let lo = 0; let hi = map.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (map[m] < st) lo = m + 1; else hi = m; } return PRE + lo / N; };
  const duration = Math.floor((win + END) * FPS) / FPS; return { sim, out, speed: (t) => (t < PRE ? 1 : speed(sim(t))), duration, win, peak, slow: [out(a - 0.12), out(b + 0.18)] };
}
export function camera(sc, course, p, tl) {
  const n = Math.round(tl.duration * FPS); const raw = []; const { hero, rival, climax } = p.verdict; const H = 9.6 * (1920 / 1080); const goal = course.goal;
  for (let f = 0; f < n; f++) {
    const t = f / FPS; const s = tl.sim(t); const ys = Array.from({ length: p.run.n }, (_, i) => stateAt(p.run, i, s)); const live = course.traps ? ys.map((q, i) => ({ q, i })).filter(({ i }) => i === hero || (p.outAt?.[i] ?? 0) > s) : ys.map((q, i) => ({ q, i }));
    const front = live.map(({ q }) => q[1]).sort((a, b) => a - b); const lead = front[0]; const pack = front[Math.min(2, front.length - 1)]; const h = ys[hero][1];
    let y = 0.45 * lead + 0.2 * pack + 0.35 * Math.max(h, lead) + 1.2; if (course.traps) y = h + 0.6; y = Math.min(-2.5, y); let x = 0; let vw = 9.6;
    const near = smooth(tl.slow[0] - 1.1, tl.slow[0] + 0.1, t) * (1 - smooth(tl.slow[1] + 0.1, tl.slow[1] + 1.2, t)); // 결정적 순간으로 다가간다
    if (near > 0) { const c = stateAt(p.run, hero, Math.min(s, climax + 0.5)); const r = rival >= 0 ? stateAt(p.run, rival, Math.min(s, climax + 0.5)) : c; const close = Math.hypot(c[0] - r[0], c[1] - r[1]) < 4 ? 0.5 : 0.2; const fx = c[0] + (r[0] - c[0]) * close; const fy = c[1] + (r[1] - c[1]) * close; vw += (6.3 - vw) * near; x += (fx - x) * near; y += (fy + 0.4 - y) * near; }
    const e = smooth(tl.win - 0.4, tl.win + 0.7, t); vw += (7.6 - vw) * e; x += (goal.x - x) * e; y += (goal.y + 0.7 - y) * e;
    const lx = Math.max(0, 5.3 - vw / 2); raw.push([Math.max(-lx, Math.min(lx, x)), Math.max(course.bottom + H / 2 - 1.5, y), vw]);
  }
  // 앞뒤로 같은 폭을 보는 가우시안 평활. 튀는 순위 변화에도 화면은 부드럽다
  const sig = 0.42 * FPS; const R = Math.round(sig * 3); const g = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sig * sig)));
  return raw.map((_, f) => { const o = [0, 0, 0]; let q = 0; for (let i = -R; i <= R; i++) { const c = raw[Math.max(0, Math.min(n - 1, f + i))]; const k = g[i + R]; q += k; for (let j = 0; j < 3; j++) o[j] += c[j] * k; } return o.map((v) => v / q); });
}
// 구슬이 함정에 들어가 다시 나오지 못한 시각
export function trapTimes(course, p, HZ = 30) {
  if (!course.traps) return null; const out = new Array(p.run.n).fill(Infinity);
  for (let i = 0; i < p.run.n; i++) { if (i === p.m.winner) continue; for (let s = p.run.end; s >= 0; s -= 1 / HZ) { const [x, y] = stateAt(p.run, i, s); if (!course.traps.some((t) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1 + 0.6)) { if (s < p.run.end - 0.05) out[i] = s; break; } } }
  return out;
}
export function facts(sc, p, candidates) { return { ...p.verdict.facts, candidates: candidates.toLocaleString('en-US'), count: sc.count, winner: p.m.winner + 1, margin: p.m.margin == null ? null : p.m.margin.toFixed(2) }; }
// 자막에 쓰는 앞 3명의 순위. 0.25초 안에 되돌아오는 흔들림은 무시한다
export function standings(course, p, tl) {
  const n = Math.round(tl.duration * FPS); const list = []; let shown = null; let cand = null; let since = 0;
  for (let f = 0; f < n; f++) {
    const s = tl.sim(f / FPS); const done = p.run.order.filter((i) => p.run.finish[i] <= s); const rest = Array.from({ length: p.run.n }, (_, i) => i).filter((i) => !done.includes(i)).map((i) => { const [x, y] = stateAt(p.run, i, s); return [i, rankY(course, x, y)]; }).sort((a, b) => a[1] - b[1]).map((q) => q[0]);
    const top = [...done, ...rest].slice(0, 3).join(','); if (top !== cand) { cand = top; since = f; } if (cand !== shown && (shown === null || f - since >= 6)) { list.push({ t: f / FPS, top: top.split(',').map(Number) }); shown = cand; }
  }
  return list;
}
