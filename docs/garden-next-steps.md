# 정원 위젯: 이어서 할 일

2026-12-30 기준으로 정원 위젯은 `shorrysorry/routine-garden` 브랜치에 있고, `main` 반영과 공개 배포는 하지 않았습니다.

1. **GitHub 토큰에 `workflow` 권한 추가.** 이 권한이 없으면 `.github/workflows/pages.yml` 변경을 push할 수 없습니다. <https://github.com/settings/tokens>에서 지금 쓰는 토큰에 `workflow`를 체크합니다.
2. **비밀값 2개 등록.** `GARDEN_NOTION_TOKEN`, `GARDEN_DATA_SOURCE_ID`를 저장소의 Actions secrets에 넣습니다. 방법은 [연결 안내 6번](garden-notion-setup.md#6-공개-위젯에-연결하기)에 있습니다.
3. **`main` 반영과 배포.**
   - `pages.yml`에 `Generate public garden snapshot` 단계가 있는지 먼저 확인합니다. 원격 브랜치에 없으면 작업한 컴퓨터의 로컬 브랜치 `local/garden-pages-workflow`에 있습니다. 이 단계 없이 배포하면 정원은 "아직 노션의 정원 기록과 연결되지 않았어요."로 나옵니다.
   - `main`에 새 커밋이 있으면 보존하고, 전체 검사를 통과한 뒤 반영합니다. `main`에 push하면 바로 배포됩니다.
4. **배포 뒤 확인.**
   - [오늘의 정원](https://shorrysorry.github.io/notion-embeds/garden/)과 [한 달 정원](https://shorrysorry.github.io/notion-embeds/garden/?view=month)에 실제 기록과 갱신 시각이 나오는지
   - 노션 웹, PC 앱, 휴대폰 앱의 임베드(iframe)에서 보이는지. 로컬 iframe 시험은 실패했고 원인을 확인하지 못했습니다.
   - 실제 노션 사진이 열리는지. 아직 사진이 있는 기록으로 확인하지 못했습니다.
   - 독서 달력과 책장이 그대로인지
   - 공개된 `garden-data.json`에 토큰, 노션 ID, 노션 주소가 없는지
5. **나중에: Cloudflare 연결.** 예약 배포는 갱신이 느립니다. 새로고침으로 바로 반영하려면 `garden-worker/`를 배포하고, 비밀값 2개를 Cloudflare에 넣고, 빌드할 때 `NEXT_PUBLIC_GARDEN_API_URL`에 서버의 `/garden` 주소를 넣습니다.
