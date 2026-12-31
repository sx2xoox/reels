// 게시 대기열(data/queue.json) 규칙. CLI(scripts/queue.js)와 Worker API 가 같은 코드를 쓴다. 파일 접근은 하지 않는다.
export const emptyQueue = () => ({ jobs: [] });
export const IG_URL = /^https:\/\/(www\.)?instagram\.com\/\S+$/;

// 같은 화를 다시 렌더링하면 파일 정보만 바꾸고, 이미 게시된 기록은 지우지 않는다
export function upsertJob(queue, job) {
  const old = queue.jobs.find((j) => j.id === job.id);
  const next = { ...job, posted_at: old?.posted_at ?? null, instagram_url: old?.instagram_url ?? null };
  return { jobs: [...queue.jobs.filter((j) => j.id !== job.id), next].sort((a, b) => a.id - b.id) };
}
export const pendingJobs = (queue) => queue.jobs.filter((j) => j.status === 'done' && !j.posted_at);

// 게시 완료 표시. 이미 표시됐거나 없는 화면 changed: 0 (중복 게시 방지)
export function markPosted(queue, id, instagramUrl, now = new Date().toISOString()) {
  const job = queue.jobs.find((j) => j.id === id && j.status === 'done' && !j.posted_at);
  if (!job) return { queue, changed: 0 };
  return { queue: { jobs: queue.jobs.map((j) => (j === job ? { ...j, posted_at: now, instagram_url: instagramUrl || null } : j)) }, changed: 1 };
}
