import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.js';

const env = { AUTOMATION_TOKEN: 't'.repeat(40), GITHUB_TOKEN: 'x', GITHUB_REPO: 'o/r' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
function setup(t) {
  const files = { 'data/queue.json': { sha: 1, data: { jobs: [1, 2].map((id) => ({ id, episode: id, scenario: 'edge-hang-drama', candidates: 800, miracle_score: 180.5, finish_margin_s: 0.21, winner: 4, duration: 36, status: 'done', video_url: `v${id}`, cover_url: `c${id}`, caption: '0.06°', posted_at: null, instagram_url: null })) } }, 'data/history.json': { sha: 1, data: { episodes: [{ episode: 1 }, { episode: 2 }] } } };
  const sent = []; const state = { conflicts: 0, files, sent };
  t.mock.method(globalThis, 'fetch', async (url, init = {}) => {
    const p = new URL(url).pathname.replace('/repos/o/r', '').replace(/^\//, ''); const body = init.body && JSON.parse(init.body);
    if (p === '') return Response.json({ default_branch: 'dev' });
    if (p.endsWith('/dispatches')) { sent.push(body); return new Response(null, { status: 204 }); }
    const f = files[p.replace('contents/', '')];
    if (init.method === 'PUT') { if (state.conflicts-- > 0) { f.sha++; return new Response('{}', { status: 409 }); } if (body.sha !== f.sha) return new Response('{}', { status: 409 }); f.data = JSON.parse(Buffer.from(body.content, 'base64').toString()); f.sha++; return Response.json({}); }
    return Response.json({ content: b64(f.data), sha: f.sha });
  });
  const call = async (path, body, token = env.AUTOMATION_TOKEN) => { const r = await worker.fetch(new Request(`https://x/api/admin/${path}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers: { Authorization: `Bearer ${token}` } }), env); return { status: r.status, body: await r.json() }; };
  return { state, call };
}
test('토큰이 없거나 틀리거나 설정되지 않았으면 401', async (t) => {
  const { call } = setup(t); assert.equal((await call('jobs', undefined, 'nope')).status, 401);
  assert.equal((await worker.fetch(new Request('https://x/api/admin/jobs', { headers: { Authorization: 'Bearer a' } }), { ...env, AUTOMATION_TOKEN: 'a' })).status, 401);
});
test('목록과 영상 조회', async (t) => {
  const { call } = setup(t); const r = await call('jobs'); assert.deepEqual(r.body.pending, [1, 2]); assert.equal(r.body.next_episode, 3); assert.equal(r.body.jobs[0].id, 2);
  assert.deepEqual((await call('jobs/video?id=1')).body, { url: 'v1', cover_url: 'c1', caption: '0.06°', scenario: 'edge-hang-drama', candidates: 800, miracle_score: 180.5, finish_margin_s: 0.21, winner: 4, duration: 36 }); assert.equal((await call('jobs/video?id=9')).status, 404);
});
test('게시 표시는 충돌을 견디고 한 번만 된다', async (t) => {
  const { call, state } = setup(t); state.conflicts = 2; const b = { id: 1, instagram_url: 'https://www.instagram.com/reel/a/' };
  assert.deepEqual((await call('jobs/posted', b)).body, { changed: 1 }); assert.deepEqual((await call('jobs/posted', b)).body, { changed: 0 }); assert.equal(state.files['data/queue.json'].data.jobs[0].caption, '0.06°');
  assert.equal((await call('jobs/posted', { id: 'x' })).status, 400); assert.equal((await call('jobs/posted', { id: 2, instagram_url: 'https://evil.example' })).status, 400);
});
test('렌더 요청은 검증한 값만 넘긴다', async (t) => {
  const { call, state } = setup(t); assert.equal((await call('jobs', {})).status, 202); assert.equal((await call('jobs', { episode: 7, scenario: 'friendly-betrayal', seed: 0 })).status, 202);
  assert.deepEqual(state.sent, [{ ref: 'dev', inputs: { episode: '', scenario: '', seed: '', force: true } }, { ref: 'dev', inputs: { episode: '7', scenario: 'friendly-betrayal', seed: '0', force: true } }]);
  for (const b of [{ episode: 0 }, { scenario: '$(id)' }, { seed: -1 }, { seed: 1.5 }]) assert.equal((await call('jobs', b)).status, 400);
});
