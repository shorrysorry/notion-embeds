import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { GardenData } from '@/lib/garden/types'

const env = { GARDEN_NOTION_TOKEN: 'synthetic-private-token', GARDEN_DATA_SOURCE_ID: 'private-source-id' }
const ORIGIN = 'https://garden.example'
const S3 = 'https://files.example.com/workspace-private/photo.jpg'
const CHECK_NAMES = ['숙면', '영양제', '운동', '독서', '글쓰기', '공부', '취미', '명상']

type Row = { date?: string | null; checks?: string[]; sentence?: string; photo?: string | null }

const row = ({ date = null, checks = [], sentence = '', photo = null }: Row) => ({
  id: 'private-page-id',
  properties: {
    날짜: { type: 'date', date: date && { start: date } },
    ...Object.fromEntries(CHECK_NAMES.map((name) => [name, { type: 'checkbox', checkbox: checks.includes(name) }])),
    '하루 한 문장': { type: 'rich_text', rich_text: sentence ? [{ plain_text: sentence }] : [] },
    '하루 한 사진': { type: 'files', files: photo ? [{ type: 'file', name: 'private-name', file: { url: photo } }] : [] },
  },
})
const list = (rows: unknown[], next: string | null = null) => Response.json({ results: rows, has_more: next !== null, next_cursor: next })

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
/** 노션 응답을 차례로 정한다 */
const respond = (...responses: (() => Response)[]) => {
  for (const response of responses) fetchMock.mockImplementationOnce(async () => response())
}

let get: (path: string, init?: RequestInit) => Promise<Response>
const garden = async () => (await (await get('/garden')).json()) as GardenData

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date('2026-12-30T03:00:00Z') })
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // 캐시가 모듈에 있으므로 테스트마다 새로 불러온다
  vi.resetModules()
  const { default: worker } = await import('../garden-worker/src/index')
  get = (path, init) => worker.fetch(new Request(ORIGIN + path, init), env)
})

afterEach(() => {
  fetchMock.mockReset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /garden', () => {
  test('안내서의 속성을 위젯 형식으로 바꾼다', async () => {
    respond(() => list([row({ date: '2026-12-30', checks: CHECK_NAMES, sentence: '한 문장', photo: `${S3}?X-Amz-Signature=a` })]))
    const { days, sample } = await garden()
    expect(sample).toBeUndefined()
    expect(days).toEqual([{
      date: '2026-12-30',
      checks: ['sleep', 'supplement', 'exercise', 'reading', 'writing', 'study', 'hobby', 'rest'],
      sentence: '한 문장',
      photo: { url: expect.stringMatching(/^https:\/\/garden\.example\/photo\/2026-12-30\?v=[0-9a-f]{16}$/), alt: '그날의 사진' },
    }])
  })

  test('정원 DB 하나만, 필요한 속성만 조회한다', async () => {
    respond(() => list([]))
    await garden()
    const [url, init] = fetchMock.mock.calls[0]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://api.notion.com/v1/data_sources/private-source-id/query')
    expect(parsed.searchParams.getAll('filter_properties').sort()).toEqual(['날짜', ...CHECK_NAMES, '하루 한 문장', '하루 한 사진'].sort())
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer synthetic-private-token')
  })

  test('같은 날짜는 합치고, 날짜가 없거나 아직 오지 않은 줄은 뺀다', async () => {
    respond(() => list([
      row({ date: '2026-12-29', checks: ['숙면', '운동'], sentence: '첫 문장' }),
      row({ date: '2026-12-29', checks: ['운동', '명상'], sentence: '둘째 문장', photo: S3 }),
      row({ checks: ['독서'] }),
      row({ date: '2026-12-31', checks: ['독서'] }),
    ]))
    const { days } = await garden()
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({ date: '2026-12-29', checks: ['sleep', 'exercise', 'rest'], sentence: '첫 문장\n둘째 문장' })
    expect(days[0].photo).not.toBeNull()
  })

  test('나뉜 페이지를 끝까지 읽는다', async () => {
    respond(() => list([row({ date: '2026-12-01' })], 'next'), () => list([row({ date: '2026-12-02' })]))
    expect((await garden()).days.map(({ date }) => date)).toEqual(['2026-12-01', '2026-12-02'])
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).start_cursor).toBe('next')
  })

  test('나뉜 페이지의 중간에서 실패하거나 결과가 잘리면 일부만 보여 주지 않는다', async () => {
    respond(() => list([row({ date: '2026-12-01' })], 'same'), () => list([], 'same'))
    expect((await get('/garden')).status).toBe(503)
    vi.advanceTimersByTime(60_000)
    respond(() => Response.json({ results: [], has_more: false, request_status: { type: 'incomplete' } }))
    expect((await get('/garden')).status).toBe(503)
  })

  test('10초 동안은 노션을 다시 부르지 않고, 지나면 새 기록을 읽는다', async () => {
    respond(() => list([]), () => list([row({ date: '2026-12-30', checks: ['운동'] })]))
    expect((await garden()).days).toEqual([])
    await garden()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10_000)
    expect((await garden()).days[0].checks).toEqual(['exercise'])
  })

  test('429는 짧으면 기다렸다가 한 번 더 읽는다', async () => {
    respond(() => new Response(null, { status: 429, headers: { 'Retry-After': '2' } }), () => list([]))
    const response = get('/garden')
    await vi.advanceTimersByTimeAsync(2_000)
    expect((await response).status).toBe(200)
  })

  test('오래 기다려야 하는 429는 실패로 알리고, 그동안 노션을 부르지 않는다', async () => {
    respond(() => new Response(null, { status: 429, headers: { 'Retry-After': '30' } }))
    const response = await get('/garden')
    expect(response.status).toBe(503)
    expect(response.headers.get('Retry-After')).toBe('30')
    vi.advanceTimersByTime(29_000)
    expect((await get('/garden')).status).toBe(503)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1_000)
    respond(() => list([]))
    expect((await get('/garden')).status).toBe(200)
  })

  test('실패해도 토큰, ID, 노션의 오류 내용을 응답과 로그에 남기지 않는다', async () => {
    const log = vi.mocked(console.error)
    const failures: [() => Response, number][] = [
      [() => Response.json({ message: 'notion-internal-message private-source-id' }, { status: 401 }), 500],
      [() => list([{ id: 'private-page-id', properties: {} }]), 500],
      [() => { throw new Error('synthetic-private-token') }, 503],
    ]
    for (const [failure, status] of failures) {
      respond(failure)
      const response = await get('/garden')
      expect(response.status).toBe(status)
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
      const visible = (await response.text()) + JSON.stringify(log.mock.calls)
      expect(visible).not.toMatch(/private|notion-internal/)
      vi.advanceTimersByTime(60_000)
    }
  })

  test('노션의 사진 주소와 페이지 ID를 내보내지 않는다', async () => {
    respond(() => list([row({ date: '2026-12-30', photo: `${S3}?X-Amz-Signature=a` })]))
    expect(await (await get('/garden')).text()).not.toMatch(/private|files\.example|Amz/)
  })

  test('읽기 요청만 받는다', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect((await get('/garden', { method })).status).toBe(405)
    expect((await get('/')).status).toBe(404)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('GET /photo', () => {
  const image = () => new Response('image-bytes', { headers: { 'Content-Type': 'image/jpeg' } })

  test('한 시간이 지나 노션 주소가 바뀌어도 같은 주소로 사진을 연다', async () => {
    respond(() => list([row({ date: '2026-12-30', photo: `${S3}?X-Amz-Signature=old` })]))
    const url = (await garden()).days[0].photo!.url!
    vi.advanceTimersByTime(3 * 60 * 60_000)

    respond(() => list([row({ date: '2026-12-30', photo: `${S3}?X-Amz-Signature=new` })]), image)
    const response = await get(url.slice(ORIGIN.length))
    expect(fetchMock.mock.lastCall?.[0]).toBe(`${S3}?X-Amz-Signature=new`)
    expect(fetchMock.mock.lastCall?.[1]?.headers).toBeUndefined()
    expect(await response.text()).toBe('image-bytes')
    expect(response.headers.get('Cache-Control')).toContain('max-age=86400')
  })

  test('사진을 바꾸면 주소가 달라지고, 옛 주소는 오래 저장하지 않는다', async () => {
    respond(() => list([row({ date: '2026-12-30', photo: S3 })]))
    const before = (await garden()).days[0].photo!.url!
    vi.advanceTimersByTime(10_000)
    respond(() => list([row({ date: '2026-12-30', photo: 'https://files.example.com/other.jpg' })]), image)
    expect((await garden()).days[0].photo!.url).not.toBe(before)
    expect((await get(before.slice(ORIGIN.length))).headers.get('Cache-Control')).toBe('no-store')
  })

  test('사진이 없는 날, 아직 오지 않은 날, 이미지가 아닌 파일은 열지 않는다', async () => {
    respond(
      () => list([row({ date: '2026-12-29' }), row({ date: '2026-12-30', photo: S3 }), row({ date: '2026-12-31', photo: S3 })]),
      () => new Response('<script>', { headers: { 'Content-Type': 'text/html' } }),
    )
    expect((await get('/photo/2026-12-29')).status).toBe(404)
    expect((await get('/photo/2026-12-31')).status).toBe(404)
    expect((await get('/photo/2026-12-30')).status).toBe(502)
  })
})

test('점검은 안내서와 다른 이름과 종류를 알려 준다', async () => {
  const { findSchemaProblems, REQUIRED_TYPES } = await import('../garden-worker/src/notion')
  const properties = Object.fromEntries(Object.entries(REQUIRED_TYPES).map(([name, type]) => [name, { type }]))
  expect(Object.keys(properties)).toHaveLength(12)
  respond(() => Response.json({ properties: { ...properties, '완료 수': { type: 'formula' } } }))
  expect(await findSchemaProblems(env)).toEqual([])

  const { 명상: rest, ...renamed } = properties
  respond(() => Response.json({ properties: { ...renamed, '멍때리기·명상': rest, 운동: { type: 'select' } } }))
  expect(await findSchemaProblems(env)).toEqual([
    "'운동'의 종류가 다릅니다 (필요: checkbox, 현재: select)",
    "'명상' 속성이 없습니다 (필요한 종류: checkbox)",
  ])
  expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true)
})
