#!/usr/bin/env node
// 파헬벨 캐논(1680년대, 퍼블릭 도메인)을 악보에서 직접 옮겨 적어 assets/midi/canon-in-d.mid 를 만든다.
// 공개된 MIDI 대부분이 CC BY / BY-SA 라서, 표기 의무가 없는 자체 시퀀스(CC0)를 쓴다.
import fs from 'node:fs';
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const num = (s) => 12 * (Number(s.at(-1)) + 1) + PC[s[0]] + (s.includes('#') ? 1 : 0);
const ground = 'D3 A2 B2 F#2 G2 D2 G2 A2'.split(' ');
const chords = ['A3 F#3', 'E3 C#3', 'F#3 D3', 'C#3 A2', 'D3 B2', 'A2 F#2', 'D3 B2', 'E3 C#3'];
const violin = [
  [1, 'F#5 E5 D5 C#5 B4 A4 B4 C#5'],
  [0.5, 'D5 F#5 A5 G5 F#5 D5 F#5 E5 D5 B4 D5 A5 G5 B5 A5 G5'],
  [0.25, 'A5 A5 F#5 G5 A5 A5 F#5 G5 A5 A4 B4 C#5 D5 E5 F#5 G5 F#5 F#5 D5 E5 F#5 F#5 F#4 G4 A4 B4 A4 G4 A4 F#4 G4 A4 '
    + 'G4 G4 B4 A4 G4 G4 F#4 E4 F#4 E4 D4 E4 F#4 G4 A4 B4 G4 G4 B4 A4 B4 B4 C#5 D5 A4 B4 C#5 D5 E5 F#5 G5 A5'],
  [1, 'F#5 E5 D5 C#5 B4 A4 B4 C#5'],
];
const Q = 480;
const ev = [];
const add = (tr, beat, dur, pitch, vel) => { ev.push({ tr, t: Math.round(beat * Q), b: [0x90, pitch, vel] }, { tr, t: Math.round((beat + dur * 0.95) * Q), b: [0x80, pitch, 0] }); };
violin.forEach(([d, s], g) => {
  const list = s.split(/\s+/);
  let beat = g * 8;
  let i = 0;
  while (i < list.length) {
    // 같은 음 두 개로 적은 것은 8분음표(이음)
    const tie = d === 0.25 && list[i] === list[i + 1];
    add(0, beat, tie ? 0.5 : d, num(list[i]), 92);
    beat += tie ? 0.5 : d;
    i += tie ? 2 : 1;
  }
  if (g === 3) 'D5 C#5 B4 A4 G4 F#4 G4 E4'.split(' ').forEach((n, k) => add(0, 24 + k, 1, num(n), 80));
});
for (let g = 0; g < 4; g++) {
  ground.forEach((n, k) => {
    add(1, g * 8 + k, 0.9, num(n), 78);
    if (g !== 2) for (const c of chords[k].split(' ')) add(1, g * 8 + k + 0.5, 0.45, num(c) + 12, 58);
  });
}
for (const n of ['D5', 'A4', 'F#4']) add(0, 32, 4, num(n), 96);
for (const n of ['D3', 'D2']) add(1, 32, 4, num(n), 88);

const vlq = (v) => { const o = [v & 127]; while ((v >>= 7)) o.unshift((v & 127) | 128); return o; };
const chunk = (id, data) => Buffer.concat([Buffer.from(id), Buffer.from([data.length >>> 24, (data.length >> 16) & 255, (data.length >> 8) & 255, data.length & 255]), Buffer.from(data)]);
const track = (list, head = []) => {
  const out = [...head];
  let t = 0;
  for (const e of list.sort((a, b) => a.t - b.t || a.b[0] - b.b[0])) { out.push(...vlq(e.t - t), ...e.b); t = e.t; }
  return chunk('MTrk', [...out, 0, 0xff, 0x2f, 0]);
};
const us = Math.round(6e7 / 68);
const head = [0, 0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8];
fs.writeFileSync(new URL('../assets/midi/canon-in-d.mid', import.meta.url), Buffer.concat([
  chunk('MThd', [0, 1, 0, 2, Q >> 8, Q & 255]), track(ev.filter((e) => e.tr === 0), head), track(ev.filter((e) => e.tr === 1)),
]));
