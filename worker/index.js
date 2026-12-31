// 뮤즈(업로더)용 자동화 API. 모든 경로는 Authorization: Bearer <AUTOMATION_TOKEN> 이 있어야 열린다.
// DB 없이 이 저장소의 data/queue.json 이 곧 상태다. 게시 표시는 GitHub Contents API 의 sha 조건부 쓰기라
// 동시에 두 번 눌러도 한 번만 changed: 1 이 나온다.
import catalog from '../data/catalog.json' with { type: 'json' };
import { nextEpisode } from '../src/plan.js';
import { IG_URL, markPosted, pendingJobs } from '../src/queue.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

async function authorized(env, request) {
  const expected = (env.AUTOMATION_TOKEN ?? '').trim();
  if (expected.length < 32) return false; // 토큰이 없거나 짧으면 API 를 열지 않는다
  const m = (request.headers.get('Authorization') ?? '').match(/^Bearer\s+(.+)$/);
  if (!m) return false;
  const [a, b] = await Promise.all([m[1].trim(), expected].map((v) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
const gh = (env, path, init = {}) => fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path && `/${path}`}`, {
  ...init,
  headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'miracle-reels-api', 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
});
const decode = (b64) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
const encode = (obj) => { const u = new TextEncoder().encode(`${JSON.stringify(obj, null, 2)}\n`); let s = ''; for (const c of u) s += String.fromCharCode(c); return btoa(s); };

async function readJson(env, file) {
  const res = await gh(env, `contents/${file}${env.GITHUB_BRANCH ? `?ref=${encodeURIComponent(env.GITHUB_BRANCH)}` : ''}`);
  if (!res.ok) throw new Error(`github read ${file} ${res.status}`);
  const f = await res.json();
  return { data: decode(f.content), sha: f.sha };
}

// GITHUB_BRANCH 를 비워 두면 저장소의 기본 브랜치를 쓴다 (예약 렌더링도 기본 브랜치에서만 돈다)
async function branch(env) {
  if (env.GITHUB_BRANCH) return env.GITHUB_BRANCH;
  const res = await gh(env, '');
  if (!res.ok) throw new Error(`github repo ${res.status}`);
  return (await res.json()).default_branch;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/api\/admin\/(.+?)\/?$/);
    if (!m) return json({ error: 'not found' }, 404);
    if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return json({ error: 'not configured' }, 503);
    if (!(await authorized(env, request))) return json({ error: 'unauthorized' }, 401);
    const route = `${request.method} ${m[1]}`;
    try {
      if (route === 'GET jobs') {
        const [{ data }, history] = await Promise.all([readJson(env, 'data/queue.json'), readJson(env, 'data/history.json')]);
        return json({ jobs: [...data.jobs].reverse().slice(0, 50), pending: pendingJobs(data).map((j) => j.id), next_episode: nextEpisode(history.data) });
      }
      if (route === 'GET jobs/video') {
        const { data } = await readJson(env, 'data/queue.json');
        const job = data.jobs.find((j) => j.id === Number(url.searchParams.get('id')));
        return job ? json({ url: job.video_url, cover_url: job.cover_url, caption: job.caption, scenario: job.scenario, candidates: job.candidates, miracle_score: job.miracle_score, finish_margin_s: job.finish_margin_s, winner: job.winner, duration: job.duration }) : json({ error: 'not found' }, 404);
      }
      if (route === 'POST jobs') {
        // 지금 바로 한 편 렌더링. 비운 값은 다음 화·카탈로그 순서·자동 시드로 채워진다
        const { episode, scenario, seed } = await request.json().then((b) => b ?? {}, () => ({}));
        if (episode != null && !(Number.isInteger(episode) && episode >= 1 && episode <= 99999)) return json({ error: 'bad episode' }, 400);
        if (scenario != null && !catalog.order.some((c) => c.scenario === scenario)) return json({ error: 'bad scenario' }, 400);
        if (seed != null && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) return json({ error: 'bad seed' }, 400);
        const res = await gh(env, 'actions/workflows/render.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: await branch(env), inputs: { episode: String(episode ?? ''), scenario: scenario ?? '', seed: String(seed ?? ''), force: true } }) });
        if (!res.ok) throw new Error(`github dispatch ${res.status}`);
        return json({ queued: true }, 202);
      }
      if (route === 'POST jobs/posted') {
        const body = await request.json().catch(() => ({}));
        const id = Number(body.id);
        const ig = typeof body.instagram_url === 'string' ? body.instagram_url.trim() : '';
        if (!Number.isSafeInteger(id) || id < 1) return json({ error: 'bad id' }, 400);
        if (ig && !IG_URL.test(ig)) return json({ error: 'bad instagram_url' }, 400);
        for (let k = 0; k < 5; k++) {
          const { data, sha } = await readJson(env, 'data/queue.json');
          const r = markPosted(data, id, ig);
          if (!r.changed) return json({ changed: 0 });
          const res = await gh(env, 'contents/data/queue.json', { method: 'PUT', body: JSON.stringify({ message: `posted: #${id}`, content: encode(r.queue), sha, ...(env.GITHUB_BRANCH ? { branch: env.GITHUB_BRANCH } : {}) }) });
          if (res.ok) return json({ changed: 1 });
          if (res.status !== 409 && res.status !== 422) throw new Error(`github write ${res.status}`);
        }
        return json({ error: 'busy' }, 503);
      }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(route, e);
      return json({ error: 'server' }, 502);
    }
  },
};
