// 후보 판을 여러 코어로 나눠 돌리고 miracleScore 1위를 고른다. 코어 수와 상관없이 결과는 같다
import os from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { getScenario, makeCourse, play } from './scenarios/index.js';
import { hashSeed } from './rng.js';

const better = (a, b) => !b || a.score > b.score || (a.score === b.score && a.run < b.run);
const COURSES = 4; // 후보 판을 코스 4개에 고르게 나눈다. 판 번호가 코스와 출발 배치를 함께 정한다
const courseOf = (seed, run, batch) => hashSeed(seed, 'course', (run % COURSES) + batch * COURSES);
function scan(id, seed, batch, from, to, step) {
  const sc = getScenario(id); const built = new Map(); let best = null; let hits = 0; let bad = 0;
  for (let r = from; r < to; r += step) {
    const cs = courseOf(seed, r, batch); if (!built.has(cs)) built.set(cs, makeCourse(sc, cs)); let p; try { p = play(sc, built.get(cs), cs, r); } catch (e) { if (e.name !== 'SimulationError') throw e; bad++; continue; } // 발산한 판은 버린다
    if (p.score > 0) { hits++; const c = { run: r, score: p.score }; if (better(c, best)) best = c; }
  }
  return { best, hits, bad };
}
if (!isMainThread && workerData?.scan) parentPort.postMessage(scan(...workerData.scan));

// 후보 candidates 판을 모두 돌리고 1위를 돌려준다. 조건을 만족하는 판이 없으면 새 코스로 더 돌리고, 돌린 판은 모두 후보 수에 더한다
export async function findMiracle(id, seed, candidates, { workers = os.availableParallelism(), maxBatches = 5, log = () => {} } = {}) {
  for (let b = 0; b < maxBatches; b++) {
    const lo = b * candidates; const hi = lo + candidates;
    const parts = await Promise.all(Array.from({ length: workers }, (_, w) => new Promise((ok, no) => { const t = new Worker(new URL(import.meta.url), { workerData: { scan: [id, seed, b, lo + w, hi, workers] } }); t.once('message', ok); t.once('error', no); })));
    const best = parts.reduce((x, p) => (p.best && better(p.best, x) ? p.best : x), null); const sum = (k) => parts.reduce((x, p) => x + p[k], 0);
    log(`후보 ${hi}판까지: 조건을 만족한 판 ${sum('hits')}개${sum('bad') ? `, 발산해 버린 판 ${sum('bad')}개` : ''}`);
    if (best) return { courseSeed: courseOf(seed, best.run, b), run: best.run, score: best.score, candidates: hi, qualified: sum('hits') };
  }
  throw new Error(`${candidates * maxBatches}판을 돌려도 조건에 맞는 판이 없어요`);
}
