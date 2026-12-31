// 어느 화에 어떤 법칙·시드를 쓸지 정한다. 파일 접근은 하지 않는다.
import { hashSeed } from './rng.js';

export const nextEpisode = (history) => Math.max(0, ...history.episodes.map((h) => h.episode)) + 1;

// catalog.order 의 켜진 법칙을 차례로 돈다. 이미 만든 화는 같은 (법칙, 시드)로 되살리고, 새 화는 쓴 적 없는 시드를 고른다
export function planEpisode(catalog, history, episode, { law_id: lawId, seed } = {}) {
  if (!Number.isInteger(episode) || episode < 1 || episode > 99999) throw new Error('화 번호는 1~99999 의 정수');
  const old = history.episodes.find((h) => h.episode === episode);
  if (old && !lawId && seed == null) return { episode, law_id: old.law_id, seed: old.seed, params: entry(catalog, old.law_id)?.params ?? {} };
  const on = catalog.order.filter((c) => c.enabled !== false); if (!on.length) throw new Error('켜진 법칙이 없어요');
  const c = lawId ? entry(catalog, lawId) : on[(episode - 1) % on.length];
  if (!c) throw new Error(`catalog.json 에 없는 법칙: ${lawId}`);
  const used = (s) => history.episodes.some((h) => h.episode !== episode && h.law_id === c.law_id && h.seed === s);
  if (seed != null) { if (used(seed)) throw new Error(`이미 쓴 조합이에요: ${c.law_id} / ${seed}`); return { episode, law_id: c.law_id, seed, params: c.params ?? {} }; }
  for (let k = 0; ; k++) { const s = hashSeed('episode', episode, c.law_id, k); if (!used(s)) return { episode, law_id: c.law_id, seed: s, params: c.params ?? {} }; }
}
const entry = (catalog, id) => catalog.order.find((c) => c.law_id === id);

export function recordEpisode(history, { episode, law_id: lawId, seed, finished_at: at }) {
  if (history.episodes.some((h) => h.episode !== episode && h.law_id === lawId && h.seed === seed)) throw new Error(`이미 쓴 조합이에요: ${lawId} / ${seed}`);
  return { episodes: [...history.episodes.filter((h) => h.episode !== episode), { episode, law_id: lawId, seed, finished_at: at }].sort((a, b) => a.episode - b.episode) };
}
