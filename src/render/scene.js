// 법칙의 장면(공·막대·띠·못·자취·글자)을 렌더러 입력 파일로 쓴다. 모든 프레임 좌표를 검사해 발산한 값이 있으면 실패시킨다.
import fs from 'node:fs';
import path from 'node:path';
import { guard } from '../sim/index.js';
import { FPS, SUB, VIEW } from '../laws/common.js';
import { FONT, INK, raster, text } from './type.js';

const n = (v) => (Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(6)));
export const frameCount = (sim) => Math.round(sim.duration * FPS);

// 모든 프레임의 좌표. 배열 하나에 [띠 채움..., (하위 구간+1) x (공 xyz각, 막대 6)]
export function buildTracks(sim, scene) {
  const FR = frameCount(sim); const ribbons = scene.ribbons ?? []; const nb = scene.balls.length; const nr = scene.rods?.length ?? 0;
  const size = ribbons.length + (SUB + 1) * (nb * 4 + nr * 6); const out = new Float32Array(FR * size); let o = 0; let top = 0;
  for (let f = 0; f < FR; f++) {
    const fill = scene.fills?.(f / FPS) ?? ribbons.map(() => -1); guard(fill, `프레임 ${f}`); if (fill.length !== ribbons.length) throw new Error('fills 개수 불일치');
    out.set(fill, o); o += fill.length;
    for (let s = 0; s <= SUB; s++) { // 180도 셔터
      const p = scene.frame((f + (s / SUB) * 0.5) / FPS); const rods = p.rods ?? [];
      if (p.balls.length !== nb || rods.length !== nr) throw new Error('물체 개수 불일치');
      p.balls.forEach((b, i) => { guard(b, `프레임 ${f} 공 ${i}`, 1e5); out.set(b, o); o += 4; top = Math.max(top, b[2] + scene.balls[i].r); });
      rods.forEach((r, i) => { guard(r, `프레임 ${f} 막대 ${i}`, 1e5); out.set(r, o); o += 6; top = Math.max(top, r[2] + scene.rods[i].r, r[5] + scene.rods[i].r); });
    }
  }
  return { data: out, top };
}

export function writeScene({ root, dir, law, sim, scene, cover = false }) {
  const { data, top } = buildTracks(sim, scene); const ribbons = scene.ribbons ?? []; const pegs = scene.pegs ?? []; const end = sim.duration + 1;
  const zmax = Math.max(1.3, top + 0.02, ...ribbons.map((r) => r.zc + r.hd + 0.02), ...pegs.map((p) => p[3] + 0.02));
  const L = [`video 1080 1920 ${FPS} ${frameCount(sim)} ${SUB}`, `view ${VIEW.w} ${VIEW.lift} ${VIEW.zp} ${n(zmax)}`];
  for (const r of ribbons) L.push(`ribbon ${r.pts.length} ${r.hh} ${n(r.zc)} ${n(r.hd)} ${r.color} ${r.seed} ${r.pts.map((p) => p.map(n).join(' ')).join(' ')}`);
  for (const p of pegs) L.push(`peg ${p.map(n).join(' ')}`);
  for (const b of scene.balls) L.push(`ball ${b.r} ${b.color}`);
  for (const r of scene.rods ?? []) L.push(`rod ${r.r} ${r.kind}`);

  // 벽에 인쇄된 글자: 질문 두 줄 -> 결과 두 줄. 커버에는 질문만 넣어 결과를 스포하지 않는다
  const cards = cover ? [[law.hook, -1, end, 0]] : [[law.hook, -1, Math.min(sim.hookUntil ?? Infinity, sim.revealAt - 0.15), 0.25], [sim.reveal ?? law.reveal, sim.revealAt, scene.loopText ? sim.duration - 1.6 : end, 0.25]];
  if (!cover && scene.loopText) cards.push([law.hook, sim.duration - 0.9, end, 0.3]); // 끝과 처음이 이어지는 편
  let k = 0;
  const decal = (w, h, body, x, y, ww, t0, t1, fade) => { const f = `t${k++}.rgba`; fs.writeFileSync(path.join(dir, f), raster(root, w, h, body)); L.push(`decal ${f} ${w} ${h} ${n(x)} ${n(y)} ${n(ww)} ${n((ww * h) / w)} ${n(t0)} ${n(t1)} ${fade}`); };
  for (const [lines, t0, t1, fade] of cards) {
    const size = Math.min(168, 1540 / (0.6 * Math.max(...lines.map((s) => s.length))));
    decal(1600, 420, lines.map((s, i) => text(800, 165 + i * 178, size, s, { fill: INK, font: FONT.B, anchor: 'middle', track: -0.015 })).join(''), -4.6, 6.75, 9.2, t0, t1, fade);
  }
  for (const l of scene.labels ?? []) { const w = 360; const h = 170; const ww = (l.size * w) / 150; decal(w, h, text(w - 10, 130, 150, l.text, { fill: INK, font: FONT.B, anchor: 'end' }), l.x - ww, l.y, ww, l.t0, l.t1, 0); }

  if (scene.ink?.length) { fs.writeFileSync(path.join(dir, 'ink.bin'), Buffer.from(Float32Array.from(scene.ink.flat()).buffer)); L.push(`ink ink.bin ${scene.inkDecay ?? 0}`); }
  fs.writeFileSync(path.join(dir, 'tracks.bin'), Buffer.from(data.buffer)); L.push('tracks tracks.bin');
  const file = path.join(dir, 'scene.txt'); fs.writeFileSync(file, `${L.join('\n')}\n`); return file;
}
