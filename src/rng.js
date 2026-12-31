// 결정적 난수. 같은 시드면 어디서 돌려도 같은 결과.
export function hashSeed(...parts) {
  let h = 0x811c9dc5;
  for (const c of parts.join('|')) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return { next, shuffle, pick: (a) => a[Math.floor(next() * a.length)], range: (lo, hi) => lo + (hi - lo) * next(), sign: () => (next() < 0.5 ? -1 : 1) };
}
