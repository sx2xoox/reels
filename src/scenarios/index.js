import { grid } from '../physics/course.js';
import { buildStatic, simulate } from '../physics/world.js';
import { hashSeed, makeRng } from '../rng.js';
import betrayal from './friendly-betrayal.js';
import clutch from './one-in-thousand-clutch.js';
import hang from './edge-hang-drama.js';
import { analyze, baseScore } from './score.js';
import steal from './last-second-steal.js';

export const SCENARIOS = Object.fromEntries([steal, clutch, hang, betrayal].map((s) => [s.id, s]));
export function getScenario(id) { if (!Object.hasOwn(SCENARIOS, id)) throw new Error(`없는 시나리오: ${id} (가능: ${Object.keys(SCENARIOS).join(', ')})`); return SCENARIOS[id]; }

export function makeCourse(sc, courseSeed) { const course = sc.build(makeRng(courseSeed)); return { course, statics: buildStatic(course) }; }
export const runSeed = (courseSeed, run) => hashSeed(courseSeed, 'run', run);
// 한 판: run 번호가 출발 배치를 정한다. 코스와 장치는 같은 화의 모든 판이 똑같다
export function play(sc, { course, statics }, courseSeed, run, { record = false, tail = 3 } = {}) {
  const balls = grid(makeRng(runSeed(courseSeed, run)), sc.count, sc.radius, { perRow: sc.perRow, spread: sc.spread }); const xs = []; const ys = [];
  const only = !!course.traps; let lastMove = 0; let firstAt = Infinity;
  const r = simulate(course, statics, balls, { maxTime: sc.maxRace + 4, stopAfter: 2, tail, record, onSample: (t, x, y, vx, vy, order) => {
    for (let i = 0; i < sc.count; i++) { xs.push(x[i]); ys.push(y[i]); if (Math.abs(vx[i]) + Math.abs(vy[i]) > 0.15) lastMove = t; }
    if (order.length && firstAt === Infinity) firstAt = t; // 멈췄거나, 너무 늦었거나, 유일한 생존자가 확정됐으면 끝낸다
    return t - lastMove > 3 || (order.length === 0 && t > sc.maxRace) || (only && t > firstAt + 6);
  } });
  const m = analyze(course, r, xs, ys); const inTime = m.tw >= sc.minRace && m.tw <= sc.maxRace; const j = inTime ? sc.judge(m, course, r, xs, ys) : null;
  return { run: r, m, verdict: j, score: j ? Math.round((baseScore(m) + j.bonus) * 10) / 10 : 0 };
}
