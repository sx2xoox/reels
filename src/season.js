// 우승·생존 기록 누적(data/season.json). results 가 원본이고 players 는 매번 다시 계산하므로 같은 화를 두 번 기록해도 어긋나지 않는다
export const emptySeason = () => ({ champion: null, results: [], players: {} });
export const championBefore = (season, episode) => season.results.filter((r) => r.episode < episode).at(-1)?.podium[0] ?? null;
export function recordResult(season, { episode, podium, finalists, survivors, names }) {
  const results = [...season.results.filter((r) => r.episode !== episode), { episode, podium, finalists, survivors, names }].sort((a, b) => a.episode - b.episode); const players = {}; let prev = null;
  for (const r of results) {
    const p = (id) => (players[id] ??= { name: id, wins: 0, streak: 0, best_streak: 0, podiums: 0, finals: 0, cuts_survived: 0 }); for (const [id, name] of Object.entries(r.names)) p(id).name = name;
    for (const id of r.survivors) p(id).cuts_survived += 1; for (const id of r.finalists) { p(id).finals += 1; p(id).cuts_survived += 1; } for (const id of r.podium) p(id).podiums += 1; const w = r.podium[0]; if (prev && prev !== w) p(prev).streak = 0; const q = p(w); q.wins += 1; q.streak = prev === w ? q.streak + 1 : 1; q.best_streak = Math.max(q.best_streak, q.streak); prev = w;
  }
  return { champion: prev, results, players };
}
