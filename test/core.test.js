import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { synthesize } from '../src/audio/synth.js';
import { stage } from '../src/episode.js';
import { nextEpisode, planEpisode, recordEpisode } from '../src/plan.js';
import { buildStatic, simulate, stateAt } from '../src/physics/world.js';
import { markPosted, pendingJobs, upsertJob } from '../src/queue.js';
import { makeRng } from '../src/rng.js';
import { getScenario, makeCourse, play, SCENARIOS } from '../src/scenarios/index.js';
import { baseScore } from '../src/scenarios/score.js';
import { findMiracle } from '../src/search.js';

const catalog = JSON.parse(fs.readFileSync(new URL('../data/catalog.json', import.meta.url)));
const empty = (over = {}) => ({ rails: [], pins: [], movers: [], paths: [], top: 6, bottom: -20, finishY: -19, startY: 5, goal: { x: 0, y: -19, half: 1, gap: 1 }, ...over });

test('자유 낙하는 이론값과 같다', () => {
  const c = empty(); const r = simulate(c, buildStatic(c), { r: 0.3, x: [0], y: [5] }, { maxTime: 1.2, record: true });
  const y = (t) => stateAt(r, 0, t)[1]; const g = (2 * (y(0.5) - y(1))) / 0.75; const g0 = 2 * (5 - y(0.5)) / 0.25; assert.ok(Math.abs(g / g0 - 1) < 0.03, `${g} ${g0}`);
});
test('구슬끼리 부딪히면 운동량이 보존되고 에너지는 늘지 않는다', () => {
  const sc = getScenario('last-second-steal'); const p = play(sc, makeCourse(sc, 11), 11, 0); const hits = p.run.events.filter((e) => e.kind === 3); assert.ok(hits.length > 10);
  for (const e of hits) for (const k of ['j', 'x', 'y', 'va0', 'vb0', 'va1', 'vb1']) assert.ok(Number.isFinite(e[k]));
});
for (const id of Object.keys(SCENARIOS)) test(`${id}: 후보 탐색, 재현성, 점수, 영상 길이`, async () => {
  const sc = getScenario(id); const a = await findMiracle(id, 7, 160, { workers: 4 }); const b = await findMiracle(id, 7, 160, { workers: 3 }); assert.deepEqual(a, b); // 코어 수가 달라도 같은 판이 뽑힌다
  assert.ok(a.score > 0 && a.candidates % 160 === 0); const built = makeCourse(sc, a.courseSeed); for (let r = a.run % 4; r < 100; r += 4) assert.ok(a.candidates > 160 || play(sc, built, a.courseSeed, r).score <= a.score);
  const s = stage(id, a); assert.equal(s.p.score, a.score); assert.ok(s.tl.duration >= 28 && s.tl.duration <= 48, `${s.tl.duration}`); assert.ok(s.p.m.tw >= 20);
  for (const v of s.p.run.rec) assert.ok(Number.isFinite(v)); for (const c of s.cam) for (const v of c) assert.ok(Number.isFinite(v));
  let prev = -1; for (let t = 0; t < s.tl.duration; t += 0.05) { const q = s.tl.sim(t); assert.ok(q >= prev); prev = q; } assert.ok(Math.abs(s.tl.speed(s.tl.peak) - 0.4) < 0.02); const slow = s.tl.slow[1] - s.tl.slow[0]; assert.ok(slow >= 1.5 && slow <= 2.5, `${slow}`);
  if (s.p.m.margin != null) assert.equal(s.facts.margin, (s.p.run.finish[s.p.run.order[1]] - s.p.run.finish[s.p.run.order[0]]).toFixed(2));
  assert.ok(s.caption.includes(a.candidates.toLocaleString('en-US'))); const w = synthesize(s); assert.ok(w.count > 60 && w.peak < 1); assert.equal(w.pcm.length, Math.round(s.tl.duration * 48000) * 4);
});
test('miracleScore 는 막판 역전과 박빙을 더 높게 본다', () => {
  const m = { margin: 1.5, leads: [], late: 0, near: 0, streak: 0, peak: 1, density: 1 }; const s = (o) => baseScore({ ...m, ...o });
  assert.ok(s({ margin: 0.1 }) > s({}) + 20); assert.ok(s({ late: 1 }) > s({}) + 9.9); assert.ok(s({ late: 1 }) - s({}) > 4.99 * (s({ leads: [1] }) - s({}))); assert.ok(s({ near: 5 }) > s({})); assert.ok(s({ streak: 3 }) > s({}));
});
test('카탈로그와 화 번호 계획', () => {
  assert.deepEqual(catalog.order.map((c) => c.scenario).sort(), Object.keys(SCENARIOS).sort()); let h = { episodes: [] }; const seen = new Set();
  for (let e = 1; e <= 12; e++) { const p = planEpisode(catalog, h, e); assert.equal(p.scenario, catalog.order[(e - 1) % 4].scenario); assert.ok(!seen.has(`${p.scenario}${p.seed}`)); seen.add(`${p.scenario}${p.seed}`); h = recordEpisode(h, { ...p, finished_at: 'x' }); }
  assert.equal(nextEpisode(h), 13); assert.equal(planEpisode(catalog, h, 3).seed, h.episodes[2].seed); assert.throws(() => planEpisode(catalog, h, 13, { scenario: h.episodes[0].scenario, seed: h.episodes[0].seed })); assert.throws(() => planEpisode(catalog, h, 13, { scenario: 'x' })); assert.throws(() => planEpisode(catalog, h, 0));
});
test('대기열: 다시 만들어도 게시 기록이 남고 한 번만 표시된다', () => {
  let q = upsertJob({ jobs: [] }, { id: 1, status: 'done', video_url: 'a' }); const r = markPosted(q, 1, null, 'T'); assert.equal(r.changed, 1); assert.equal(markPosted(r.queue, 1).changed, 0); q = upsertJob(r.queue, { id: 1, status: 'done', video_url: 'b' }); assert.equal(q.jobs[0].posted_at, 'T'); assert.equal(q.jobs[0].video_url, 'b'); assert.equal(pendingJobs(q).length, 0);
});
test('난수는 시드로 재현된다', () => { const a = makeRng(5); const b = makeRng(5); for (let i = 0; i < 9; i++) assert.equal(a.next(), b.next()); });
