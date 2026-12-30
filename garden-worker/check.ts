// 연결한 노션 DB가 안내서와 같은지 확인한다. 읽기만 한다.
import { findDataSourceIds, findSchemaProblems, loadDays, NotionError, REQUIRED_TYPES, type GardenEnv } from './src/notion'

const env: GardenEnv = {
  GARDEN_NOTION_TOKEN: process.env.GARDEN_NOTION_TOKEN,
  GARDEN_DATA_SOURCE_ID: process.env.GARDEN_DATA_SOURCE_ID,
}

const HELP: Record<string, string> = {
  missing_settings: '.dev.vars에 GARDEN_NOTION_TOKEN과 GARDEN_DATA_SOURCE_ID를 넣어 주세요.',
  401: '토큰이 올바르지 않습니다. 연동 화면에서 다시 복사해 주세요.',
  403: '연동에 콘텐츠 읽기 권한이 없습니다.',
  404: 'DB를 찾지 못했습니다. 데이터 소스 ID가 맞는지, 이 DB에 연동을 연결했는지 확인해 주세요.',
  400: '데이터 소스 ID의 형식이 올바르지 않습니다.',
}

async function check() {
  const problems = await findSchemaProblems(env)
  if (problems.length > 0) {
    console.error(`안내서와 다른 속성이 ${problems.length}개 있습니다.`)
    for (const problem of problems) console.error(`- ${problem}`)
    process.exitCode = 1
    return
  }
  console.info(`필수 속성 ${Object.keys(REQUIRED_TYPES).length}개의 이름과 종류가 모두 맞습니다.`)
  console.info(`날짜가 있는 기록 ${(await loadDays(env)).length}일을 읽었습니다.`)
}

check().catch(async (error: unknown) => {
  process.exitCode = 1
  const status = error instanceof NotionError ? error.status : undefined
  if (status === 404) {
    const ids = await findDataSourceIds(env).catch(() => [])
    if (ids.length > 0) {
      console.error('GARDEN_DATA_SOURCE_ID에 데이터베이스 ID가 들어 있습니다. 아래 데이터 소스 ID로 바꿔 주세요.')
      for (const id of ids) console.error(`- ${id}`)
      return
    }
  }
  const known = error instanceof NotionError ? HELP[status ?? error.reason] : undefined
  console.error(known ?? '노션에서 읽지 못했습니다. 잠시 뒤 다시 실행해 주세요.')
})
