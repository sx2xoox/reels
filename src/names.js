// 닉네임 규칙. 참가 페이지와 Worker 가 같은 코드를 쓴다. 문제가 없으면 null
const BAD = ['씨발', '씨빨', '시발', '시빨', '씨바', '씹', '썅', '쌍년', '쌍놈', 'ㅅㅂ', 'ㅆㅂ', 'ㅄ', 'ㅂㅅ', 'ㅈㄹ', '지랄', '병신', '븅신', '좆', '좃', '존나', '개새', '개세끼', '새끼', '니애미', '느금', '애미', '애비', '꺼져', '섹스', '쎅스', '야동', '자위', '보지', '자지', '창녀', '걸레', '강간', '성폭', '몰카', '한남충', '김치녀', '맘충', '틀딱', '급식충', '짱깨', '쪽바리', '깜둥', '홍어', '일베', '자살', '히틀러', '나치',
  'fuck', 'fuk', 'fck', 'shit', 'bitch', 'cunt', 'nigg', 'fag', 'porn', 'sex', 'rape', 'penis', 'vagina', 'pussy', 'dick', 'cock', 'whore', 'slut', 'hitler', 'nazi', 'kkk', 'retard', 'suicide', 'cum', 'boob', 'anal', 'asshole', 'bastard'];
const SAFE = ['peacock', 'hancock', 'cocktail', 'sussex', 'essex', 'cucumber', 'document', 'canal', 'grape', 'drape', 'banal', 'analog', 'analys', 'dickens', 'scum', '가보지', '해보지', '되보지'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b' };
// 전각 글자는 반각으로. NFKC 는 'ㅅㅂ' 같은 낱자를 다른 글자로 바꾸므로 쓰지 않는다
export const foldName = (raw) => String(raw ?? '').normalize('NFC').replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ').trim();
export function nameProblem(raw) {
  const s = foldName(raw); if (!s) return 'empty'; if ([...s].length > 12) return 'long'; if (!/^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ _.-]+$/.test(s)) return 'charset';
  if ((s.match(/[0-9]/g) ?? []).length >= 8) return 'phone'; let base = s.toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, ''); if (!base) return 'empty'; for (const w of SAFE) base = base.replaceAll(w, '');
  const forms = [base, base.replace(/[0-9]/g, ''), base.replace(/[0134578]/g, (c) => LEET[c])]; forms.push(...forms.map((f) => f.replace(/(.)\1+/g, '$1'))); return forms.some((f) => BAD.some((w) => f.includes(w))) ? 'banned' : null;
}
