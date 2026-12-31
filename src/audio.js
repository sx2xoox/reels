// 음색 합성. 모든 소리는 여기서 만든다 (외부 음원·샘플 없음).
//   바 타격 = 로즈우드 마림바(모드 합성) + 펠트 피아노를 얇게 겹쳐 여운을 보탠다
//   결승판  = 낮은 바 + 비브라폰 톤
import { TEAMS } from './season.js';
const SR = 48000;
const hz = (p) => 440 * 2 ** ((p - 69) / 12);

function strike(L, R, t, pitch, gain, pan, o = {}) {
  const f = hz(pitch);
  const s0 = Math.round(t * SR);
  const low = Math.max(0, Math.min(1, (84 - pitch) / 48));
  const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4) * 1.414;
  const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4) * 1.414;
  // 마림바 바의 진동 모드(1 : 3.93 : 9.6)와 각 감쇠. 공명관이 기음을 길게 끈다
  const modes = [
    [1, 1, 0.32 + 0.75 * low],
    [2.0, 0.12 + 0.2 * low, 0.45 + 0.6 * low], // 2배음: 휴대폰 스피커에서도 낮은 음이 들리게
    [3.0, 0.05 + 0.1 * low, 0.3 + 0.3 * low],
    [3.93, 0.34 * (0.6 + gain), 0.09 + 0.08 * low],
    [9.6, 0.15 * (0.4 + gain), 0.035],
  ];
  if (o.bell) modes.push([1, 0.5, 2.2], [4.0, 0.12, 0.9]);
  const sustain = o.sustain ?? 0.34;
  modes.push([1.0007, sustain, 0.9 + 1.5 * low], [2.002, sustain * 0.28, 0.6 + 0.7 * low], [3.004, sustain * 0.07, 0.4]);
  for (const [r, a, d] of modes) {
    const fr = f * r;
    if (fr > 15000) continue;
    const n = Math.min(L.length - s0, Math.floor(d * 5.5 * SR));
    // 2차 공진기 점화식 (sin 호출 없이)
    const w = (2 * Math.PI * fr) / SR;
    const k = 2 * Math.cos(w);
    const dec = Math.exp(-1 / (d * SR));
    let y1 = 0;
    let y2 = -Math.sin(w);
    let env = a;
    const att = Math.floor(0.0016 * SR);
    for (let i = 0; i < n; i++) {
      const y = k * y1 - y2;
      y2 = y1; y1 = y;
      const e = i < att ? env * (i / att) : env;
      env *= dec;
      const v = y2 * e;
      if (s0 + i >= 0) { L[s0 + i] += v * gl; R[s0 + i] += v * gr; }
    }
  }
  // 말렛이 나무에 닿는 "톡": 아주 짧은 저역 통과 잡음
  let lp = 0;
  let seed = (s0 * 7919 + pitch * 104729) >>> 0;
  const nn = Math.floor(0.018 * SR);
  for (let i = 0; i < nn && s0 + i < L.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    lp += ((seed / 2147483648 - 1) - lp) * 0.3;
    const v = lp * Math.exp(-i / (0.0042 * SR)) * 0.6 * (0.5 + gain);
    L[s0 + i] += v * gl; R[s0 + i] += v * gr;
  }
}

// 작은 나무 방 울림: 콤 4 + 올패스 2 (아주 얕게)
function room(L, R, wet) {
  const n = L.length;
  const out = [new Float32Array(n), new Float32Array(n)];
  [L, R].forEach((x, ch) => {
    for (const [d, g] of [[1557, 0.74], [1617, 0.73], [1491, 0.75], [1422, 0.76]]) {
      const len = d + ch * 23;
      const b = new Float32Array(len);
      let p = 0;
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const y = b[p];
        lp += (y - lp) * 0.45;
        b[p] = x[i] + lp * g;
        if (++p === len) p = 0;
        out[ch][i] += y * 0.25;
      }
    }
    for (const d of [225, 556]) {
      const len = d + ch * 11;
      const b = new Float32Array(len);
      let p = 0;
      for (let i = 0; i < n; i++) {
        const y = b[p];
        const v = out[ch][i] + y * 0.5;
        b[p] = v;
        out[ch][i] = y - v * 0.5;
        if (++p === len) p = 0;
      }
    }
  });
  for (let i = 0; i < n; i++) { L[i] += out[0][i] * wet; R[i] += out[1][i] * wet; }
}

// 타격 목록. 검수(음·박자 대조)에도 그대로 쓴다
export function soundEvents(song, course) {
  const out = [];
  const lanePan = (tm) => (tm === 0 ? -0.3 : 0.3);
  song.teams.forEach((list, tm) => {
    for (const e of list) {
      e.notes.forEach((n, k) => out.push({ t: e.t, pitch: n.pitch, vel: n.vel * (k ? 0.72 : 1), pan: lanePan(tm), team: TEAMS[tm], echo: !!e.echo }));
      for (const x of e.extra ?? []) for (const n of x.notes) out.push({ t: x.t, pitch: n.pitch, vel: n.vel * 0.7, pan: lanePan(tm), team: TEAMS[tm], extra: true });
    }
  });
  const w = course.winner;
  for (const n of song.final.notes) out.push({ t: song.T, pitch: n.pitch, vel: 1, pan: lanePan(w) * 0.6, team: TEAMS[w], bell: true, final: true });
  // 진 팀도 결승판에 닿는다: 같은 화음을 여리게
  const top = song.final.notes[0];
  out.push({ t: song.T + course.margin, pitch: top.pitch, vel: 0.36, pan: lanePan(1 - w), team: TEAMS[1 - w], late: true });
  // 결승판 위 잔 바운스
  course.lanes.forEach((l, tm) => l.settle.forEach((s) => { if (s.v > 1.2) out.push({ t: s.t, pitch: Math.max(36, song.final.notes.at(-1).pitch + (tm === w ? 0 : 12)), vel: Math.min(0.22, s.v * 0.035), pan: lanePan(tm), team: TEAMS[tm], bounce: true }); }));
  return out.sort((a, b) => a.t - b.t);
}

export function renderAudio(song, course) {
  const n = Math.ceil(course.duration * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  for (const e of soundEvents(song, course)) {
    // 높은 음은 귀에 튀므로 조금 눌러 준다
    const tilt = 1 - Math.max(0, e.pitch - 76) * 0.016;
    const g = (0.16 + 0.84 * e.vel ** 1.5) * tilt;
    strike(L, R, e.t, e.pitch, g * 0.3, e.pan, { bell: e.bell, sustain: song.tone?.sustain });
  }
  room(L, R, 0.13);
  // 아주 가벼운 버스 컴프레서 + 끝 페이드
  let env = 0;
  const fade = Math.floor(0.7 * SR);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    env += (p - env) * (p > env ? 0.01 : 0.00006);
    let g = env > 0.5 ? (0.5 + (env - 0.5) * 0.45) / env : 1;
    if (n - i < fade) g *= Math.sin(((n - i) / fade) * (Math.PI / 2)) ** 2;
    L[i] *= g; R[i] *= g;
  }
  let peak = 1e-6;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  const k = (0.89 / peak) * 32767;
  for (let i = 0; i < n; i++) { buf.writeInt16LE(Math.round(L[i] * k), 44 + i * 4); buf.writeInt16LE(Math.round(R[i] * k), 46 + i * 4); }
  return buf;
}
