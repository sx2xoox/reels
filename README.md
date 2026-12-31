# 무음 물리 법칙 릴스

물리 법칙 하나를 실제로 시뮬레이션해서 소리 없는 세로 영상(1080x1920, 30fps, 12~45초)으로 만든다.
궤적은 미리 정해 두지 않는다. 출발 조건만 시드로 고르고 나머지는 수치 적분이 결정한다.
AI 이미지, 스톡, 녹음 음원은 쓰지 않는다. 화면은 CPU 레이트레이서(`src/render/render.cpp`)가 코드로만 그린다.

## 법칙 12종

| id | 내용 | 자동 검증 기준 |
| --- | --- | --- |
| `brachistochrone` | 직선·사이클로이드·급강하 경주 | 도착 시간이 사이클로이드 이론값과 일치 |
| `collision-pi` | 질량비 1, 100, 10000 충돌 | 충돌 횟수 3, 31, 314 |
| `galton-board` | 공 220개와 못 | 정규분포와 R² 0.85 이상 |
| `pendulum-wave` | 진자 13개 | 30초 뒤 처음 자리로 복귀 |
| `chaos` | 0.001 rad 다른 이중진자 두 개 | 에너지 보존, 궤적 분리 |
| `bounce-cascade` | 쌓아서 떨어뜨린 공 | 에너지가 늘지 않고, 쌓을수록 빨라짐 |
| `energy-transfer` | 용수철로 이은 진자 | 에너지 보존, 98% 이상 이동 |
| `three-body` | 중력만 있는 세 물체 | 에너지 보존, 탈출 속도 초과 |
| `magnus` | 진공·공기저항·회전 비교 | 진공 포물선이 이론값과 일치 |
| `synchronization` | 막대를 공유한 진자 5개 | 질서도 0.45 미만에서 0.985 초과 |
| `lorenz` | 거의 같은 두 점 | 적분 간격을 줄여도 같은 해 |
| `lissajous` | 두 단진동의 합성 | 궤적이 닫힘 |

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

자주 쓰는 옵션:

| 명령 | 결과 |
| --- | --- |
| `--law chaos --seed 42 --still 3.5` | 3.5초 장면을 PNG 로 저장 (`out/preview-chaos-42/`) |
| `--law pendulum-wave --lite` | 540x960 으로 그린 뒤 확대하는 빠른 미리보기 (`RENDER_LITE=1` 도 같다) |
| `--episode next --dry-run` | 렌더링 없이 다음 화의 시뮬레이션과 검증만 실행 |

`--episode` 없이 `--law` 만 주면 미리보기이며 이력에 남지 않는다.

결과는 `out/epNNN/` 의 `reel.mp4`, `cover.jpg`, `caption.txt`, `meta.json` 이다. 저장소에는 샘플 3편만 두고, 이후 편은 GitHub Release `epNNN` 에 올라간다.

## 구조

```
src/sim/        rk4, verlet, symplecticEuler, 발산 감지
src/laws/       법칙 모듈 (파일 하나가 법칙 하나)
src/render/     장면 쓰기, 글자, 레이트레이서, 인코딩
src/plan.js     다음 화의 법칙·시드 결정, 중복 방지
src/queue.js    게시 대기열 규칙 (CLI 와 Worker 가 함께 사용)
data/catalog.json   법칙 순서, 켜기/끄기, 법칙별 고정값(params)
data/history.json   만든 (법칙, 시드) 기록
data/queue.json     게시 대기열
```

## 새 법칙 추가 방법

1. `src/laws/내-법칙.js` 를 만들고 아래 모양으로 내보낸다. 가장 짧은 예는 `lissajous.js` 다.

   ```js
   export default {
     id: 'my-law', title: 'My Law',
     hook: ['첫 줄', '둘째 줄'],      // 시작부터 보이는 짧은 질문 (영어)
     reveal: ['첫 줄', '둘째 줄'],    // revealAt 부터 보이는 결과
     duration: [12, 20],              // 나올 수 있는 길이 범위(초)
     captionTemplate: '원리 1~2문장과 해시태그',
     simulate(seed, params) {},       // { duration, revealAt, coverAt, ...기록 } 반환. 난수는 makeRng(seed) 만 사용
     verify(sim) {},                  // [check('이름', 통과여부, '값')] 이론값·보존량과 비교
     buildScene(sim) {},              // { balls, rods?, ribbons?, pegs?, ink?, frame(t) }
   };
   ```

2. 적분은 `src/sim` 의 함수를 쓰고, 상태를 `guard` 로 검사한다. 볼 만한 출발 조건이 드물면 `search` 로 다시 뽑는다. 궤적 자체는 고치지 않는다.
3. 화면 좌표는 가운데가 (0, 0), 가로 9.6, 세로 17.07 이다. 글자가 y 4.7~6.75 를 쓰므로 장면은 y -6.2~4.2 안에 둔다.
4. `src/laws/index.js` 와 `data/catalog.json` 에 등록한다.
5. `npm test` 를 돌리고 `--law my-law --still 2,8 --lite` 로 눈으로 확인한다. 테스트는 등록된 모든 법칙에 자동으로 적용된다.

## 자동 제작

- `render.yml`: 매일 한국시간 06:17 에 다음 화를 만들고, 검수를 통과하면 Release 에 올린 뒤 이력과 대기열을 커밋한다. 검수에 실패하면 올리지도 기록하지도 않는다. 미게시 편이 6개 쌓이면 쉰다.
- `posted.yml`: Worker 없이 게시 완료를 표시할 때 쓴다. 입력은 `id`, `instagram_url`.
- `test.yml`: 푸시마다 테스트, 드라이런, 경량 스틸을 실행한다.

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
| `GET /api/admin/jobs/video?id=N` | `{ url, cover_url, caption, law_id, title }` |
| `POST /api/admin/jobs/posted` `{ id, instagram_url? }` | `{ changed: 1 }`, 이미 표시됐으면 `{ changed: 0 }` |
| `POST /api/admin/jobs` `{ episode?, law_id?, seed? }` | `202`, 바로 한 편 렌더링 (빈 값은 자동) |

뮤즈의 게시 순서:

1. `GET jobs` 의 `pending` 에서 가장 작은 id 를 고른다.
2. `GET jobs/video?id=` 로 영상 주소, 커버, 캡션을 받아 인스타그램에 올린다.
3. `POST jobs/posted` 로 표시한다. `changed: 0` 이면 다른 쪽에서 이미 처리한 것이다.

`url` 은 로그인 없이 열리는 공개 주소라 Instagram Graph API 의 `video_url` 에 그대로 넣을 수 있다. 리다이렉트를 따라가지 않는 업로더라면 내려받아서 올린다.

## 폰트

`assets/fonts` 는 Archivo 를 줄여 만든 파일이며 SIL Open Font License 를 따른다 (`OFL.txt`).
