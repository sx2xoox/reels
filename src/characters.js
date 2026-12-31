// 캐릭터 = 재질 × 특수효과 × 색 × 표정 × 장식 조합. 전부 겉모습과 소리만 바꾸고 물리에는 들어가지 않는다.
import { hashSeed, makeRng } from './rng.js';
import { foldName, nameProblem } from './names.js';

export const MATERIALS = [
  { id: 'ceramic', label: 'Matte Ceramic', ko: '매트 도자기' }, { id: 'enamel', label: 'Glossy Enamel', ko: '고광택 에나멜' }, { id: 'wood', label: 'Warm Wood', ko: '원목 블록' }, { id: 'glass', label: 'Frosted Glass', ko: '서리 유리' },
  { id: 'brass', label: 'Brushed Brass', ko: '브러시드 황동' }, { id: 'marble', label: 'Marble', ko: '대리석' }, { id: 'cork', label: 'Cork', ko: '코르크' }, { id: 'obsidian', label: 'Obsidian', ko: '흑요석' }];
export const EFFECTS = [
  { id: 'none', label: 'None', ko: '없음' }, { id: 'dust', label: 'Dust Trail', ko: '분필 먼지' }, { id: 'spark', label: 'Gold Spark', ko: '황금 불꽃' }, { id: 'ripple', label: 'Ripple Ring', ko: '충격파 링' }, { id: 'ribbon', label: 'Ribbon', ko: '리본 잔상' }, { id: 'confetti', label: 'Confetti', ko: '색종이' }];
export const COLORS = [
  ['ivory', '#efe4cd'], ['sand', '#d9bd8f'], ['terracotta', '#c4643f'], ['brick', '#a33a30'], ['coral', '#e58a72'], ['mustard', '#d9a032'], ['olive', '#808a45'], ['sage', '#9db592'], ['forest', '#2f6549'], ['teal', '#2f8583'], ['sky', '#86b5cc'], ['denim', '#3f689b'], ['navy', '#26385f'], ['plum', '#754565'], ['rose', '#d49aa0'], ['espresso', '#553a2b']].map(([id, hex]) => ({ id, hex }));
export const FACES = ['smile', 'happy', 'wink', 'sleepy', 'wow', 'grumpy', 'cool', 'shy'];
export const TOPS = ['none', 'crown', 'glasses', 'ribbon', 'helmet', 'sprout', 'beanie'];
export const TOP_KO = ['없음', '종이 왕관', '안경', '리본', '헬멧', '새싹', '비니']; export const FACE_KO = ['미소', '활짝', '윙크', '졸림', '깜짝', '뾰로통', '시크', '수줍'];
export const COMBINATIONS = MATERIALS.length * EFFECTS.length * COLORS.length * FACES.length * TOPS.length;
const ids = { material: MATERIALS.map((m) => m.id), fx: EFFECTS.map((m) => m.id), color: COLORS.map((m) => m.id), face: FACES, top: TOPS };
export const validLook = (e) => Object.entries(ids).every(([k, list]) => list.includes(e?.[k]));
export const randomLook = (rng) => Object.fromEntries(Object.entries(ids).map(([k, list]) => [k, rng.pick(list)]));

// 조합형 필드가 없는 예전 형식의 참가자는 그림을 쓰지 않고, 가장 많이 쓴 색과 가까운 기본 도자기 스킨으로 옮긴다
export function normalizeEntry(e) {
  const number = Number(e.number); if (!Number.isSafeInteger(number) || number < 1) return null; const name = foldName(e.name); const base = { id: `e${number}`, number, name: nameProblem(name) ? `#${number}` : name };
  if (validLook(e)) return { ...base, material: e.material, fx: e.fx, color: e.color, face: e.face, top: e.top };
  const count = {}; const pal = e.sprite?.palette ?? {}; for (const r of e.sprite?.rows ?? []) for (const c of r) if (/^#[0-9a-f]{6}$/i.test(pal[c] ?? '')) count[pal[c]] = (count[pal[c]] ?? 0) + 1;
  const main = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0]; const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const near = (h) => { const a = rgb(h); return COLORS.reduce((m, c) => { const b = rgb(c.hex); const d = a.reduce((q, v, i) => q + (v - b[i]) ** 2, 0); return d < m.d ? { d, id: c.id } : m; }, { d: Infinity }).id; };
  const rng = makeRng(hashSeed('legacy', number)); return { ...base, material: 'ceramic', fx: 'none', color: main ? near(main) : rng.pick(ids.color), face: rng.pick(FACES), top: 'none' };
}
// 참가 코드: TH1-재질·효과·색·표정·장식(16진수 한 자리씩)-닉네임
export const encodeEntry = (e) => `TH1-${Object.entries(ids).map(([k, list]) => list.indexOf(e[k]).toString(16)).join('')}-${foldName(e.name)}`;
export function decodeEntry(code) {
  const m = /^TH1-([0-9a-f]{5})-(.+)$/.exec(foldName(code)); if (!m) throw new Error('참가 코드 형식이 아니에요'); const e = Object.fromEntries(Object.entries(ids).map(([k, list], i) => [k, list[parseInt(m[1][i], 16)]])); if (!validLook(e)) throw new Error('없는 조합이에요');
  const why = nameProblem(m[2]); if (why) throw new Error(`쓸 수 없는 닉네임 (${why})`); return { name: m[2].trim(), ...e };
}
// 참가자가 모자라면 채우는 스튜디오 캐릭터. 번호마다 생김새와 이름이 늘 같아 기록이 이어진다
const A = 'Mellow Tiny Sunny Dusty Lucky Quiet Brave Fuzzy Mossy Rusty Sleepy Swift Toasty Velvet Wobbly Zesty Breezy Clever Gentle Humble Jolly Nimble Pebbly Silky Snug'.split(' '); const B = 'Olive Bean Biscuit Maple Pip Button Acorn Mocha Fig Pebble Waffle Tofu'.split(' ');
export function houseCharacter(k) { const rng = makeRng(hashSeed('house', k)); const look = randomLook(rng); if (rng.next() < 0.45) look.fx = 'none'; if (rng.next() < 0.35) look.top = 'none'; return { id: `h${k}`, number: null, name: `${A[k % A.length]} ${B[Math.floor(k / A.length) % B.length]}`, ...look }; }
// 지난 우승자(champion)는 추첨에서 빠지지 않는다
export function buildCast(entries, players, seed, champion = null) {
  const seen = new Set(); let real = entries.map(normalizeEntry).filter((e) => e && !seen.has(e.id) && seen.add(e.id)); const rng = makeRng(hashSeed('draw', seed));
  if (real.length > players) { rng.shuffle(real); const k = real.findIndex((e) => e.id === champion); if (k >= players) real[0] = real[k]; real = real.slice(0, players); }
  const cast = [...real]; const h = /^h(\d+)$/.exec(champion ?? ''); if (h && cast.length < players) cast.push(houseCharacter(Number(h[1]))); for (let k = 0; cast.length < players; k++) if (`h${k}` !== champion) cast.push(houseCharacter(k));
  return rng.shuffle(cast);
}
export const materialLabel = (id) => MATERIALS.find((m) => m.id === id).label;
