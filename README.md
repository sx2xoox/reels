# Tumble House

작은 캐릭터 300명이 원목 코스를 함께 떨어지고 한 명만 우승하는 3D 물리 쇼입니다. 세로 릴스 한 편을 시뮬레이션, 렌더링, 소리 합성, 검수, 업로드 대기까지 자동으로 만듭니다.

- **물리**: 결정적 3D 군중 물리(240Hz). 모두 크기, 무게, 탄성이 같습니다. 재질과 효과 정보는 물리 코드에 들어가지 않습니다.
- **구성**: 300명 → 관문 150명 → 40명 → 12명 → 파이널 드롭. 관문은 정원이 지나가면 닫힙니다.
- **판 고르기**: 후보 160판을 돌려 막판 역전, 아슬아슬한 생존, 사진 판정이 가장 뚜렷한 판을 고릅니다. 결과를 조작하지 않고, 훅과 캡션에는 그 판의 실제 기록만 씁니다.
- **화면**: Three.js. 베이지 석고 벽, 밝은 원목, 왼쪽 위의 따뜻한 빛과 부드러운 그림자. 결승 직전 약 1.75초는 0.4배속입니다.
- **소리**: 녹음 파일 없이 충돌 기록에서 합성합니다. 재질마다 음색이 다릅니다. -14 LUFS, 트루 피크 -1 dBTP 이하.

## 캐릭터

재질 8 × 효과 6 × 색 16 × 표정 8 × 장식 7 = 43,008가지. 준비된 조합만 고를 수 있고 그림을 그리거나 올리는 기능은 없습니다. 닉네임은 한글, 영문, 숫자 12자까지이며 금칙어 필터(`src/names.js`)를 통과해야 합니다.

참가 페이지(`site/`)는 고른 조합을 `TH1-01234-Mina` 같은 코드로 만들어 줍니다. 운영자가 코드를 명단에 넣으면 다음 화부터 나옵니다. 300명보다 적으면 스튜디오 캐릭터가 채우고, 많으면 화마다 추첨합니다. 지난 우승자는 항상 나오고 왕관을 씁니다.

```bash
npm run build-site
```

```bash
node scripts/roster.js add "TH1-01234-Mina"
```

`dist/` 를 정적 호스팅에 올리면 됩니다. 다른 형식의 명단은 `node scripts/roster.js import 파일.json` 으로 옮깁니다. 조합 정보가 없는 참가자는 기본 도자기 스킨이 되고, 그림과 계정 주소는 버립니다.

## 만들기

Node 22, ffmpeg, Chromium 이 필요합니다.

```bash
npm ci
```

```bash
npx playwright-core install --with-deps --only-shell chromium
```

```bash
node scripts/make-episode.js --episode next
```

```bash
node scripts/verify.js --episode 1
```

결과는 `out/epNNN/` 의 `reel.mp4`, `cover.jpg`, `caption.txt`, `meta.json` 입니다. 스틸만 보려면 `--seed 42 --still 3,win,end`, 빠른 점검은 `--lite` 를 붙입니다. `--lite` 결과물은 검수를 통과하지 못합니다.

검수 항목: 1080×1920, 30fps, 28~45초, bt709, 음량과 피크, 무음 구간, NaN, 같은 시드로 재현되는지, 캡션이 기록과 같은지, 슬로모션 길이, `WINNER` 글자의 명암비.

## 자동 제작

- `.github/workflows/render.yml` 매일 한국시간 06:17. 검수를 통과하면 Release 에 올리고 `data/queue.json`, `data/history.json`, `data/season.json` 을 커밋합니다. 미게시 편이 6편이면 쉽니다.
- `.github/workflows/posted.yml` 게시 완료 표시. `.github/workflows/entry.yml` 참가 코드 추가.
- `data/season.json` 우승, 생존, 연승 누적 기록.

업로더용 API(`worker/`, Cloudflare Workers)는 모두 `Authorization: Bearer <AUTOMATION_TOKEN>` 이 필요합니다.

| 경로 | 하는 일 |
| --- | --- |
| `GET /api/admin/jobs` | 최근 편, 미게시 목록, 다음 화 번호 |
| `GET /api/admin/jobs/video?id=1` | 영상·커버 주소와 캡션 |
| `POST /api/admin/jobs` | 바로 한 편 렌더링 `{ "episode": 7, "seed": 42 }` (둘 다 선택) |
| `POST /api/admin/jobs/posted` | 게시 완료 `{ "id": 1, "instagram_url": "..." }`. 이미 표시됐으면 `changed: 0` |

배포할 때 비밀값 `AUTOMATION_TOKEN`(32자 이상)과 `GITHUB_TOKEN`(이 저장소의 Contents, Actions 쓰기 권한)을 `npx wrangler secret put` 으로 넣습니다.

## 오픈소스

three.js (MIT), Noto Sans KR (SIL OFL 1.1), Playwright (Apache-2.0).
