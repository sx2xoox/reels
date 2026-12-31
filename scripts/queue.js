#!/usr/bin/env node
// 게시 대기열 관리
//   node scripts/queue.js add --episode 4 --base-url https://.../ep004   렌더 결과를 대기열에
//   node scripts/queue.js posted --id 4 [--url https://www.instagram.com/reel/...]
//   node scripts/queue.js pending      미게시 편수만 출력
//   node scripts/queue.js next         다음 화 번호만 출력
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { emptyQueue, IG_URL, markPosted, pendingJobs, upsertJob } from '../src/queue.js';
import { loadSeason, nextEpisode } from '../src/season.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data', 'queue.json');
const load = () => (fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : emptyQueue());
const save = (q) => fs.writeFileSync(FILE, `${JSON.stringify(q, null, 2)}\n`);
const { positionals: [cmd], values: a } = parseArgs({ allowPositionals: true, options: { episode: { type: 'string' }, 'base-url': { type: 'string' }, dir: { type: 'string' }, id: { type: 'string' }, url: { type: 'string' } } });

if (cmd === 'add') {
  const ep = Number(a.episode);
  const dir = a.dir ?? path.join(ROOT, 'out', `ep${String(ep).padStart(3, '0')}`);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  if (meta.episode !== ep) throw new Error(`meta.json 의 화 번호(${meta.episode})가 ${ep} 와 달라요`);
  save(upsertJob(load(), {
    id: ep, episode: ep, status: 'done', video_url: `${a['base-url']}/reel.mp4`, cover_url: `${a['base-url']}/cover.jpg`,
    caption: fs.readFileSync(path.join(dir, 'caption.txt'), 'utf8').trim(), song: meta.song.title, winner: meta.winner, duration: meta.duration, finished_at: new Date().toISOString(),
  }));
  console.log(`대기열에 #${ep} 추가`);
} else if (cmd === 'posted') {
  if (a.url && !IG_URL.test(a.url)) throw new Error('인스타그램 주소가 아니에요');
  const r = markPosted(load(), Number(a.id), a.url);
  if (r.changed) save(r.queue);
  console.log(JSON.stringify({ changed: r.changed }));
} else if (cmd === 'pending') console.log(pendingJobs(load()).length);
else if (cmd === 'next') console.log(nextEpisode(loadSeason(ROOT)));
else { console.error('사용법: queue.js add|posted|pending|next'); process.exit(1); }
