# 대역전 구슬 하이라이트 릴스

같은 경주를 수백 번 물리 시뮬레이션하고, 그중 가장 극적인 한 판만 골라 세로 영상(1080x1920, 30fps, 28~48초)으로 만든다.
결과를 미리 정하거나 궤적을 고치지 않는다. 바꾸는 것은 출발 배치와 코스뿐이고, 고르는 일은 `miracleScore` 가 한다.
AI 이미지, 스톡, 녹음 음원은 쓰지 않는다. 화면은 CPU 레이트레이서(`src/render/render.cpp`), 소리는 충돌 기록을 읽는 합성기(`src/audio/synth.js`)가 만든다.

## 시나리오 4종

| id | 내용 | 뽑히는 조건 |
| --- | --- | --- |
| `last-second-steal` | 결승 직전 2초 안의 역전 | 1초 이상 선두였던 구슬이 막판에 추월당하고, 우승 구슬은 2초 전까지 3위 이하 |
| `one-in-thousand-clutch` | 24개 중 하나만 생존 | 나머지는 모두 함정에 갇히고, 생존자는 코스 후반에 함정 테두리를 스침 |
| `edge-hang-drama` | 결승 턱 앞에서 버티기 | 2.2~8초 매달린 뒤 다른 구슬에 부딪혀 결말이 남 |
| `friendly-betrayal` | 선두가 정면충돌로 추락 | 되돌아온 구슬에 맞아 방향이 뒤집히고 2초 뒤 4위 이하 |

`miracleScore` 는 선두 교체(코스 70~95% 구간은 5배), 결승 부근 충돌, 1·2위 시간차(0.05~0.4초에 큰 가산점), 연속 핀 충돌, 최고 충격, 충돌 밀도에 시나리오별 점수를 더한 값이다. 너무 짧거나 막히거나 발산한 판은 버린다.

영상에 나오는 `1 in 800 runs`, `RUN #57`, `MARGIN` 은 모두 실제 기록이다. `verify.js` 가 후보를 전부 다시 돌려 그 판이 정말 1위인지 확인한다.

## 실행

Node 20 이상, `g++`, `ffmpeg`(`ffprobe` 포함)가 필요하다.

```bash
npm ci
```

```bash
npm test
```

```bash
node scripts/make-episode.js --episode 1
```

```bash
node scripts/verify.js --episode 1
```

| 옵션 | 결과 |
| --- | --- |
| `--candidates 800` | 돌려 볼 후보 판 수 (기본 800). 코스 4개에 나눠 돌린다 |
| `--episode next --dry-run` | 렌더링 없이 탐색과 좌표 검사만 실행 |
| `--scenario edge-hang-drama --seed 42 --still 1,peak,win` | 1초, 결정적 순간, 결승 뒤 장면을 PNG 로 저장 |
| `--lite` | `--still` 을 절반 크기로 그린다. 완성본에는 쓸 수 없다 |

`--episode` 없이 `--scenario` 만 주면 미리보기이며 이력에 남지 않는다. 4코어에서 한 편에 10분 안팎 걸린다.

결과는 `out/epNNN/` 의 `reel.mp4`, `cover.jpg`, `caption.txt`, `meta.json` 이다. 저장소에는 샘플 3편만 두고, 이후 편은 GitHub Release `epNNN` 에 올라간다.

## 구조

```
src/physics/    600Hz 강체 구슬 엔진, 코스 부품(레일, 핀, 날개, 진자, 지붕, 깔때기)
src/scenarios/  시나리오 모듈과 채점
src/search.js   여러 코어로 후보 판을 돌려 1위 찾기
src/director.js 슬로모션 시간표, 카메라, 순위 표시
src/render/     장면 변환, 글자, 레이트레이서, 인코딩
src/audio/      충돌음 합성과 마스터링(-14 LUFS)
src/plan.js     다음 화의 시나리오·시드 결정, 중복 방지
src/queue.js    게시 대기열 규칙 (CLI 와 Worker 가 함께 사용)
data/           시나리오 순서, 제작 이력, 게시 대기열
```

## 새 시나리오 추가 방법

1. `src/scenarios/내-시나리오.js` 에 `id, count, radius, minRace, maxRace, hook(f), caption(f), build(rng), judge(m, course, run, xs, ys)` 를 내보낸다. 짧은 예는 `last-second-steal.js` 다.
2. `build` 는 `builder` 의 부품으로 코스를 쌓고 `done()` 을 돌려준다. `judge` 는 기록을 읽기만 하며, 조건에 안 맞으면 `null`, 맞으면 `{ bonus, climax, hero, rival, facts }` 를 돌려준다.
3. `src/scenarios/index.js` 와 `data/catalog.json` 에 등록한다. 테스트는 등록된 모든 시나리오에 자동으로 적용된다.

## 자동 제작

- `render.yml`: 매일 한국시간 06:17 에 후보 800판을 돌려 다음 화를 만들고, 검수를 통과하면 Release 에 올린 뒤 이력과 대기열을 커밋한다. 검수에 실패하면 올리지도 기록하지도 않는다. 미게시 편이 6개 쌓이면 쉰다.
- `posted.yml`: Worker 없이 게시 완료를 표시할 때 쓴다. 입력은 `id`, `instagram_url`.
- `test.yml`: 푸시마다 테스트, 500판 탐색, 경량 스틸을 실행한다.

예약 실행은 저장소의 기본 브랜치에서만 돈다. 별도 비밀값은 필요 없다.

## Cloudflare 배포

Worker 는 DB 없이 이 저장소의 `data/` 를 읽고 쓴다. 비밀값 두 개를 준비한다.

- `AUTOMATION_TOKEN`: 32자 이상의 임의 문자열 (`openssl rand -hex 32`)
- `GITHUB_TOKEN`: 이 저장소만 고른 fine-grained 토큰. 권한은 Contents 와 Actions 의 Read and write

```bash
npx wrangler deploy
```

```bash
npx wrangler secret put AUTOMATION_TOKEN
```

```bash
npx wrangler secret put GITHUB_TOKEN
```

저장소를 옮기면 `wrangler.jsonc` 의 `GITHUB_REPO` 를 바꾼다. 기본 브랜치가 아닌 곳을 쓰려면 `vars` 에 `GITHUB_BRANCH` 를 넣는다.

## 뮤즈 API 연동

모든 요청에 `Authorization: Bearer <AUTOMATION_TOKEN>` 을 붙인다.

| 요청 | 응답 |
| --- | --- |
| `GET /api/admin/jobs` | `{ jobs: 최근 50개, pending: [미게시 id], next_episode }` |
| `GET /api/admin/jobs/video?id=N` | `{ url, cover_url, caption, scenario, candidates, miracle_score, finish_margin_s, winner, duration }` |
| `POST /api/admin/jobs/posted` `{ id, instagram_url? }` | `{ changed: 1 }`, 이미 표시됐으면 `{ changed: 0 }` |
| `POST /api/admin/jobs` `{ episode?, scenario?, seed? }` | `202`, 바로 한 편 렌더링 (빈 값은 자동) |

뮤즈의 게시 순서:

1. `GET jobs` 의 `pending` 에서 가장 작은 id 를 고른다.
2. `GET jobs/video?id=` 로 영상 주소, 커버, 캡션을 받아 인스타그램에 올린다.
3. `POST jobs/posted` 로 표시한다. `changed: 0` 이면 다른 쪽에서 이미 처리한 것이다.

`url` 은 로그인 없이 열리는 공개 주소라 Instagram Graph API 의 `video_url` 에 그대로 넣을 수 있다. 리다이렉트를 따라가지 않는 업로더라면 내려받아서 올린다.

## 폰트

`assets/fonts` 는 Archivo 를 줄여 만든 파일이며 SIL Open Font License 를 따른다 (`OFL.txt`).
