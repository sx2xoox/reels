#!/usr/bin/env node
// 완성본 검수. 하나라도 실패하면 exit 1 -> 업로드와 기록이 막힌다.
//   node scripts/verify.js --episode 1   또는   --dir out/preview-chaos-42
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { getLaw } from '../src/laws/index.js';
import { buildTracks } from '../src/render/scene.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: a } = parseArgs({ options: { episode: { type: 'string' }, dir: { type: 'string' } } });
if (!a.dir && !a.episode) throw new Error('--episode N 또는 --dir 경로가 필요해요');
const dir = a.dir ?? path.join(ROOT, 'out', `ep${a.episode.padStart(3, '0')}`); const file = path.join(dir, 'reel.mp4');
let failed = 0; const check = (ok, msg) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${msg}`); if (!ok) failed++; };
const finish = () => { if (failed) { console.error(`검수 실패 ${failed}건`); process.exit(1); } console.log('검수 통과'); };

// 1. 파일
let whole = true;
for (const f of ['reel.mp4', 'cover.jpg', 'caption.txt', 'meta.json']) { const p = path.join(dir, f); const ok = fs.existsSync(p) && fs.statSync(p).size > 0; whole &&= ok; check(ok, `파일 ${f}`); }
if (!whole) finish();
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
if (a.episode) check(meta.episode === Number(a.episode), `화 번호 ${meta.episode}`);

// 2~3. 영상·음성 규격
const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file])); const v = p.streams.find((s) => s.codec_type === 'video'); const s = p.streams.find((q) => q.codec_type === 'audio'); const dur = Number(p.format.duration);
check(v?.codec_name === 'h264' && v.profile === 'High' && v.width === 1080 && v.height === 1920 && v.r_frame_rate === '30/1' && v.pix_fmt === 'yuv420p', `영상 ${v?.codec_name} ${v?.profile} ${v?.width}x${v?.height} ${v?.r_frame_rate} ${v?.pix_fmt}`);
check([v?.color_space, v?.color_primaries, v?.color_transfer].every((c) => c === 'bt709'), `색공간 ${v?.color_space}`);
check(dur >= 12 && dur <= 45, `길이 ${dur.toFixed(2)}초`); check(Math.abs(dur - meta.duration) < 0.1, '시뮬레이션과 영상 길이 일치');
check(s?.codec_name === 'aac' && s.sample_rate === '48000' && s.channels === 2, `음성 트랙 ${s?.codec_name} ${s?.sample_rate}Hz`);
const vol = Number(spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/max_volume: (-?[\d.]+|-inf)/)?.[1].replace('-inf', '-999')); check(vol <= -80, `무음 (최대 ${vol}dB)`);

// 4. 물리: 기록된 시드로 다시 계산해 확인한다
const law = getLaw(meta.law_id); const sim = law.simulate(meta.seed, meta.params);
for (const c of law.verify(sim)) check(c.ok, `${c.name}: ${c.detail}`);
try { buildTracks(sim, law.buildScene(sim)); check(true, '모든 프레임 좌표에 NaN·무한대 없음'); } catch (e) { check(false, e.message); }
check(Math.abs(sim.duration - meta.duration) < 1e-9, '같은 시드로 재현됨');

// 5. 화면: 멈추거나 검은 영상이 아닌지. 초당 6장을 135x240 으로 줄여 픽셀마다 밝기 변화 폭을 잰다
const W = 135; const H = 240; const px = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=6,scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }); const N = Math.floor(px.length / (W * H));
let moved = 0; let sum = 0;
for (let i = 0; i < W * H; i++) { let lo = 255; let hi = 0; for (let f = 0; f < N; f++) { const q = px[f * W * H + i]; lo = Math.min(lo, q); hi = Math.max(hi, q); } if (hi - lo > 6) moved++; sum += hi; }
let hold = 0; let longest = 0; for (let f = 1; f < N; f++) { let c = 0; for (let i = 0; i < W * H; i++) if (Math.abs(px[f * W * H + i] - px[(f - 1) * W * H + i]) > 6) c++; hold = c < 4 ? hold + 1 : 0; longest = Math.max(longest, hold); }
check(moved / (W * H) >= 0.1, `화면 변화 ${((moved / (W * H)) * 100).toFixed(0)}%`); check(sum / (W * H) > 40, '검은 화면 아님'); check(longest / 6 < 5, `가장 긴 정지 ${(longest / 6).toFixed(1)}초`);
finish();
