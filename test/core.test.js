import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashSeed, makeRng } from '../src/rng.js';
import { drift, guard, record, rk4, SimulationError, symplecticEuler, verlet } from '../src/sim/index.js';
import { nextEpisode, planEpisode, recordEpisode } from '../src/plan.js';
import { emptyQueue, markPosted, pendingJobs, upsertJob } from '../src/queue.js';

const osc = ([x, v]) => [v, -x];
test('rk4 는 4차 정확도로 조화 진동을 푼다', () => {
  const err = (n) => { let s = [1, 0]; for (let i = 0; i < n; i++) s = rk4(osc, s, 1 / n); return Math.abs(s[0] - Math.cos(1)); };
  assert.ok(err(20) < 1e-6); const r = err(20) / err(40); assert.ok(r > 12 && r < 40, `수렴비 ${r}`);
});
test('심플렉틱 적분은 오래 돌려도 에너지가 새지 않는다', () => {
  const x = [1]; const v = [0]; let p = 1; let q = 0; const e = []; const f = [];
  for (let i = 0; i < 100000; i++) { symplecticEuler(x, v, () => -x[0], 0.01); [p, q] = verlet(p, q, (a) => -a, 0.01); e.push(x[0] ** 2 + v[0] ** 2); f.push(p * p + q * q); }
  assert.ok(drift(e) < 0.02); assert.ok(drift(f) < 1e-4);
});
test('발산하면 즉시 실패한다', () => {
  assert.throws(() => guard([0, NaN]), SimulationError); assert.throws(() => guard([Infinity]), SimulationError);
  assert.throws(() => record(([x]) => [x * x], [1], { dt: 0.1, steps: 100, label: 'x' }), SimulationError);
});
test('난수는 시드로 재현된다', () => { const a = makeRng(hashSeed('a', 1)); const b = makeRng(hashSeed('a', 1)); for (let i = 0; i < 50; i++) assert.equal(a.next(), b.next()); });

const catalog = { order: [{ law_id: 'a' }, { law_id: 'b', enabled: false }, { law_id: 'c' }] };
test('편성: 켜진 법칙을 순환하고 같은 조합을 다시 쓰지 않는다', () => {
  let h = { episodes: [] };
  for (let i = 0; i < 40; i++) { const p = planEpisode(catalog, h, nextEpisode(h)); assert.equal(p.law_id, i % 2 ? 'c' : 'a'); h = recordEpisode(h, { ...p, finished_at: 't' }); }
  assert.equal(new Set(h.episodes.map((e) => `${e.law_id}/${e.seed}`)).size, 40); assert.equal(nextEpisode(h), 41);
  const old = h.episodes[4]; assert.deepEqual(planEpisode(catalog, h, 5), { episode: 5, law_id: old.law_id, seed: old.seed, params: {} });
  assert.throws(() => planEpisode(catalog, h, 41, { law_id: old.law_id, seed: old.seed }), /이미 쓴/); assert.throws(() => planEpisode(catalog, h, 0)); assert.throws(() => planEpisode(catalog, h, 41, { law_id: 'zz' }));
});
test('대기열: 다시 렌더링해도 게시 기록이 남고, 게시 표시는 한 번만 된다', () => {
  let q = upsertJob(emptyQueue(), { id: 1, status: 'done', caption: 'x' }); assert.equal(pendingJobs(q).length, 1);
  let r = markPosted(q, 1, 'https://www.instagram.com/reel/a'); assert.equal(r.changed, 1); q = upsertJob(r.queue, { id: 1, status: 'done', caption: 'y' });
  assert.equal(q.jobs[0].instagram_url, 'https://www.instagram.com/reel/a'); r = markPosted(q, 1); assert.equal(r.changed, 0); assert.equal(markPosted(q, 9).changed, 0);
});
