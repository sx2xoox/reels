#!/usr/bin/env node
// 참가 명단(data/entries.json). 조합 코드만 받는다. 그림은 어떤 경로로도 들어오지 않는다
//   node scripts/roster.js add "TH1-01234-Mina"
//   node scripts/roster.js import list.json    [{number, name, ...}] 목록을 안전하게 옮긴다. 조합이 없는 항목은 기본 도자기 스킨이 된다
//   node scripts/roster.js remove 12
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeEntry, normalizeEntry } from '../src/characters.js';
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../data/entries.json'); const list = JSON.parse(fs.readFileSync(file, 'utf8')); const [cmd, arg] = process.argv.slice(2);
const next = () => Math.max(0, ...list.map((e) => e.number)) + 1; const clean = ({ id, ...e }) => e; let msg;
if (cmd === 'add') { const e = decodeEntry(arg); if (list.some((q) => q.name === e.name)) throw new Error('이미 있는 닉네임이에요'); list.push({ number: next(), ...e }); msg = `#${list.at(-1).number} ${e.name} 추가`; }
else if (cmd === 'import') { let n = 0; for (const raw of JSON.parse(fs.readFileSync(arg, 'utf8'))) { const e = normalizeEntry({ ...raw, number: raw.number ?? next() }); if (!e || list.some((q) => q.number === e.number)) continue; list.push(clean(e)); n++; } msg = `${n}명 옮김`; }
else if (cmd === 'remove') { const i = list.findIndex((e) => e.number === Number(arg)); if (i < 0) throw new Error('없는 번호예요'); list.splice(i, 1); msg = `#${arg} 삭제`; }
else { console.error('사용법: roster.js add 코드 | import 파일 | remove 번호'); process.exit(1); }
fs.writeFileSync(file, `${JSON.stringify(list, null, 1)}\n`); console.log(msg);
