// 후보 판을 여러 코어에서 돌려 가장 극적인 판을 고른다. 같은 시드·후보 수면 항상 같은 판이 뽑힌다
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { buildCourse } from './course.js';
import { measure, scoreDrama } from './drama.js';
import { hashSeed, makeRng } from './rng.js';
import { simulate } from './sim.js';

export const PLAYERS = 300;
export const courseOf = (seed, k) => buildCourse(makeRng(hashSeed('course', seed, Math.floor(k / 8))), PLAYERS); // 코스 하나에 8판씩
export const runOf = (seed, k, record = false) => simulate(courseOf(seed, k), hashSeed('run', seed, k), { record });
if (!isMainThread && workerData?.search === 'drama') { const { seed, from, step, count } = workerData; for (let k = from; k < count; k += step) { const m = measure(runOf(seed, k)); parentPort.postMessage({ k, score: scoreDrama(m), m }); } }

export async function findBest(seed, count, log = () => {}) {
  const step = Math.min(count, Math.max(1, os.availableParallelism())); const all = [];
  await Promise.all(Array.from({ length: step }, (_, from) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { search: 'drama', seed, from, step, count } }); w.on('message', (r) => { all.push(r); if (all.length % 40 === 0) log(`후보 ${all.length}/${count}`); }); w.on('error', no); w.on('exit', (c) => (c ? no(new Error(`탐색 작업자 종료 ${c}`)) : ok())); })));
  all.sort((a, b) => b.score - a.score || a.k - b.k); if (!all[0]?.m.valid) throw new Error('쓸 수 있는 판이 없어요. 후보 수를 늘려 주세요'); return { ...all[0], valid: all.filter((r) => r.m.valid).length, count };
}
