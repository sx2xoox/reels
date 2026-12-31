// 시즌 전적. 합계를 따로 더해 두지 않고 화별 기록(history)에서 매번 다시 계산하므로
// 같은 화를 여러 번 렌더링해도 점수가 두 번 올라가지 않는다.
import fs from 'node:fs';
import path from 'node:path';

export const TEAMS = ['RED', 'BLUE'];
const FILE = (root) => path.join(root, 'data', 'season.json');

export function loadSeason(root) {
  const f = FILE(root);
  const s = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  return { season: s.season ?? 1, seasonStart: s.seasonStart ?? 1, history: s.history ?? [] };
}
export function standings(season, beforeEpisode = Infinity) {
  const list = season.history.filter((h) => h.episode < beforeEpisode && h.episode >= season.seasonStart).sort((a, b) => a.episode - b.episode);
  const score = { RED: 0, BLUE: 0 };
  let streak = { team: null, count: 0 };
  for (const h of list) {
    score[h.winner]++;
    streak = streak.team === h.winner ? { team: h.winner, count: streak.count + 1 } : { team: h.winner, count: 1 };
  }
  return { score, streak, played: list.length };
}
export function recordResult(season, entry) {
  return { ...season, history: [...season.history.filter((h) => h.episode !== entry.episode), entry].sort((a, b) => a.episode - b.episode) };
}
export function saveSeason(root, season) {
  const { score, streak } = standings(season);
  const out = { season: season.season, seasonStart: season.seasonStart, score, streak, songsUsed: [...new Set(season.history.map((h) => h.song))], history: season.history };
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.writeFileSync(FILE(root), `${JSON.stringify(out, null, 2)}\n`);
}
export const nextEpisode = (season) => Math.max(0, ...season.history.map((h) => h.episode)) + 1;
