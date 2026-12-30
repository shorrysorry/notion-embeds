# 노션 독서 캘린더

노션 Book 페이지에 임베드하는 월간 독서 달력 위젯입니다. 완독한 날에는 책 표지를, 읽은 기간에는 색 막대를 보여 줍니다.

- 오른쪽 위 버튼 두 개로 보고 있는 달을 인스타그램 피드(1080×1350)나 스토리(1080×1920) 크기 PNG로 저장합니다. 연도별 보기에서는 그해의 표지 모음을, 책장에서는 꾸민 순서와 세워 둔 표지 그대로 책장을 저장합니다. 불러올 수 없는 표지는 책 제목으로 대체합니다. 노션은 임베드 안의 다운로드를 막으므로, 노션에서 누르면 브라우저 새 탭이 열려 저장합니다.
- `연도별` 버튼을 누르면 한 해에 완독한 책의 표지를 모아 봅니다. 표지를 누르면 그 달의 달력이 열립니다. 주소에 `?view=year`를 붙이면 연도별 보기로 시작합니다.
- `책장` 버튼을 누르면 완독한 모든 책이 책등으로 꽂힙니다. 읽는 중인 책은 책갈피를 꽂아 끝에 둡니다. 책을 끌어서(터치 화면에서는 길게 누른 뒤) 순서를 바꾸고, 마우스를 올리면 앞표지를 미리 보고, 누르면 표지와 완독일을 봅니다. 책마다 앞표지가 보이게 세워 둘 수도 있습니다. 순서와 세워 둔 표지는 그 브라우저에만 저장되어 다른 기기에는 반영되지 않습니다. 주소에 `?view=shelf`를 붙이면 책장으로 시작합니다. 책등 색은 표지에서 뽑고, 두께와 높이는 쪽수가 아니라 제목으로 정합니다.
- 다시 읽은 책의 표지에는 `2번째`처럼 횟수를 표시합니다. 완독 기록을 세고, 노션에 입력한 `회차`가 더 크면 그 값을 씁니다.
- 열어 둔 위젯은 30분마다, 그리고 오래 가려졌다가 다시 보일 때 배포된 데이터를 다시 읽습니다.
- 읽기 전용입니다. 책 추가와 수정은 기존 노션 흐름에서 합니다.
- 공개 주소로 배포해 노션 웹, 데스크톱 앱, 모바일 앱에서 같은 주소를 임베드합니다.
- 노션 토큰과 데이터 소스 ID는 로컬 환경 변수와 GitHub Actions 비밀값으로 관리합니다. 브라우저 번들, URL, API 응답, 로그 어디에도 넣지 않습니다.

## 진행 현황

| 단계 | 내용 | 상태 |
|---|---|---|
| A. 로컬 데모 | 샘플 데이터로 동작하는 월간 달력 | ✅ 완료 |
| B. 로컬 실데이터 | 노션 어댑터 연결 (작업 3·4) | ✅ N01·N02·N04 통과 |
| C. 배포·임베드 | 실데이터를 배포하고 Book 페이지에 임베드 (작업 5) | GitHub Pages 설정 · Book 페이지 임베드 검수 예정 |

다시 시작하는 순서와 상세 현황은 [`docs/plan.md` §0](docs/plan.md#0-진행-현황-2026-12-11-기준)에 있습니다.
각 단계의 필수 결정과 기록 위치는 [`docs/plan.md` §11](docs/plan.md#11-단계별-필수-결정)에 있습니다.

## 실행

Node.js 22 이상에서 확인했습니다 (22.23.4).

```bash
npm install
npm run dev -- --hostname 127.0.0.1
```

- 위젯 주소: http://127.0.0.1:3000/widget
- 특정 달로 열기: `/widget?month=2026-09`. 데모 데이터의 오늘 날짜는 2026-09-18로 고정되어 있습니다.
- `/`로 접속하면 `/widget`으로 이동합니다.

## 환경 변수

설정하지 않으면 데모 모드로 동작합니다. 실데이터를 쓰려면 레포 루트에 `.env.local`을 만듭니다. `.env*` 파일은 커밋하지 않습니다.

```dotenv
CALENDAR_SOURCE=demo   # demo(기본값) 또는 notion
# notion 모드에서만 필요
NOTION_TOKEN=
NOTION_BOOKS_DATA_SOURCE_ID=
NOTION_DONE_DATA_SOURCE_ID=
NOTION_ONGOING_DATA_SOURCE_ID=
```

노션 어댑터는 모의 API와 Notion 테스트 복제본에서 검증했습니다. 로컬 실데이터 모드는 읽기 권한이 있는 연결을 사용합니다.

## GitHub Pages

[공개 위젯](https://shorrysorry.github.io/notion-embeds/widget/)을 Book 페이지에 임베드할 수 있습니다.

GitHub Actions가 매시 00분·15분·30분·45분에 Notion의 도서 목록과 `Reading Log v2`를 읽습니다. 공개용 JSON에 제목, 표지, 독서 날짜, 회차를 담아 정적 사이트와 함께 배포합니다. 변경 사항은 다음 배포가 끝나면 표시됩니다. `main`에 푸시하거나 Actions에서 `Publish reading calendar`를 수동으로 실행해도 갱신됩니다. 조회에 실패하면 마지막으로 배포한 사이트가 계속 제공됩니다.

GitHub은 공개 레포에 60일 동안 활동이 없으면 예약 실행을 끕니다. 데이터가 이틀 넘게 갱신되지 않으면 위젯 아래에 알림과 링크가 나타납니다. 링크에서 `Enable workflow`를 누른 뒤 `Run workflow`로 한 번 실행하면 다시 갱신됩니다.

초기 설정은 GitHub의 Settings → Pages → Source에서 GitHub Actions를 선택하고, Actions secrets에 `NOTION_TOKEN`, `NOTION_BOOKS_DATA_SOURCE_ID`, `NOTION_READING_LOG_DATA_SOURCE_ID`를 추가합니다. Notion 읽기 연결에는 운영 도서 목록과 `Reading Log v2`만 연결합니다.

## 로컬 API

`GET /api/calendar?month=YYYY-MM`

| 상황 | 상태 코드 | Cache-Control |
|---|---|---|
| 성공 (현재 데모) | 200 | `public, s-maxage=60, stale-while-revalidate=300` |
| 성공 (로컬 실데이터) | 200 | `no-store` |
| `month` 형식 오류, 범위 밖(1900-01~2099-12), 중복 지정 | 400 | `no-store` |
| 설정 오류 | 500 | `no-store` |
| 원본 조회 실패 | 503 | `no-store` |

`month`를 생략하면 이번 달을 돌려줍니다.

GitHub Pages 갱신 방식과 Notion 연동 검수 기준은 [구현 명세](docs/plan.md)에 있습니다.

## 하루 루틴 정원

하루에 한 일을 정원으로 보여 주는 보기 전용 위젯입니다. 남은 작업은 [이어서 할 일](docs/garden-next-steps.md)에 있습니다. 로컬에서는 예시 데이터(`public/garden-sample.json`, 2026-10~2027-06)로 동작합니다.

- 오늘의 정원: `/garden/`. 특정 날짜는 `/garden/?date=2026-12-03`
- 한 달 정원: `/garden/?view=month`. 특정 달은 `&month=2026-11`
- 그림 교체: 투명 PNG나 WebP를 `public/garden-art/`에 넣고 `lib/garden/art.ts`의 파일 이름과 자리를 고칩니다.
- 공개 배포: 독서 위젯과 같은 Actions가 노션 정원 DB를 읽어 `garden-data.json`과 사진을 만들어 함께 배포합니다. 사진은 위치 같은 숨은 정보를 지우고 줄입니다. 읽지 못하면 마지막으로 공개한 정원을 읽은 시각과 함께 유지하고, 독서 위젯 배포는 계속합니다. 비밀값 등록은 [안내](docs/garden-notion-setup.md)에 있습니다.
- 데이터 형식은 `lib/garden/types.ts`, 읽는 주소는 `lib/garden/source.ts`에 있습니다.
- 실시간 서버(나중에 쓸 준비): `garden-worker/`의 Cloudflare Worker입니다. 배포하지 않았습니다. 빌드할 때 `NEXT_PUBLIC_GARDEN_API_URL`에 서버의 `/garden` 주소를 넣으면 배포 파일 대신 서버를 읽습니다.
- 로컬에서 함께 실행: `garden-worker/`에서 `npm install`, `npm run dev`를 실행합니다. 다른 터미널에서 `NEXT_PUBLIC_GARDEN_API_URL=http://127.0.0.1:8787/garden npm run dev -- --hostname 127.0.0.1 --port 3100`을 실행하고 http://127.0.0.1:3100/garden/ 을 엽니다. 3000번 포트는 브라우저 테스트가 쓰므로 피합니다.

## 검사

```bash
npm run lint
npm test            # Vitest 단위 테스트 (tests/*.test.ts)
npm run test:e2e    # Playwright 브라우저 테스트 (tests/*.spec.ts)
npm run build
```

`npm run test:e2e`를 처음 실행하기 전에 `npx playwright install chromium`을 한 번 실행합니다. 이 테스트는 빌드한 뒤 127.0.0.1:3000에서 서버를 띄웁니다.

## 구조

| 경로 | 역할 |
|---|---|
| `app/widget/page.tsx` | 위젯 페이지 |
| `app/api/calendar/route.ts` | 월 파라미터 검증, 달력 데이터, 캐시 헤더 |
| `components/reading-calendar.tsx` | 월 이동, 독서 기간과 완독 표지, 불러오기와 오류 상태 |
| `components/bookshelf.tsx` | 책장 보기, 끌어서 순서 바꾸기, 브라우저 저장 |
| `lib/calendar/shelf.ts` | 책장 순서와 책등 크기·색 |
| `lib/calendar/date.ts` | 날짜 계산과 노션 날짜 정규화 |
| `lib/calendar/normalize.ts` | 진행 중과 완독 기록의 중복 정리, 월 필터 |
| `lib/calendar/layout.ts` | 주 단위 배치, 막대 자리 배정, 너비별 표시 한도 |
| `lib/calendar/repository.ts` | 환경 변수에 따라 데모 또는 노션 소스 선택 (서버 전용) |
| `lib/calendar/fixture.ts` | 데모 데이터 |
| `lib/calendar/notion.ts` | Notion 스키마 검증, 페이지네이션, 도서 관계 연결 (서버 전용) |

## 문서

- [`docs/plan.md`](docs/plan.md): 구현 명세 v2.3과 진행 현황
- [`docs/plan-v1.md`](docs/plan-v1.md): 초기 기획 (참고용)

## 기술 스택

Next.js 16 (App Router), React 19, TypeScript, CSS Modules, Vitest, Playwright, GitHub Actions, GitHub Pages
