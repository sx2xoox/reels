#!/usr/bin/env node
// 완성본 검수: 규격, 음량, 그리고 "mp4 안의 실제 소리"가 악보 시각과 맞는지 온셋을 재서 확인한다.
//   node scripts/verify.js --episode 1
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadPool, prepareSong } from '../src/song.js';
import { buildCourse } from '../src/course.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({ options: { episode: { type: 'string', default: '1' }, dir: { type: 'string' } } });
const dir = a.dir ?? path.join(ROOT, 'out', `ep${a.episode.padStart(3, '0')}`);
const file = path.join(dir, 'reel.mp4');
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
const errors = [];
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : 'FAIL '} ${msg}`); if (!ok) errors.push(msg); };

const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
const v = p.streams.find((s) => s.codec_type === 'video');
const s = p.streams.find((x) => x.codec_type === 'audio');
const dur = Number(p.format.duration);
check(v.codec_name === 'h264' && v.width === 1080 && v.height === 1920 && v.r_frame_rate === '30/1' && v.pix_fmt === 'yuv420p', `영상 ${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate} ${v.pix_fmt}`);
check(s?.codec_name === 'aac', `음성 ${s?.codec_name} ${s?.sample_rate}Hz`);
check(dur >= 25 && dur <= 45, `길이 ${dur.toFixed(2)}초`);
check(Math.abs(Number(v.duration) - Number(s.duration)) < 0.1, '영상·음성 길이 일치');
for (const f of ['cover.jpg', 'caption.txt']) check(fs.existsSync(path.join(dir, f)) && fs.statSync(path.join(dir, f)).size > 20, f);

const loud = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const I = Number([...loud.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1]);
const TP = Number([...loud.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)].at(-1)?.[1]);
check(I > -17 && I < -12, `음량 ${I} LUFS`);
check(TP < 0, `피크 ${TP} dBTP`);

// 온셋: 말렛 타격음(고역)의 전후 6ms 에너지 차가 가장 큰 지점 vs 타격 시각. 1ms 단위
const SR = 48000;
const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-af', 'highpass=f=3500,highpass=f=3500', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const x = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~3)));
const HOP = SR / 1000;
const sum = [0];
for (let i = 0; i + HOP <= x.length; i += HOP) { let e = 0; for (let k = 0; k < HOP; k++) e += x[i + k] ** 2; sum.push(sum.at(-1) + e); }
const level = (from, to) => Math.log10((sum[to] - sum[from]) / (to - from) + 1e-8);
const song = prepareSong(loadPool(ROOT).find((q) => q.id === meta.song.id), ROOT, !!(meta.seed & 1));
const course = buildCourse(song, meta.seed);
const hits = [...new Set([...song.teams.flat().filter((e) => !e.echo).map((e) => e.t), song.T].map((t) => t.toFixed(4)))].map(Number);
const sync = (shift) => {
  const err = hits.map((t) => {
    const c = Math.round((t + shift) * 1000);
    let best = -Infinity; let at = 0;
    for (let k = -50; k <= 50; k++) { const d = level(c + k, c + k + 6) - level(c + k - 6, c + k); if (d > best) { best = d; at = k; } }
    return at;
  }).sort((q, w) => q - w);
  return { med: err[err.length >> 1], within: err.filter((e) => Math.abs(e) <= 12).length / err.length };
};
const real = sync(0);
const control = sync(0.03); // 일부러 30ms 어긋나게 재서 측정기가 어긋남을 잡아내는지 확인
check(Math.abs(real.med) <= 12, `박자 싱크: 소리-타격 시각 차 중앙값 ${real.med}ms (1프레임=33ms)`);
check(real.within > 0.9, `박자 편차: ${hits.length}타 중 ${(real.within * 100).toFixed(0)}% 가 ±12ms 안`);
check(control.within < 0.5, `측정기 대조군: 30ms 어긋내면 ${(control.within * 100).toFixed(0)}% 만 합격`);
check(course.winner === ['RED', 'BLUE'].indexOf(meta.winner), `승자 ${meta.winner}, ${meta.marginMs}ms 차, 선두교체 ${meta.leadChanges}회`);
if (errors.length) { console.error(`검수 실패 ${errors.length}건`); process.exit(1); }
console.log('검수 통과');
