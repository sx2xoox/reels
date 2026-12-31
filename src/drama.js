// 한 판이 얼마나 볼 만한지 점수화. 후보 시드 중 최고점만 렌더링한다.
// 어느 팀이 이기는지는 점수에 들어가지 않는다 (밀어주기 없음).
export function scoreMatch(m) {
  const parts = {
    // 3~7번이 적당. 너무 잦으면 누가 이기는지 안 읽힌다
    leadChanges: Math.min(m.leadChanges, 6) * 1.1 - Math.max(0, m.leadChanges - 8) * 0.8,
    lateLeadChanges: Math.min(m.lateLeadChanges, 2) * 2.2,
    // 사진 판정: 0.12~0.3초 차이가 눈에도 보이면서 가장 아슬아슬하다
    photoFinish: m.margin <= 0.2 ? 5 : m.margin <= 0.3 ? 4 : m.margin <= 0.42 ? 2 : 0,
    // 80% 지점에서 지고 있던 팀이 뒤집으면
    comeback: m.winnerAt80 < -0.3 ? 3.5 : m.winnerAt80 < 0 ? 1.5 : 0,
    trail: Math.min(1.6, m.trail) * 0.8,
    // 너무 벌어지면 한 화면에 안 잡히고 긴장이 풀린다
    runaway: -Math.max(0, m.maxGap - 3) * 2,
    // 앞뒤가 고르게 섞일수록
    balance: 1.5 - Math.abs(m.behindShare - 0.5) * 3,
  };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { total: Math.round(total * 100) / 100, parts };
}
