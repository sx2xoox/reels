// 렌더러 실행과 ffmpeg 인코딩
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { FPS } from '../laws/common.js';

export function buildRenderer(root) {
  const src = path.join(root, 'src', 'render', 'render.cpp'); const bin = path.join(root, '.cache', 'render');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(path.dirname(bin), { recursive: true });
    execFileSync(process.env.CXX ?? 'g++', ['-O3', '-march=native', '-ffast-math', '-std=c++17', '-pthread', src, '-o', bin], { stdio: 'inherit' });
  }
  return bin;
}
const raw = (scale) => ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${1080 * scale}x${1920 * scale}`];

export function renderStill(bin, scene, frame, file, { scale = 1, spp = 20 } = {}) {
  const px = execFileSync(bin, [scene, '--scale', String(scale), '--spp', String(spp), '--from', String(frame), '--to', String(frame + 1)], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...raw(scale), '-i', '-', '-q:v', '2', file], { input: px });
}

export async function renderVideo(bin, scene, duration, file, { lite = false } = {}) {
  const scale = lite ? 0.5 : 1; const bt = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
  const r = spawn(bin, [scene, '--scale', String(scale), '--spp', lite ? '8' : '10'], { stdio: ['ignore', 'pipe', 'inherit'] });
  // 소리는 없다. 업로드 호환을 위해 빈 오디오 트랙만 넣는다
  const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...raw(scale), '-framerate', String(FPS), '-i', '-', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-vf', `${lite ? 'scale=1080:1920:flags=lanczos,' : ''}scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-g', '60', ...bt, '-c:a', 'aac', '-b:a', '96k', '-t', String(duration), '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  f.stdin.on('error', () => {}); // ffmpeg 가 먼저 죽으면 아래 종료 코드로 알린다
  r.stdout.pipe(f.stdin);
  const done = (p, name) => new Promise((ok, no) => { p.on('error', no); p.on('close', (c) => (c === 0 ? ok() : no(new Error(`${name} 종료 코드 ${c}`)))); });
  try { await Promise.all([done(r, '렌더러'), done(f, 'ffmpeg')]); } catch (e) { r.kill(); f.kill(); throw e; }
}
