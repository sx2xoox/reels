// 한 판을 읽어 순위 변화·결승 근처 사건을 뽑고 miracleScore 를 매긴다. 물리 결과를 바꾸지 않고 측정만 한다.
import { KIND } from '../physics/world.js';

export const SAMPLE_HZ = 30;
// 순위를 매기는 높이(낮을수록 앞). 결승 턱 앞 요람에서는 높이 대신 턱까지 남은 거리로 잰다
export function rankY(course, x, y) { const { lip } = course; if (!lip) return y; const dx = (lip.x - x) * lip.d; if (dx <= -0.12 && dx > -1.3 && y > lip.y - 0.5 && y < lip.y + 1) return lip.y - 0.5; return dx > -0.12 && dx < lip.w && Math.abs(y - lip.y - 0.1) < 0.75 ? lip.y - 0.3 + 0.1 * dx : y; }
export function analyze(course, run, xs, heights) { // xs, heights: 30Hz 마다 구슬 n 개의 위치
  const ys = heights.map((y, k) => rankY(course, xs[k], y));
  const n = run.n; const N = ys.length / n; const y0 = course.startY; const span = y0 - course.finishY; const prog = (k, i) => (y0 - ys[k * n + i]) / span;
  const winner = run.order[0] ?? -1; const tw = winner < 0 ? Infinity : run.finish[winner]; const second = run.order[1] ?? -1; const margin = second < 0 ? null : run.finish[second] - tw;
  const leads = []; const leaders = new Int16Array(N); let lead = 0; const K = Math.min(N, Math.floor(tw * SAMPLE_HZ) + 1);
  for (let k = 0; k < N; k++) {
    if (k < K) { let best = 0; for (let i = 1; i < n; i++) if (ys[k * n + i] < ys[k * n + best]) best = i;
      if (best !== lead && prog(k, best) - prog(k, lead) > 0.006) { if (k > SAMPLE_HZ) leads.push({ t: k / SAMPLE_HZ, from: lead, to: best, p: prog(k, best) }); lead = best; } }
    leaders[k] = lead;
  }
  if (winner >= 0 && lead !== winner) { leads.push({ t: tw, from: lead, to: winner, p: 1 }); leaders.fill(winner, K); }
  const rankAt = (t, i) => { const k = Math.max(0, Math.min(N - 1, Math.round(t * SAMPLE_HZ))); let r = 1; for (let j = 0; j < n; j++) if (j !== i && ys[k * n + j] < ys[k * n + i]) r++; return r; };
  const progress = (t, i) => prog(Math.max(0, Math.min(N - 1, Math.round(t * SAMPLE_HZ))), i);
  const late = leads.filter((l) => l.p >= 0.7 && l.p <= 0.95).length; const nearY = y0 - 0.85 * span;
  const near = run.events.filter((e) => e.y < nearY && e.t <= tw + 0.5 && e.j > 0.8).length;
  let streak = 0; let bestStreak = 0; let lastPin = -9; if (winner >= 0) for (const e of run.events) { if (e.kind === KIND.PIN && e.a === winner) { streak = e.t - lastPin < 0.7 ? streak + 1 : 1; lastPin = e.t; bestStreak = Math.max(bestStreak, streak); } }
  const inRace = run.events.filter((e) => e.t <= tw); const peak = inRace.reduce((m, e) => Math.max(m, e.j), 0);
  return { winner, second, tw, margin, leads, late, near, streak: bestStreak, peak, density: inRace.length / Math.max(1, Math.min(tw, run.end)), rankAt, progress, leaders, N };
}
// 모든 시나리오가 함께 쓰는 기본 점수. 시나리오마다 결정적 장면 점수를 더한다
export function baseScore(m) {
  const tight = m.margin == null ? 0 : m.margin >= 0.05 && m.margin <= 0.4 ? 30 : m.margin < 0.05 ? 12 : Math.max(0, 16 - 10 * (m.margin - 0.4));
  return 2 * Math.min(12, m.leads.length) + 5 * 2 * Math.min(5, m.late) + 1.2 * Math.min(15, m.near) + tight + 2 * Math.min(6, m.streak) + Math.min(10, m.peak) + Math.min(8, m.density / 3);
}
