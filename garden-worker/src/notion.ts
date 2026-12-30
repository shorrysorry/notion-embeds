// 노션 정원 DB를 읽어 위젯 형식으로 바꾼다. 읽기 요청만 보낸다.
import { normalizeNotionDate } from '../../lib/calendar/date'
import type { LocalDate } from '../../lib/calendar/types'
import type { CheckId } from '../../lib/garden/types'

const NOTION_API = 'https://api.notion.com/v1'
const NOTION_VERSION = '2026-12-01'
const TIMEOUT_MS = 20_000
/** 노션이 이보다 오래 기다리라고 하면 기다리지 않고 실패로 알린다 */
const MAX_WAIT_SECONDS = 3

export type GardenEnv = {
  GARDEN_NOTION_TOKEN?: string
  GARDEN_DATA_SOURCE_ID?: string
}

const CHECKS: Record<CheckId, string> = {
  sleep: '숙면',
  supplement: '영양제',
  exercise: '운동',
  reading: '독서',
  writing: '글쓰기',
  study: '공부',
  hobby: '취미',
  rest: '명상',
}
const DATE = '날짜'
const SENTENCE = '하루 한 문장'
const PHOTO = '하루 한 사진'

/** 위젯이 읽는 속성. '이름'과 '완료 수'는 읽지 않는다. */
const READ_TYPES: Record<string, string> = {
  [DATE]: 'date',
  ...Object.fromEntries(Object.values(CHECKS).map((name) => [name, 'checkbox'])),
  [SENTENCE]: 'rich_text',
  [PHOTO]: 'files',
}

/** 안내서의 필수 속성 12개 */
export const REQUIRED_TYPES: Record<string, string> = { 이름: 'title', ...READ_TYPES }

export type SourceDay = {
  date: LocalDate
  checks: CheckId[]
  sentence: string | null
  /** 노션이 준 원래 주소. 약 1시간 뒤 만료되고 내부 ID가 들어 있어 밖으로 내보내지 않는다. */
  photo: { url: string; hosted: boolean } | null
}

export class NotionError extends Error {
  constructor(
    /** config는 설정을 고쳐야 하는 오류, unavailable은 다시 시도할 수 있는 오류 */
    readonly kind: 'config' | 'unavailable',
    readonly reason: string,
    readonly status?: number,
    readonly retryAfter?: number,
  ) {
    super(reason)
  }
}

type JsonObject = Record<string, unknown>

function asObject(value: unknown): JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : undefined
}

async function request(env: GardenEnv, path: (id: string) => string, signal: AbortSignal, body?: JsonObject): Promise<JsonObject> {
  const { GARDEN_NOTION_TOKEN: token, GARDEN_DATA_SOURCE_ID: id } = env
  if (!token || !id) throw new NotionError('config', 'missing_settings')
  for (let attempt = 0; ; attempt++) {
    let response: Response
    try {
      response = await fetch(NOTION_API + path(encodeURIComponent(id)), {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        // 토큰이 다른 주소로 넘어가지 않게 한다
        redirect: 'manual',
        signal,
      })
    } catch {
      throw new NotionError('unavailable', 'request_failed')
    }
    if (response.ok) {
      const data = asObject(await response.json().catch(() => null))
      if (!data) throw new NotionError('unavailable', 'invalid_response')
      return data
    }

    const { status } = response
    await response.body?.cancel()
    if (status !== 429 && status < 500) throw new NotionError('config', 'rejected', status)
    const header = Number(response.headers.get('Retry-After'))
    const wait = Number.isFinite(header) && header > 0 ? header : 1
    if (attempt > 0 || wait > MAX_WAIT_SECONDS) throw new NotionError('unavailable', 'http_error', status, wait)
    await new Promise((resolve) => setTimeout(resolve, wait * 1000))
  }
}

/** 노션 속성의 종류를 확인하고 값을 꺼낸다 */
function read(properties: JsonObject, name: string): unknown {
  const type = READ_TYPES[name]
  const property = asObject(properties[name])
  if (property?.type !== type) throw new NotionError('config', 'schema_mismatch')
  return property[type]
}

function readText(value: unknown): string | null {
  if (!Array.isArray(value)) return null
  return value.map((part) => asObject(part)?.plain_text ?? '').join('').trim() || null
}

function readPhoto(value: unknown): SourceDay['photo'] {
  if (!Array.isArray(value)) return null
  for (const item of value) {
    const file = asObject(item)
    const type = file?.type
    if (type !== 'file' && type !== 'external') continue
    const url = asObject(file?.[type])?.url
    if (typeof url === 'string' && url) return { url, hosted: type === 'file' }
  }
  return null
}

function readRow(row: unknown): SourceDay | null {
  const properties = asObject(asObject(row)?.properties)
  if (!properties) throw new NotionError('unavailable', 'invalid_response')
  const start = asObject(read(properties, DATE))?.start
  const date = normalizeNotionDate(typeof start === 'string' ? start : null)
  if (!date) return null
  return {
    date,
    checks: (Object.keys(CHECKS) as CheckId[]).filter((id) => read(properties, CHECKS[id]) === true),
    sentence: readText(read(properties, SENTENCE)),
    photo: readPhoto(read(properties, PHOTO)),
  }
}

/** 같은 날짜의 줄을 합친다. 체크는 모으고, 문장은 이어 붙이고, 사진은 먼저 만든 줄의 것을 쓴다. */
export function mergeDays(rows: SourceDay[]): SourceDay[] {
  const days = new Map<LocalDate, SourceDay>()
  for (const row of rows) {
    const day = days.get(row.date)
    days.set(row.date, day ? {
      date: row.date,
      checks: [...new Set([...day.checks, ...row.checks])],
      sentence: [...new Set([day.sentence, row.sentence].filter(Boolean))].join('\n') || null,
      photo: day.photo ?? row.photo,
    } : row)
  }
  return [...days.values()]
}

/** 정원 DB의 모든 기록 */
export async function loadDays(env: GardenEnv): Promise<SourceDay[]> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const query = new URLSearchParams(Object.keys(READ_TYPES).map((name) => ['filter_properties', name]))
  const rows: SourceDay[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (;;) {
    const page = await request(env, (id) => `/data_sources/${id}/query?${query}`, signal, {
      page_size: 100,
      filter: { property: DATE, date: { is_not_empty: true } },
      sorts: [{ property: DATE, direction: 'ascending' }, { timestamp: 'created_time', direction: 'ascending' }],
      ...(cursor && { start_cursor: cursor }),
    })
    // 일부만 받은 결과를 전체인 것처럼 보여 주지 않는다
    if (!Array.isArray(page.results) || asObject(page.request_status)?.type === 'incomplete') {
      throw new NotionError('unavailable', 'incomplete')
    }
    for (const row of page.results) {
      const day = readRow(row)
      if (day) rows.push(day)
    }
    if (page.has_more !== true) return mergeDays(rows)
    const next = page.next_cursor
    if (typeof next !== 'string' || seen.has(next)) throw new NotionError('unavailable', 'incomplete')
    seen.add(next)
    cursor = next
  }
}

/** 같은 파일이면 같은 값. 노션 주소의 서명은 매번 바뀌므로 뺀다. */
export async function photoVersion({ url, hosted }: NonNullable<SourceDay['photo']>): Promise<string> {
  const source = hosted ? url.split('?')[0] : url
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  return [...new Uint8Array(digest).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 연결한 DB의 속성이 안내서와 다른 점. 같으면 빈 배열이다. */
export async function findSchemaProblems(env: GardenEnv): Promise<string[]> {
  const source = await request(env, (id) => `/data_sources/${id}`, AbortSignal.timeout(TIMEOUT_MS))
  const properties = asObject(source.properties) ?? {}
  return Object.entries(REQUIRED_TYPES).flatMap(([name, type]) => {
    const actual = asObject(properties[name])?.type
    if (actual === type) return []
    return [actual === undefined ? `'${name}' 속성이 없습니다 (필요한 종류: ${type})` : `'${name}'의 종류가 다릅니다 (필요: ${type}, 현재: ${actual})`]
  })
}

/** 데이터 소스 ID 자리에 데이터베이스 ID를 넣었을 때, 그 안의 데이터 소스 ID를 찾는다 */
export async function findDataSourceIds(env: GardenEnv): Promise<string[]> {
  const database = await request(env, (id) => `/databases/${id}`, AbortSignal.timeout(TIMEOUT_MS))
  if (!Array.isArray(database.data_sources)) return []
  return database.data_sources.map((source) => asObject(source)?.id).filter((id) => typeof id === 'string')
}
