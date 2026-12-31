// 어느 화에 어떤 시드를 쓸지 정한다. 파일 접근은 하지 않는다.
import { hashSeed } from './rng.js';

export const nextEpisode = (history) => Math.max(0, ...history.episodes.map((h) => h.episode)) + 1;
// 이미 만든 화는 같은 시드로 되살리고, 새 화는 쓴 적 없는 시드를 고른다
export function planEpisode(history, episode, seed) {
  if (!Number.isInteger(episode) || episode < 1 || episode > 99999) throw new Error('화 번호는 1~99999 의 정수');
  const used = (s) => history.episodes.some((h) => h.episode !== episode && h.seed === s); if (seed != null) { if (used(seed)) throw new Error(`이미 쓴 시드예요: ${seed}`); return { episode, seed }; }
  const old = history.episodes.find((h) => h.episode === episode); if (old) return { episode, seed: old.seed }; for (let k = 0; ; k++) { const s = hashSeed('episode', episode, k); if (!used(s)) return { episode, seed: s }; }
}
export function recordEpisode(history, { episode, seed, run, finished_at: at }) {
  if (history.episodes.some((h) => h.episode !== episode && h.seed === seed)) throw new Error(`이미 쓴 시드예요: ${seed}`);
  return { episodes: [...history.episodes.filter((h) => h.episode !== episode), { episode, seed, run, finished_at: at }].sort((a, b) => a.episode - b.episode) };
}
