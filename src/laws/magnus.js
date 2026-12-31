import { guard, rk4 } from '../sim/index.js';
import { makeRng } from '../rng.js';
import { BLUE, byTime, check, DEG, DT, frames, OCHRE, RED, sample, search, shuffled, trail } from './common.js';

const Z = 0.6; const R = 0.27; const FLOOR = -5.0; const START = [-3.7, FLOOR + R + 0.345]; const HOLD = 1.1; const PAUSE = 0.9;
// 상태: x y vx vy 각도 회전수. 항력 -k|v|v, 마그누스 힘 c·w x v
const field = (g, k, c) => ([, , vx, vy, , w]) => { const v = Math.hypot(vx, vy); return [vx, vy, -k * v * vx - c * w * vy, -g - k * v * vy + c * w * vx, w, -0.05 * w]; };
function fly(p, k, w) {
  const f = field(p.g, k, p.lift); let s = [...START, p.speed * Math.cos(p.angle * DEG), p.speed * Math.sin(p.angle * DEG), 0, w]; const hist = [s]; let land = 0; let ground = false; let apex = s[1]; const e = [];
  for (let i = 1; i * DT < 16; i++) {
    if (!ground) { for (let q = 0; q < 4; q++) s = rk4(f, s, DT / 4); if (!land) e.push((s[2] ** 2 + s[3] ** 2) / 2 + p.g * s[1]); } else { s = [...s]; s[0] += s[2] * DT; s[2] *= 0.98; s[4] -= (s[2] * DT) / R; if (Math.abs(s[2]) < 0.01) s[2] = 0; }
    if (!ground && s[1] < FLOOR + R && s[3] < 0) { if (!land) land = i * DT; s = [s[0], FLOOR + R, s[2] * 0.4, -s[3] * 0.35, s[4], -(s[2] * 0.4) / R]; if (s[3] < 0.5) { ground = true; s[3] = 0; } }
    apex = Math.max(apex, s[1]); guard(s, 'magnus'); hist.push(s);
  }
  return { hist, land, apex, x: hist[Math.round(land / DT)][0], end: s[0], left: Math.min(...hist.map((q) => q[0])), energy: e };
}
export default {
  id: 'magnus', title: 'Magnus Effect', hook: ['Same throw.', 'One has spin.'], reveal: ['Spin bends', 'the flight.'], duration: [12, 22],
  captionTemplate: 'Same speed, same angle, three different landings.\n\nFirst no air, then air drag, then air drag plus backspin. A spinning ball pushes air aside, and the air pushes back.\n\n#physics #magnuseffect #aerodynamics #science #satisfying',
  simulate(seed, params = {}) {
    const rng = makeRng(seed);
    return search(() => {
      const p = { g: rng.range(3.2, 3.8), speed: rng.range(5.2, 6.5), angle: rng.range(60, 71), drag: rng.range(0.05, 0.09), lift: 0.1, spin: rng.range(8, 17), ...params };
      const runs = [fly(p, 0, 0), fly(p, p.drag, 0), fly(p, p.drag, p.spin)];
      if (runs.some((r) => r.end > 4.4 || r.apex > 3.9 || r.left < -4.4 || !r.land)) return null;
      if (runs[0].x < 2 || Math.abs(runs[2].x - runs[1].x) < 1.4 || Math.abs(runs[2].end - runs[1].end) < 0.7 || runs[0].end - runs[1].end < 0.6 || Math.abs(runs[2].end - runs[0].end) < 0.6) return null;
      const t0 = [HOLD]; t0.push(t0[0] + runs[0].land + PAUSE); t0.push(t0[1] + runs[1].land + PAUSE);
      const vy = p.speed * Math.sin(p.angle * DEG); const drop = START[1] - FLOOR - R; const T = (vy + Math.sqrt(vy * vy + 2 * p.g * drop)) / p.g;
      return { seed, params: p, runs, t0, theory: START[0] + p.speed * Math.cos(p.angle * DEG) * T, colors: shuffled(rng, [RED, BLUE, OCHRE]), duration: frames(Math.max(12, t0[2] + runs[2].land + 2.6)), revealAt: t0[2] + runs[2].land + 0.2, coverAt: t0[2] + runs[2].land * 0.7 };
    }, 3000);
  },
  verify(s) {
    const up = Math.max(...s.runs.slice(1).map((r) => { let m = 0; for (let i = 1; i < r.energy.length; i++) m = Math.max(m, r.energy[i] - r.energy[i - 1]); return m; })); const e = s.runs[0].energy; const d = Math.max(...e.map((v) => Math.abs(v - e[0]))) / e[0];
    return [check('진공 포물선 착지점이 이론값과 일치', Math.abs(s.runs[0].x - s.theory) < 0.03, `${s.runs[0].x.toFixed(3)} / ${s.theory.toFixed(3)}`), check('진공에서 에너지 보존', d < 1e-6 || Math.abs(e[0]) < 1e-3, d.toExponential(1)), check('공기 중에서는 에너지가 늘지 않음', up < 1e-7, up.toExponential(1)), check('착지점이 서로 다름', new Set(s.runs.map((r) => r.end.toFixed(1))).size === 3, s.runs.map((r) => r.end.toFixed(1)).join(', '))];
  },
  buildScene(s) {
    const at = (i, t) => { if (t < s.t0[i] - 0.65) return null; return sample(s.runs[i].hist, t - s.t0[i]); };
    return {
      balls: s.colors.map((c) => ({ r: R, color: c })),
      ribbons: [{ pts: [[-4.7, FLOOR - 0.1], [4.7, FLOOR - 0.1]], hh: 0.1, zc: 0.6, hd: 0.55, color: -1, seed: 8 }, { pts: [[START[0] - 0.4, FLOOR + 0.27], [START[0] + 0.4, FLOOR + 0.27]], hh: 0.075, zc: 0.6, hd: 0.3, color: -1, seed: 9 }],
      ink: byTime(...s.runs.map((r, i) => trail((t) => at(i, t), s.t0[i], s.t0[i] + r.land, Z, 0.034, s.colors[i]))), inkDecay: 0,
      frame: (t) => ({ balls: s.runs.map((_, i) => { const q = at(i, t); return q ? [q[0], q[1], Z + (i - 1) * 0.02, q[4]] : [0, 30, Z, 0]; }) }),
    };
  },
};
