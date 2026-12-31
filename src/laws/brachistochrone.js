import { guard, verlet } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, check, FPS, frames, OCHRE, RED, search, shuffled } from './common.js';

const R = 0.24; const TH = 0.16; const DT = 1 / 3000; const Z = 0.62; const X0 = -3.95; const HOLD = 1.4;

// (0,0)에서 (dx,-dy)까지 가장 빨리 내려가는 곡선 = 사이클로이드
export function cycloid(dx, dy) {
  let lo = 0.1; let hi = 2 * Math.PI - 0.01;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if ((m - Math.sin(m)) / (1 - Math.cos(m)) < dx / dy) lo = m; else hi = m; }
  const r = dy / (1 - Math.cos(lo));
  return { r, end: lo, points: Array.from({ length: 401 }, (_, i) => { const a = (lo * i) / 400; return [r * (a - Math.sin(a)), -r * (1 - Math.cos(a))]; }) };
}
const arc = (p) => { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return s; };
function resample(p, step) {
  const s = arc(p); const L = s.at(-1); const n = Math.round(L / step); let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => { const q = (L * i) / n; while (k < s.length - 2 && s[k + 1] < q) k++; const f = (q - s[k]) / (s[k + 1] - s[k]); return [0, 1].map((c) => p[k][c] + (p[k + 1][c] - p[k][c]) * f); });
}
const offset = (p, d) => p.map((q, i) => { const a = p[Math.max(0, i - 1)]; const b = p[Math.min(p.length - 1, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [q[0] + ((b[1] - a[1]) / l) * d, q[1] - ((b[0] - a[0]) / l) * d]; });

function run(path, g, G, total) {
  const s = arc(path); const L = s.at(-1); let k = 0;
  const accel = (x) => { while (k < s.length - 2 && s[k + 1] < x) k++; while (k > 0 && s[k] > x) k--; return (-g * (path[k + 1][1] - path[k][1])) / (s[k + 1] - s[k]); };
  const place = (x) => { accel(x); const f = (x - s[k]) / (s[k + 1] - s[k]); return [0, 1].map((c) => path[k][c] + (path[k + 1][c] - path[k][c]) * f); };
  const out = []; let x = 1e-6; let v = 0; let t = 0;
  while (x < L) { out.push([...place(x), -x / R, x]); [x, v] = verlet(x, v, accel, DT); t += DT; if (v < 0 || t > 20) return null; }
  const time = t; const speed = v;
  // 결승 뒤: 선반으로 날아가 멈춘다
  const [xe, ye] = path.at(-1); const a = path.at(-2); const n = Math.hypot(xe - a[0], ye - a[1]);
  const floor = ye - 0.5; const wall = xe + 1.04; let px = xe; let py = ye; let vx = (v * (xe - a[0])) / n; let vy = (v * (ye - a[1])) / n; let ang = -L / R; let w = -v / R;
  for (let q = 0; t < total; t += DT, q += DT) {
    vy -= G * DT; px += vx * DT; py += vy * DT; ang += w * DT;
    if (px > wall - R) { px = wall - R; vx *= -0.25; w *= 0.5; }
    if (py < floor) { py = floor; vy = Math.abs(vy) < 0.25 ? 0 : -vy * 0.32; vx *= 0.995; w = -vx / R; if (Math.abs(vx) < 0.02) vx = 0; }
    if (q > 0.35 && px < xe + 0.42 + R) { px = xe + 0.42 + R; vx = Math.max(0, vx); }
    guard([px, py, vx, vy], 'brachistochrone'); out.push([px, py, ang, L + 9]);
  }
  return { out, time, speed, L, drop: path[0][1] - ye, wall, floor, xe, ye };
}

export default {
  id: 'brachistochrone', title: 'Brachistochrone', hook: ['Which path is', 'the fastest?'], reveal: ['The shortest', 'came last.'], duration: [12, 18],
  captionTemplate: 'The shortest path loses.\n\nA ball rolling from rest is fastest on a cycloid, even when it has to climb back up at the end.\n\n#physics #brachistochrone #science #satisfying #marblerun',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    return search(() => {
      const p = { dx: rng.range(6.9, 7.15), dy: rng.range(1.25, 1.6), depth: rng.range(2.8, 3.15), sharp: rng.range(3.6, 5), g: rng.range(2.9, 3.4), ...params };
      const cyc = cycloid(p.dx, p.dy);
      const deep = Array.from({ length: 601 }, (_, i) => { const u = i / 600; return [p.dx * u, -p.depth + (u < 0.5 ? p.depth : p.depth - p.dy) * Math.abs(2 * u - 1) ** p.sharp]; });
      const shapes = [{ kind: 'line', pts: [[0, 0], [p.dx, -p.dy]], low: p.dy }, { kind: 'cycloid', pts: cyc.points, low: 2 * cyc.r }, { kind: 'deep', pts: deep, low: p.depth }];
      const colors = shuffled(rng, [RED, BLUE, OCHRE]);
      let y = 3.7;
      const lanes = shapes.map((l, i) => { const o = { ...l, color: colors[i], path: resample(l.pts.map(([a, b]) => [a + X0, b + y]), 0.02) }; y -= l.low + 1; return o; });
      if (y + 1 < -5.6) return null;
      const runs = lanes.map((l) => run(l.path, p.g, p.g * 1.4, 14)); // 구르는 공의 유효 중력은 5/7 g
      if (runs.some((r) => !r)) return null;
      const [line, best, low] = runs.map((r) => r.time);
      if (!(best < low && low < line) || line > 6.2) return null;
      const cycle = frames(HOLD + line + 1.3);
      return { seed, params: p, lanes, runs, cycle, duration: cycle * 2, revealAt: HOLD + line + 0.25, coverAt: HOLD + best * 0.93, theory: cyc.end * Math.sqrt(cyc.r / p.g) };
    });
  },
  verify(s) {
    const [line, best, low] = s.runs.map((r) => r.time);
    const e = Math.max(...s.runs.map((r) => Math.abs((r.speed ** 2) / 2 / (s.params.g * r.drop) - 1)));
    return [check('사이클로이드 시간이 이론값과 일치', Math.abs(best - s.theory) < 0.004, `${best.toFixed(4)}초 / 이론 ${s.theory.toFixed(4)}초`), check('순위: 사이클로이드 > 급강하 > 직선', best < low && low < line, [best, low, line].map((t) => t.toFixed(2)).join(' < ')), check('에너지 보존', e < 0.005, `최대 오차 ${e.toExponential(1)}`)];
  },
  buildScene(s) {
    const ribbons = [];
    s.lanes.forEach((l, i) => {
      const r = s.runs[i]; const c = l.color;
      ribbons.push({ pts: resample(offset(l.path, R + TH / 2), 0.09), hh: TH / 2, zc: Z, hd: 0.42, color: c, seed: 11 + i * 7 });
      ribbons.push({ pts: [[r.xe + 0.16, r.floor - R - 0.08], [r.wall + 0.14, r.floor - R - 0.08]], hh: 0.08, zc: Z, hd: 0.42, color: c, seed: 31 + i });
      ribbons.push({ pts: [[r.wall + 0.07, r.floor - R], [r.wall + 0.07, r.ye + 1]], hh: 0.07, zc: Z, hd: 0.42, color: -1, seed: 41 + i });
    });
    // 같은 경주를 두 번 보여준다. 두 번째는 답을 알고 본다
    const at = (i, t) => { const q = (t % s.cycle) - HOLD; const o = s.runs[i].out; return o[Math.max(0, Math.min(o.length - 1, Math.floor(q / DT)))]; };
    return {
      balls: s.lanes.map((l) => ({ r: R, color: l.color })), ribbons,
      frame: (t) => ({ balls: s.runs.map((_, i) => { const p = at(i, t); return [p[0], p[1], Z, p[2]]; }) }),
      fills: (t) => { const f = Math.floor(t * FPS + 1e-6) / FPS; return s.runs.flatMap((r, i) => { const d = at(i, f)[3]; const u = (f % s.cycle) - HOLD - r.time - 0.25; return [d > 1e-3 ? d : -1, u > 0 ? u * 6 : -1, -1]; }); },
    };
  },
};
