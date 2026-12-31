# NOTEFALL · RED vs BLUE

퍼블릭 도메인 명곡의 음표 하나하나를 두 공의 충돌로 연주하는 세로 릴스(1080×1920, 30fps, 25~45초)를 매일 자동으로 만듭니다.
AI 생성 이미지·녹음 음원·외부 소재를 쓰지 않습니다. 화면은 자체 CPU 레이트레이서, 소리는 코드 합성입니다.

## 실행

Node 20+, ffmpeg, g++ 가 필요합니다. GPU는 필요 없습니다.

```bash
npm ci
```
```bash
node scripts/make-episode.js --episode 1
```
```bash
node scripts/verify.js --episode 1
```

| 옵션 | 뜻 |
|---|---|
| `--episode N` / `next` | 화 번호. 곡은 `assets/midi/songs.json` 순서로 순환 |
| `--lite` (또는 `RENDER_LITE=1`) | 540p로 렌더링한 뒤 확대. 저사양용 |
| `--dry-run` | 시드 선택과 승부 결과만 출력 |
| `--candidates 240` | 시뮬레이션할 후보 판 수. 드라마 점수 1위를 채택 |
| `--seed S` | 특정 판을 그대로 재현 |
| `--no-record` | 시즌 전적에 기록하지 않음 |

결과는 `out/epNNN/`의 `reel.mp4`, `cover.jpg`, `caption.txt`, `meta.json`이고, 전적은 `data/season.json`에 쌓입니다. 같은 화를 다시 만들어도 중복 집계되지 않습니다.

`verify.js`는 규격, 길이, 음량, 악보와 실제 소리의 시차, 승자 일치를 검사하고 하나라도 어긋나면 실패합니다.

## 무음 물리 법칙 릴스

음악과 대결 없이, 직관을 뒤집는 물리 법칙 하나를 보여주는 형식입니다. 결과를 정해 놓지 않고 운동방정식을 계산한 그대로 그립니다.

```bash
node physics/make.js --law 1
```

`--law`는 1 최단 시간 곡선, 2 진자 파동, 3 카오스입니다. 결과는 `out/physics/<이름>/`에 나옵니다. `--lite`는 540p, `--still 3.5`는 3.5초 장면만 PNG로 뽑습니다. 새 법칙은 `physics/laws.js`에 함수로 추가합니다. 아직 매일 자동 제작에는 연결하지 않았습니다.

## 새 곡 추가

1. **퍼블릭 도메인 또는 CC0인 MIDI**를 `assets/midi/곡-이름.mid`로 넣습니다. 곡이 오래됐어도 MIDI 파일 자체의 라이선스는 따로 확인해야 합니다.
2. 이것만으로 풀 맨 뒤에 들어가고, 하이라이트 구간은 자동으로 고릅니다.
3. 구간이나 제목을 직접 정하려면 `songs.json`에 한 줄 추가합니다.

```json
{ "id": "곡-이름", "file": "곡-이름.mid", "title": "Song Title", "composer": "Composer", "start": 0, "end": 48, "bpm": 120 }
```

`start`·`end`는 박자(4분음표) 단위입니다. 선택 항목은 `short`(화면용 짧은 제목), `transpose`(반음), `phrase`(악구 길이, 초)입니다.
이미 게시를 시작했다면 새 곡은 **맨 뒤에** 추가하세요. 중간에 넣으면 예고한 다음 곡이 바뀝니다.

```bash
node scripts/make-episode.js --episode 16 --dry-run
```

## 자동 제작 (GitHub Actions)

`.github/workflows/render.yml`이 매일 06:23(KST)에 다음 화를 렌더링·검사하고, 영상을 Release `epNNN`에 올린 뒤 `data/`를 커밋합니다. 추가 비밀값은 없습니다.

- 예약 실행은 GitHub 규칙상 **기본 브랜치**에서만 돕니다.
- 하루 두 편: `cron` 줄을 하나 더 추가합니다.
- 미게시 영상이 6편 쌓이면 새로 만들지 않습니다(`MAX_BACKLOG`).
- 수동 실행: Actions → render → Run workflow (`episode`, `lite`, `force`)

## 뮤즈 업로드 연동

`caption`을 그대로 붙여 올리고, 게시한 뒤 `posted`를 호출하면 끝입니다.

### API (Cloudflare Worker)

모든 요청에 `Authorization: Bearer <AUTOMATION_TOKEN>`을 붙입니다.

| 요청 | 설명 | 응답 |
|---|---|---|
| `GET /api/admin/jobs` | 최근 50편 + 미게시 목록 | `{ jobs: [...], pending: [4, 5], next_episode: 6 }` |
| `GET /api/admin/jobs/video?id=4` | 업로드할 파일과 캡션 | `{ url, cover_url, caption }` |
| `POST /api/admin/jobs/posted` `{ "id": 4, "instagram_url": "https://www.instagram.com/reel/…" }` | 게시 완료 표시 (`instagram_url`은 선택) | `{ changed: 1 }`, 이미 표시됐거나 없으면 `{ changed: 0 }` |
| `POST /api/admin/jobs` `{ "episode": 7 }` | 즉시 렌더링 (비우면 다음 화) | `202 { queued: true }` |

`jobs[]` 항목: `id, episode, status, video_url, cover_url, caption, song, winner, duration, finished_at, posted_at, instagram_url`
오류: `400` 잘못된 값, `401` 토큰 불일치, `404` 없음, `502` GitHub 오류, `503` 미설정 또는 쓰기 충돌

업로드 순서: `GET jobs` → `pending`의 가장 작은 id → `GET jobs/video` → 인스타 게시 → `POST jobs/posted`

배포할 때 비밀값 두 개를 넣습니다. `AUTOMATION_TOKEN`은 32자 이상 임의 문자열, `GITHUB_TOKEN`은 이 저장소만 고른 fine-grained 토큰(Contents·Actions 쓰기)입니다.

```bash
npx wrangler deploy
```
```bash
npx wrangler secret put AUTOMATION_TOKEN
```
```bash
npx wrangler secret put GITHUB_TOKEN
```

### Worker 없이 쓰기

- 목록: `GET https://api.github.com/repos/sx2xoox/reels/contents/data/queue.json` (`Accept: application/vnd.github.raw+json`). `posted_at`이 `null`이면 미게시입니다.
- 게시 표시: `POST https://api.github.com/repos/sx2xoox/reels/actions/workflows/posted.yml/dispatches`, 본문 `{ "ref": "<기본 브랜치>", "inputs": { "id": "4", "instagram_url": "…" } }`. Actions 쓰기 권한이 있는 토큰이 필요합니다.

## 구조

| 위치 | 역할 |
|---|---|
| `src/song.js` | MIDI → 하이라이트 → 두 팀의 타격 순서 |
| `src/course.js` | 음 타이밍에서 바의 위치와 각도를 역산 (결정론적) |
| `src/drama.js`, `src/season.js` | 접전 점수, 시즌 전적 |
| `src/audio.js` | 마림바·펠트 피아노 합성 |
| `src/scene.js`, `render/render.cpp` | 장면 구성, 레이트레이싱 |
| `worker/`, `src/queue.js` | 뮤즈용 API, 게시 대기열 |

## 저작권

- **MIDI**: `canon-in-d.mid`는 직접 입력한 CC0 파일(`scripts/make-canon.js`)입니다. 나머지 14곡은 [Mutopia Project](https://www.mutopiaproject.org)에서 **Public Domain**으로 표시된 판본만 골랐고, 원본 경로는 [`assets/midi/SOURCES.md`](assets/midi/SOURCES.md)에 있습니다.
- **글꼴**: Archivo (SIL OFL 1.1, `assets/fonts/OFL.txt`)
- **소리·화면**: 전부 이 저장소의 코드로 생성
