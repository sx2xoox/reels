#!/usr/bin/env node
// 게시 대기열과 제작 이력, 우승 기록
//   node scripts/queue.js add --episode 4 --base-url https://.../ep004 [--dir 결과폴더]   검수를 통과한 편을 기록
//   node scripts/queue.js posted --id 4 [--url https://www.instagram.com/reel/...]
//   node scripts/queue.js pending | next
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { nextEpisode, recordEpisode } from '../src/plan.js';
import { recordResult } from '../src/season.js';
import { IG_URL, markPosted, pendingJobs, upsertJob } from '../src/queue.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const at = (f) => path.join(ROOT, 'data', f);
const load = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8')); const save = (f, d) => fs.writeFileSync(at(f), `${JSON.stringify(d, null, 2)}\n`);
const { positionals: [cmd], values: a } = parseArgs({ allowPositionals: true, options: { episode: { type: 'string' }, 'base-url': { type: 'string' }, dir: { type: 'string' }, id: { type: 'string' }, url: { type: 'string' } } });

if (cmd === 'add') {
  const ep = Number(a.episode); if (!a['base-url']) throw new Error('--base-url 이 필요해요'); const dir = a.dir ?? path.join(ROOT, 'out', `ep${String(ep).padStart(3, '0')}`);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')); if (meta.episode !== ep) throw new Error(`meta.json 의 화 번호(${meta.episode})가 ${ep} 와 달라요`);
  const history = recordEpisode(load('history.json'), meta);
  const queue = upsertJob(load('queue.json'), { id: ep, episode: ep, seed: meta.seed, candidates: meta.candidates, drama_score: meta.drama_score, finish_margin_s: meta.finish_margin_s, winner: meta.winner, status: 'done', video_url: `${a['base-url']}/reel.mp4`, cover_url: `${a['base-url']}/cover.jpg`, caption: fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8').trim(), duration: meta.duration, finished_at: meta.finished_at });
  save('season.json', recordResult(load('season.json'), { episode: ep, ...meta.result })); save('history.json', history); save('queue.json', queue); console.log(`대기열에 #${ep} 추가 (${meta.winner.name})`);
} else if (cmd === 'posted') {
  if (a.url && !IG_URL.test(a.url)) throw new Error('인스타그램 주소가 아니에요');
  const r = markPosted(load('queue.json'), Number(a.id), a.url); if (r.changed) save('queue.json', r.queue); console.log(JSON.stringify({ changed: r.changed }));
} else if (cmd === 'pending') console.log(pendingJobs(load('queue.json')).length);
else if (cmd === 'next') console.log(nextEpisode(load('history.json')));
else { console.error('사용법: queue.js add|posted|pending|next'); process.exit(1); }
