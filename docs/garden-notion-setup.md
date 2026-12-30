# 정원 DB를 읽기 전용으로 연결하기

위젯이 `하루 루틴 정원` DB를 읽을 수 있게 노션 연동을 만드는 절차입니다. DB가 먼저 만들어져 있어야 합니다.

한국어 메뉴 이름은 2026-12-30에 실제 화면에서 확인했습니다. 영어로만 적은 메뉴는 노션 공식 문서의 표기라 한국어 화면에서 다르게 보일 수 있습니다.

## 1. 연동 만들기

1. **개인 워크스페이스**로 전환한 뒤 <https://app.notion.com/developers/connections>를 엽니다. 연동은 만든 워크스페이스에 고정되어 옮길 수 없습니다.
2. **New connection**을 누르고 이름에 `하루 루틴 정원 위젯`을 넣습니다.
3. **Authentication method**에서 **API token**을 고르고 **Create connection**을 누릅니다.

독서 위젯의 연동을 다시 쓰지 말고 새로 만듭니다.

## 2. 읽기 권한만 남기기

**구성**(Configuration) 탭의 권한을 이렇게 맞춥니다.

| 권한 | 설정 |
|---|---|
| 콘텐츠 읽기 (Read content) | 켬 |
| Update content, Insert content | 끔 |
| 댓글(comments) 관련 | 끔 |
| 사용자 정보 | 사용자 정보 없음 (No user information) |

## 3. 정원 DB만 연결하기

1. **콘텐츠 사용 권한**(Content access) 탭에서 **편집 권한**(Edit access)을 누릅니다.
2. `하루 루틴 정원` DB만 고릅니다. 부모 페이지를 고르면 그 아래의 모든 페이지를 읽게 되므로 고르지 않습니다.

## 4. 토큰을 비밀 파일에 넣기

토큰은 채팅, 문서, 노션 페이지에 붙여 넣지 않습니다.

1. 저장소의 `garden-worker` 폴더에서 비밀 파일을 만들고 엽니다. 이 파일은 git에 올라가지 않습니다.

   ```bash
   cp .dev.vars.example .dev.vars
   open -e .dev.vars
   ```

2. `GARDEN_NOTION_TOKEN=` 뒤에 **구성** 탭의 **API token**을 붙여 넣습니다.
3. `GARDEN_DATA_SOURCE_ID=` 뒤에 데이터 소스 ID를 붙여 넣고 저장합니다. DB 설정 메뉴의 **Manage data sources**에서 **Copy data source ID**로 복사합니다. 찾기 어려우면 데이터베이스 ID를 넣어도 됩니다. 다음 단계의 점검이 바꿔 넣을 ID를 알려 줍니다.

   **페이지 링크의 ID는 DB의 ID가 아닐 수 있습니다.** DB가 다른 페이지 안에 들어 있으면 그 페이지 링크에는 페이지의 ID가 들어 있고, 이 ID를 넣으면 점검에서 DB를 찾지 못합니다. DB를 전체 페이지로 연 뒤 그 링크의 ID를 쓰거나 데이터 소스 ID를 복사합니다.

## 5. 점검하기

같은 폴더에서 실행합니다. 노션을 읽기만 하고 아무것도 바꾸지 않습니다.

```bash
npm install
npm run check
```

`필수 속성 12개의 이름과 종류가 모두 맞습니다.`가 나오면 끝입니다. 다른 점이 있으면 어느 속성이 어떻게 다른지 나옵니다.

토큰이 노출된 것 같으면 **구성** 탭에서 새로 발급하고 비밀 파일을 고칩니다.

## 6. 공개 위젯에 연결하기

GitHub Actions가 노션을 읽을 수 있게 저장소의 비밀값 두 개를 등록합니다. 값은 `.dev.vars`에 넣은 것과 같습니다.

1. <https://github.com/shorrysorry/notion-embeds/settings/secrets/actions>를 엽니다.
2. **New repository secret**을 눌러 `GARDEN_NOTION_TOKEN`을 등록합니다.
3. 같은 방법으로 `GARDEN_DATA_SOURCE_ID`를 등록합니다.
4. <https://github.com/shorrysorry/notion-embeds/actions/workflows/pages.yml>에서 **Run workflow**를 누릅니다.

실행이 끝나면 <https://shorrysorry.github.io/notion-embeds/garden/>에 기록이 나타납니다. 그 뒤로는 예약 실행 때마다 갱신됩니다. 바로 갱신하려면 4번을 다시 합니다.

활동 기록, 문장, 사진은 주소를 아는 누구나 볼 수 있습니다. 노션에서 지운 기록과 사진은 다음에 노션을 정상으로 읽은 배포부터 사라집니다.

## 참고한 공식 문서

- [Internal connections](https://developers.notion.com/guides/get-started/internal-connections)
- [Capabilities](https://developers.notion.com/reference/capabilities)
- [Retrieve a data source](https://developers.notion.com/reference/retrieve-a-data-source)
