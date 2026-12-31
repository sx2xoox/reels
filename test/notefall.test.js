import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPool, prepareSong, songFor } from '../src/song.js';
import { ballAt, BAR_H, buildCourse, G, measure, R, side } from '../src/course.js';
import { soundEvents } from '../src/audio.js';
import { recordResult, standings } from '../src/season.js';
import { emptyQueue, markPosted, pendingJobs, upsertJob } from '../src/queue.js';
import worker from '../worker/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pool = loadPool(ROOT);
const findCourse = (meta) => {
  const songs = [prepareSong(meta, ROOT), prepareSong(meta, ROOT, true)];
  for (let s = 1; s < 1500; s++) { const c = buildCourse(songs[s & 1], s); if (c) return { song: songs[s & 1], course: c }; }
  throw new Error('코스 없음');
};
// 공 중심에서 바(기울어진 직사각형) 표면까지 거리
const distToBar = (x, y, b, s) => {
  const ca = Math.cos(b.tilt * s); const sa = Math.sin(b.tilt * s);
  const dx = x - b.cx * s; const dy = y - b.cy;
  return Math.hypot(Math.max(0, Math.abs(dx * ca + dy * sa) - b.len / 2), Math.max(0, Math.abs(-dx * sa + dy * ca) - BAR_H / 2));
};

test('곡 풀: 5곡 이상, 화 번호로 순환', () => {
  assert.ok(pool.length >= 5);
  assert.equal(songFor(pool, 1).id, songFor(pool, 1 + pool.length).id);
  assert.notEqual(songFor(pool, 1).id, songFor(pool, 2).id);
});

for (const meta of pool) test(`${meta.id}: 박자·물리·길이`, () => {
  const { song, course } = findCourse(meta);
  assert.ok(course.duration >= 25 && course.duration <= 45, `길이 ${course.duration}`);
  course.lanes.forEach((l, tm) => {
    const s = side(tm);
    // 모든 타격: 음표 시각에 공이 그 바에 정확히 닿아 있다
    song.teams[tm].forEach((e, i) => {
      const hit = l.hits[i + 1];
      assert.equal(hit.t, e.t);
      const [x, y] = ballAt(course, tm, e.t);
      assert.ok(Math.abs(distToBar(x, y, l.bars[i + 1], s) - R) < 0.002, `접촉 오차 ${distToBar(x, y, l.bars[i + 1], s) - R}`);
    });
    // 어떤 순간에도 바를 뚫고 지나가지 않는다
    for (let t = 0; t < course.T; t += 1 / 240) {
      const [x, y] = ballAt(course, tm, t);
      for (const b of l.bars) if (Math.abs(b.cy - y) < 1.6) assert.ok(distToBar(x, y, b, s) > R - 0.05, `관통 t=${t}`);
    }
    // 타격 사이에는 중력만 받는다 (연속 궤적)
    for (let i = 1; i < l.segs.length; i++) {
      const p = l.segs[i - 1]; const q = p.t1 - p.t0;
      assert.ok(Math.abs(p.y0 + p.vy * q - (G * q * q) / 2 - l.segs[i].y0) < 1e-6);
    }
  });
  // 결승: 승자가 마지막 음에 정확히, 진 팀은 그 뒤에
  assert.ok(Math.abs(ballAt(course, course.winner, course.T)[1] - course.yBall) < 1e-6);
  assert.ok(ballAt(course, 1 - course.winner, course.T)[1] > course.yBall + 0.02);
  // 구간 안의 음표가 전부 소리로 난다 (화음 솎아내기로 빠진 중복음 제외, 시각 기준)
  const ev = soundEvents(song, course);
  assert.ok(ev.every((e) => Number.isFinite(e.t) && e.pitch >= 36 && e.pitch <= 96));
  assert.ok(measure(course).changes.length >= 1);
});

test('같은 시드 = 같은 결과', () => {
  const { song, course } = findCourse(pool[1]);
  assert.deepEqual(ballAt(buildCourse(song, course.seed), 0, 9.87), ballAt(course, 0, 9.87));
});

test('시즌: 다시 렌더링해도 두 번 세지 않고, 연승을 센다', () => {
  let s = { season: 1, seasonStart: 1, history: [] };
  for (const [episode, winner] of [[1, 'RED'], [2, 'BLUE'], [3, 'BLUE'], [3, 'BLUE']]) s = recordResult(s, { episode, winner, song: 'x' });
  assert.deepEqual(standings(s).score, { RED: 1, BLUE: 2 });
  assert.deepEqual(standings(s).streak, { team: 'BLUE', count: 2 });
  assert.deepEqual(standings(s, 2).score, { RED: 1, BLUE: 0 });
});

test('대기열: 중복 게시 방지, 재렌더가 게시 기록을 지우지 않음', () => {
  let q = upsertJob(emptyQueue(), { id: 1, status: 'done', video_url: 'a' });
  let r = markPosted(q, 1, 'https://www.instagram.com/reel/x/');
  assert.equal(r.changed, 1);
  assert.equal(markPosted(r.queue, 1, '').changed, 0);
  q = upsertJob(r.queue, { id: 1, status: 'done', video_url: 'b' });
  assert.equal(pendingJobs(q).length, 0);
  assert.equal(q.jobs[0].video_url, 'b');
});

test('Worker API: 인증, 조회, 동시 게시 표시', async (t) => {
  const env = { AUTOMATION_TOKEN: 'k'.repeat(40), GITHUB_TOKEN: 'g', GITHUB_REPO: 'o/r' };
  const files = { 'data/queue.json': { sha: 1, body: { jobs: [{ id: 1, status: 'done', video_url: 'v', cover_url: 'c', caption: 'é 한글', posted_at: null }] } }, 'data/season.json': { sha: 1, body: { history: [{ episode: 1 }] } } };
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  let dispatched;
  globalThis.fetch = async (url, init = {}) => {
    if (url.endsWith('/repos/o/r')) return Response.json({ default_branch: 'trunk' });
    if (url.endsWith('/dispatches')) { dispatched = JSON.parse(init.body); return new Response(null, { status: 204 }); }
    const f = files[new URL(url).pathname.replace('/repos/o/r/contents/', '')];
    if (init.method === 'PUT') {
      const b = JSON.parse(init.body);
      if (b.sha !== f.sha) return new Response('{}', { status: 409 });
      f.sha++; f.body = JSON.parse(Buffer.from(b.content, 'base64').toString());
      return Response.json({});
    }
    return Response.json({ sha: f.sha, content: Buffer.from(JSON.stringify(f.body)).toString('base64') });
  };
  const call = (p, init = {}, token = env.AUTOMATION_TOKEN) => worker.fetch(new Request(`https://x/api/admin/${p}`, { ...init, headers: { Authorization: `Bearer ${token}` } }), env);
  assert.equal((await call('jobs', {}, 'wrong')).status, 401);
  assert.equal((await worker.fetch(new Request('https://x/api/admin/jobs', { headers: { Authorization: 'Bearer ' } }), { ...env, AUTOMATION_TOKEN: '' })).status, 401);
  const list = await (await call('jobs')).json();
  assert.deepEqual([list.pending, list.next_episode, list.jobs[0].caption], [[1], 2, 'é 한글']);
  assert.equal((await (await call('jobs/video?id=1')).json()).url, 'v');
  const post = () => call('jobs/posted', { method: 'POST', body: JSON.stringify({ id: 1, instagram_url: 'https://www.instagram.com/reel/abc/' }) }).then((r) => r.json());
  const both = await Promise.all([post(), post()]);
  assert.equal(both[0].changed + both[1].changed, 1);
  assert.equal((await call('jobs/posted', { method: 'POST', body: JSON.stringify({ id: 1, instagram_url: 'https://evil.example/' }) })).status, 400);
  assert.equal((await call('jobs', { method: 'POST', body: JSON.stringify({ episode: 7 }) })).status, 202);
  assert.deepEqual([dispatched.ref, dispatched.inputs.episode], ['trunk', '7']);
  assert.equal((await call('jobs', { method: 'POST', body: JSON.stringify({ episode: -1 }) })).status, 400);
});
