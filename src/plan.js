// 어느 화에 어떤 시나리오·시드를 쓸지 정한다. 파일 접근은 하지 않는다.
import { hashSeed } from './rng.js';

export const nextEpisode = (history) => Math.max(0, ...history.episodes.map((h) => h.episode)) + 1;

// catalog.order 의 켜진 시나리오를 차례로 돈다. 이미 만든 화는 같은 (시나리오, 시드)로 되살리고, 새 화는 쓴 적 없는 시드를 고른다
export function planEpisode(catalog, history, episode, { scenario, seed } = {}) {
  if (!Number.isInteger(episode) || episode < 1 || episode > 99999) throw new Error('화 번호는 1~99999 의 정수');
  const old = history.episodes.find((h) => h.episode === episode);
  if (old && !scenario && seed == null) return { episode, scenario: old.scenario, seed: old.seed };
  const on = catalog.order.filter((c) => c.enabled !== false); if (!on.length) throw new Error('켜진 시나리오가 없어요');
  const c = scenario ? entry(catalog, scenario) : on[(episode - 1) % on.length];
  if (!c) throw new Error(`catalog.json 에 없는 시나리오: ${scenario}`);
  const used = (s) => history.episodes.some((h) => h.episode !== episode && h.scenario === c.scenario && h.seed === s);
  if (seed != null) { if (used(seed)) throw new Error(`이미 쓴 조합이에요: ${c.scenario} / ${seed}`); return { episode, scenario: c.scenario, seed }; }
  for (let k = 0; ; k++) { const s = hashSeed('episode', episode, c.scenario, k); if (!used(s)) return { episode, scenario: c.scenario, seed: s }; }
}
const entry = (catalog, id) => catalog.order.find((c) => c.scenario === id);

export function recordEpisode(history, { episode, scenario, seed, finished_at: at }) {
  if (history.episodes.some((h) => h.episode !== episode && h.scenario === scenario && h.seed === seed)) throw new Error(`이미 쓴 조합이에요: ${scenario} / ${seed}`);
  return { episodes: [...history.episodes.filter((h) => h.episode !== episode), { episode, scenario, seed, finished_at: at }].sort((a, b) => a.episode - b.episode) };
}
