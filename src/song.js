// MIDI -> 두 팀이 나눠 치는 타격 목록.
//   1) 하이라이트 구간 자르기 (songs.json 지정값, 없으면 자동 추출)
//   2) 같은 순간의 음은 한 번의 타격으로 묶기 (화음 = 바 하나)
//   3) 선율/반주를 두 팀에 배정하고 악구마다 역할 교대. 빠른 패시지는 번갈아 친다
import fs from 'node:fs';
import path from 'node:path';
import { parseMidi } from './midi.js';

export const LEAD_IN = 0.62; // 영상 시작 -> 첫 음
const CHORD_WINDOW = 0.045; // 이 안에 붙은 음(꾸밈음 포함)은 한 타격
const MIN_GAP = 0.18; // 한 공이 연달아 칠 수 있는 최소 간격(초)
const HARD_GAP = 0.19;
const LONG_GAP = 0.68; // 이보다 오래 노는 공에게는 상대 음을 나눠 준다
const ECHO_GAP = 1.0; // 음악 자체가 쉬면 직전 화음을 여리게 한 번 더 (마림바 롤)
export const MUSIC_MIN = 22;
export const MUSIC_MAX = 36;

export function loadPool(root) {
  const dir = path.join(root, 'assets', 'midi');
  const file = path.join(dir, 'songs.json');
  const listed = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const known = new Set(listed.map((s) => s.file));
  // songs.json 에 없는 .mid 도 파일 이름순으로 자동 편입
  const extra = fs.readdirSync(dir)
    .filter((f) => /\.midi?$/i.test(f) && !known.has(f))
    .sort()
    .map((f) => {
      const id = f.replace(/\.midi?$/i, '');
      return { id, file: f, title: id.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), composer: '' };
    });
  const pool = [...listed, ...extra];
  if (!pool.length) throw new Error(`${dir} 에 MIDI 파일이 없어요`);
  for (const s of pool) if (!fs.existsSync(path.join(dir, s.file))) throw new Error(`songs.json 의 파일이 없어요: ${s.file}`);
  return pool;
}
export const songFor = (pool, episode) => pool[(((episode - 1) % pool.length) + pool.length) % pool.length];

// 자동 하이라이트: 마디 단위로 "가장 자주 되풀이되는 재료 = 주제" 를 찾아, 주제로 시작해
// 긴 음(종지)으로 끝나는 25~32초 구간을 고른다.
export function autoHighlight(midi) {
  const { num, den } = midi.meters[0];
  const bar = (num * 4) / den;
  const last = midi.notes.at(-1).beat;
  const bars = Math.max(1, Math.ceil((last + 0.01) / bar));
  const cells = Array.from({ length: bars }, () => []);
  for (const n of midi.notes) cells[Math.min(bars - 1, Math.floor(n.beat / bar + 1e-6))].push(n);
  const sig = cells.map((c, i) => {
    const top = new Map();
    for (const n of c) { const k = Math.round((n.beat - i * bar) * 8); if (!top.has(k) || top.get(k) < n.pitch) top.set(k, n.pitch); }
    return [...top].map(([k, p]) => `${k}:${p}`).join(',');
  });
  const freq = new Map();
  for (const s of sig) if (s) freq.set(s, (freq.get(s) ?? 0) + 1);
  const onsets = [...new Map(midi.notes.map((n) => [n.beat.toFixed(3), n])).values()];
  const secAt = (beat) => (onsets.find((n) => n.beat >= beat - 1e-6) ?? onsets.at(-1)).t;
  let best = null;
  for (let b = 0; b < bars; b++) {
    if (!sig[b]) continue;
    const t0 = secAt(b * bar);
    for (let i = 0; i < onsets.length - 1; i++) {
      const o = onsets[i];
      const len = o.t - t0;
      if (len < 24 || len > 32) continue;
      const rest = onsets[i + 1].t - o.t;
      const onBar = Math.abs(o.beat / bar - Math.round(o.beat / bar)) < 0.02 ? 1 : 0;
      const e = Math.floor(o.beat / bar);
      let theme = 0;
      for (let k = b; k <= e; k++) theme += Math.min(4, freq.get(sig[k]) ?? 0);
      const score = theme / (e - b + 1) + Math.min(1.5, rest) * 1.5 + onBar + (freq.get(sig[b]) ?? 0) * 0.5 - b * 0.004;
      if (!best || score > best.score) best = { score, start: b * bar, end: o.beat };
    }
  }
  return best ? { start: best.start, end: best.end } : { start: 0, end: last };
}

const noteTop = (e) => Math.max(...e.notes.map((n) => n.pitch));

// swap: 어느 팀이 선율부터 시작할지 (시드의 동전 던지기). 악보 때문에 한 팀이 유리해지지 않게 한다
export function prepareSong(song, root, swapTeams = false) {
  const midi = parseMidi(fs.readFileSync(path.join(root, 'assets', 'midi', song.file)));
  if (midi.notes.length < 8) throw new Error(`${song.file}: 음표가 너무 적어요`);
  const auto = song.start == null || song.end == null ? autoHighlight(midi) : null;
  const start = song.start ?? auto.start;
  const end = song.end ?? auto.end;
  const eps = 0.03;
  let notes = midi.notes.filter((n) => n.beat >= start - eps && n.beat <= end + eps);
  if (notes.length < 8) throw new Error(`${song.file}: ${start}~${end}박 구간에 음표가 거의 없어요`);

  // 시간축: 원래 템포 × rate, 또는 bpm 지정(+가속)
  const t0 = notes[0].t;
  const b0 = notes[0].beat;
  const span = notes.at(-1).beat - b0;
  let timeOf;
  if (song.bpm) {
    const [a, z] = Array.isArray(song.bpm) ? song.bpm : [song.bpm, song.bpm];
    // bpm 이 a -> z 로 선형 증가: t = ∫ 60/(a + (z-a)x) dx
    timeOf = (n) => {
      const x = n.beat - b0;
      if (Math.abs(z - a) < 1e-6) return (x * 60) / a;
      const k = (z - a) / span;
      return (60 / k) * Math.log(1 + (k * x) / a);
    };
  } else {
    let rate = song.rate ?? 1;
    const len = notes.at(-1).t - t0;
    if (!song.rate) rate = Math.max(0.6, Math.min(2.2, len > 32 ? len / 32 : len < MUSIC_MIN ? len / MUSIC_MIN : 1));
    timeOf = (n) => (n.t - t0) / rate;
  }
  // 음역: 마림바에서 듣기 좋은 C2~C7 로
  const tr = song.transpose ?? 0;
  notes = notes.map((n) => {
    let p = n.pitch + tr;
    while (p < 36) p += 12;
    while (p > 96) p -= 12;
    return { t: LEAD_IN + timeOf(n), beat: n.beat, pitch: p, vel: n.vel, track: n.track };
  });

  // 성부 나누기: 평균 음높이가 가장 높은 트랙 = 선율, 나머지 = 반주
  const byTrack = new Map();
  for (const n of notes) {
    const s = byTrack.get(n.track) ?? { sum: 0, c: 0 };
    s.sum += n.pitch; s.c++;
    byTrack.set(n.track, s);
  }
  const tracks = [...byTrack].map(([track, s]) => ({ track, mean: s.sum / s.c, c: s.c })).sort((a, b) => b.mean - a.mean);
  const hiTrack = tracks.length > 1 ? (tracks.find((x) => x.c >= notes.length * 0.12) ?? tracks[0]).track : null;

  // 타격 묶기
  const clusters = [];
  for (const n of notes) {
    const c = clusters.at(-1);
    if (c && n.t - c.first < CHORD_WINDOW * 1.6 && n.t - c.t < CHORD_WINDOW) { c.notes.push(n); c.t = n.t; } else clusters.push({ first: n.t, t: n.t, notes: [n] });
  }
  const finalCluster = clusters.pop();
  const T = finalCluster.t;

  const slim = (list, max) => {
    const m = new Map();
    for (const n of list) if (!m.has(n.pitch) || m.get(n.pitch).vel < n.vel) m.set(n.pitch, n);
    const s = [...m.values()].sort((a, b) => b.pitch - a.pitch);
    // 화음이 두꺼우면 맨 위·맨 아래와 그 사이 일부만
    if (s.length <= max) return s;
    return [...s.slice(0, max - 1), s.at(-1)];
  };
  const PHRASE = song.phrase ?? 6;
  const teams = [[], []];
  const lastT = [-9, -9];
  let merged = 0;
  const push = (team, t, list, extra = {}) => { teams[team].push({ t, notes: list, ...extra }); lastT[team] = t; };
  const mean = notes.reduce((s, n) => s + n.pitch, 0) / notes.length;
  for (const c of clusters) {
    const phrase = Math.floor((c.t - LEAD_IN + 0.05) / PHRASE);
    let hi;
    let lo;
    if (hiTrack != null) {
      hi = c.notes.filter((n) => n.track === hiTrack);
      lo = c.notes.filter((n) => n.track !== hiTrack);
    } else {
      hi = c.notes.filter((n) => n.pitch >= mean);
      lo = c.notes.filter((n) => n.pitch < mean);
    }
    const a = phrase % 2; // 선율을 맡은 팀
    const want = [[a, slim(hi, 3)], [1 - a, slim(lo, 3)]].filter(([, l]) => l.length);
    if (want.length === 2) {
      const ok = want.map(([tm]) => c.t - lastT[tm] >= MIN_GAP * 1.2);
      if (ok[0] && ok[1]) for (const [tm, l] of want) push(tm, c.t, l);
      else if (ok[0] || ok[1] || c.t - Math.min(...lastT) >= HARD_GAP) push(lastT[0] <= lastT[1] ? 0 : 1, c.t, slim([...want[0][1], ...want[1][1]], 4));
      else { merged++; (teams[0].at(-1).t > teams[1].at(-1).t ? teams[0] : teams[1]).at(-1).extra = [...((teams[0].at(-1).t > teams[1].at(-1).t ? teams[0] : teams[1]).at(-1).extra ?? []), { t: c.t, notes: c.notes }]; }
    } else {
      const [tm, l] = want[0];
      const gapSelf = c.t - lastT[tm];
      const gapOther = c.t - lastT[1 - tm];
      // 빠른 패시지는 번갈아 친다
      const to = gapSelf < MIN_GAP * 1.35 && gapOther > gapSelf ? 1 - tm : tm;
      if (c.t - lastT[to] >= HARD_GAP) push(to, c.t, l);
      else {
        merged++;
        const e = (lastT[0] > lastT[1] ? teams[0] : teams[1]).at(-1);
        e.extra = [...(e.extra ?? []), { t: c.t, notes: l }];
      }
    }
  }

  // 오래 노는 팀에게 상대의 음을 하나씩 넘겨 준다
  for (let pass = 0; pass < 200; pass++) {
    let done = true;
    for (const tm of [0, 1]) {
      const ts = [LEAD_IN - 0.5, ...teams[tm].map((e) => e.t), T];
      for (let i = 1; i < ts.length; i++) {
        if (ts[i] - ts[i - 1] <= LONG_GAP) continue;
        const mid = (ts[i] + ts[i - 1]) / 2;
        const other = teams[1 - tm];
        let best = -1;
        for (let k = 0; k < other.length; k++) {
          const e = other[k];
          if (e.t - ts[i - 1] < 0.2 || ts[i] - e.t < 0.2) continue;
          const prev = other[k - 1]?.t ?? LEAD_IN - 0.5;
          const next = other[k + 1]?.t ?? T;
          if (next - prev > LONG_GAP) continue;
          if (best < 0 || Math.abs(e.t - mid) < Math.abs(other[best].t - mid)) best = k;
        }
        if (best < 0) continue;
        teams[tm].push(...other.splice(best, 1));
        teams[tm].sort((x, y) => x.t - y.t);
        done = false;
        break;
      }
    }
    if (done) break;
  }
  // 그래도 비면(음악 자체가 쉬는 곳) 직전 화음을 여리게 되풀이
  let echoes = 0;
  for (const tm of [0, 1]) {
    const out = [];
    const list = teams[tm];
    const src = (t) => [...teams[0], ...teams[1]].filter((e) => !e.echo && e.t <= t + 0.02).sort((x, y) => y.t - x.t)[0];
    let prev = null;
    for (const e of [...list, { t: T, end: true }]) {
      const p = prev ?? { t: LEAD_IN - 0.5 };
      const gap = e.t - p.t;
      // 결승 낙하 앞은 더 짧게 끊어야 공이 화면 밖으로 튀지 않는다
      if (gap > (e.end ? 0.6 : ECHO_GAP)) {
        const k = e.end ? Math.max(2, Math.ceil(gap / 0.55)) : Math.ceil(gap / 0.7);
        for (let j = 1; j < k; j++) {
          const t = p.t + (gap * j) / k;
          const s = src(t);
          if (!s) continue;
          out.push({ t, notes: slim(s.notes, 2).map((n) => ({ ...n, vel: n.vel * 0.42 })), echo: true });
          echoes++;
        }
      }
      if (!e.end) out.push(e);
      prev = e;
    }
    teams[tm] = out;
  }
  // 마지막 음 직전은 결승 낙하 거리를 확보한다
  for (const tm of [0, 1]) {
    while (teams[tm].length > 2 && T - teams[tm].at(-1).t < 0.235) {
      const e = teams[tm].pop();
      const o = teams[1 - tm].at(-1);
      o.extra = [...(o.extra ?? []), { t: e.t, notes: e.notes }];
      merged++;
    }
  }
  for (const list of teams) for (const e of list) e.top = noteTop(e);
  if (swapTeams) teams.reverse();
  return {
    id: song.id, title: song.title, composer: song.composer, tone: song.tone ?? {},
    T, final: { t: T, notes: slim(finalCluster.notes, 5) },
    teams,
    stats: { start, end, auto: !!auto, music: T - LEAD_IN, notes: notes.length, hits: teams.map((x) => x.length), merged, echoes },
  };
}
