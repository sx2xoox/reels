// 표준 MIDI 파일(SMF) 파서. 템포 변화까지 반영해 음표를 초 단위로 돌려준다. (외부 의존성 없음)
export function parseMidi(buf) {
  const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let p = 0;
  const u8 = () => { if (p >= d.length) throw new Error('MIDI: 예상보다 일찍 끝난 파일'); return d[p++]; };
  const u16 = () => (u8() << 8) | u8();
  const u32 = () => u16() * 65536 + u16();
  const str = (n) => String.fromCharCode(...d.subarray(p, (p += n)));
  const vlq = () => { let v = 0; let b; do { b = u8(); v = v * 128 + (b & 0x7f); } while (b & 0x80); return v; };

  if (str(4) !== 'MThd') throw new Error('MIDI 파일이 아니에요 (MThd 없음)');
  const hlen = u32();
  const format = u16();
  const ntrk = u16();
  const div = u16();
  if (div & 0x8000) throw new Error('SMPTE 시간 형식 MIDI는 지원하지 않아요');
  p += hlen - 6;

  const tempos = [];
  const meters = [];
  const raw = [];
  let trackNo = -1;
  while (p + 8 <= d.length && trackNo < ntrk - 1) {
    const id = str(4);
    const end = u32() + p;
    if (id !== 'MTrk') { p = end; continue; }
    trackNo++;
    let tick = 0;
    let status = 0;
    const on = new Map();
    const close = (key, t) => {
      const q = on.get(key);
      if (!q?.length) return;
      const n = q.shift();
      n.endTick = t;
    };
    while (p < end) {
      tick += vlq();
      let b = u8();
      if (b < 0x80) { p--; b = status; } else if (b < 0xf0) status = b;
      if (b === 0xff) {
        const type = u8();
        const len = vlq();
        if (type === 0x51) tempos.push({ tick, us: (d[p] << 16) | (d[p + 1] << 8) | d[p + 2] });
        if (type === 0x58) meters.push({ tick, num: d[p], den: 2 ** d[p + 1] });
        p += len;
        if (type === 0x2f) break;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) { p += vlq(); continue; }
      const kind = b & 0xf0;
      const ch = b & 0x0f;
      const a = u8();
      const v = kind === 0xc0 || kind === 0xd0 ? 0 : u8();
      const key = ch * 128 + a;
      if (kind === 0x90 && v > 0) {
        const n = { tick, endTick: tick, pitch: a, vel: v / 127, ch, track: trackNo };
        if (ch !== 9) raw.push(n);
        if (!on.has(key)) on.set(key, []);
        on.get(key).push(n);
      } else if (kind === 0x80 || (kind === 0x90 && v === 0)) close(key, tick);
    }
    p = end;
  }

  tempos.sort((x, y) => x.tick - y.tick);
  if (!tempos.length || tempos[0].tick > 0) tempos.unshift({ tick: 0, us: 500000 });
  let sec = 0;
  for (let i = 0; i < tempos.length; i++) {
    if (i) sec += ((tempos[i].tick - tempos[i - 1].tick) * tempos[i - 1].us) / div / 1e6;
    tempos[i].sec = sec;
  }
  const toSec = (tick) => {
    let i = tempos.length - 1;
    while (i > 0 && tempos[i].tick > tick) i--;
    return tempos[i].sec + ((tick - tempos[i].tick) * tempos[i].us) / div / 1e6;
  };
  const notes = raw
    .map((n) => ({ t: toSec(n.tick), end: toSec(n.endTick), beat: n.tick / div, pitch: n.pitch, vel: n.vel, track: n.track, ch: n.ch }))
    .sort((x, y) => x.t - y.t || y.pitch - x.pitch);
  return { format, division: div, notes, meters: meters.length ? meters : [{ tick: 0, num: 4, den: 4 }], duration: Math.max(0, ...notes.map((n) => n.end)) };
}
