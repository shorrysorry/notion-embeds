import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { GardenData } from '@/lib/garden/types'
import { toPublicPhoto } from '../scripts/garden-photo'
import { assertPublic, writeGardenSnapshot } from '../scripts/garden-snapshot'

const SITE = 'https://site.example/base'
const env = { GARDEN_NOTION_TOKEN: 'synthetic-private-token', GARDEN_DATA_SOURCE_ID: 'aaaaaaaa-private' }
const CHECKS = ['숙면', '영양제', '운동', '독서', '글쓰기', '공부', '취미', '명상']

const row = (date: string, sentence = '', photo: string | null = null) => ({
  id: 'private-page-id',
  properties: {
    날짜: { type: 'date', date: { start: date } },
    ...Object.fromEntries(CHECKS.map((name) => [name, { type: 'checkbox', checkbox: name === '운동' }])),
    '하루 한 문장': { type: 'rich_text', rich_text: sentence ? [{ plain_text: sentence }] : [] },
    '하루 한 사진': { type: 'files', files: photo ? [{ type: 'file', file: { url: `https://files.example/private-workspace/${photo}?signature=x` } }] : [] },
  },
})

let output: string
let jpeg: Buffer
/** 주소 앞부분 → 응답. 정하지 않은 주소는 404 */
let routes: Record<string, () => Response>
const requested: string[] = []

const notion = (rows: unknown[]) => () => Response.json({ results: rows, has_more: false, next_cursor: null })
const image = (body: Buffer) => () => new Response(new Uint8Array(body))
const run = () => writeGardenSnapshot({ env, output, publishedUrl: SITE })
const readData = async () => JSON.parse(await readFile(join(output, 'garden-data.json'), 'utf8')) as GardenData

beforeEach(async () => {
  output = await mkdtemp(join(tmpdir(), 'garden-'))
  jpeg = await sharp({ create: { width: 1600, height: 800, channels: 3, background: '#88aa55' } })
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Make: 'PrivateCamera' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 33/1 0/1' } })
    .jpeg().toBuffer()
  routes = {}
  requested.length = 0
  vi.useFakeTimers({ now: new Date('2026-12-30T03:00:00Z'), toFake: ['Date'] })
  vi.stubGlobal('fetch', async (input: string) => {
    requested.push(input)
    const match = Object.keys(routes).find((prefix) => input.startsWith(prefix))
    return match ? routes[match]() : new Response(null, { status: 404 })
  })
  for (const level of ['info', 'warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {})
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await rm(output, { recursive: true, force: true })
})

describe('공개할 사진', () => {
  test('숨은 정보를 지우고, 방향을 바로 세우고, 줄인다', async () => {
    expect((await sharp(jpeg).metadata()).exif?.toString('latin1')).toContain('PrivateCamera')
    const result = await toPublicPhoto(jpeg)
    const { format, width, height, exif, xmp, iptc, orientation } = await sharp(result).metadata()
    expect({ format, width, height, exif, xmp, iptc, orientation }).toEqual({ format: 'webp', width: 600, height: 1200 })
    expect(result.toString('latin1')).not.toContain('PrivateCamera')
  })

  test('아이폰 HEIC 사진을 바꾼다', async () => {
    const result = await toPublicPhoto(await readFile('tests/fixtures/photo.heic'))
    expect(await sharp(result).metadata()).toMatchObject({ format: 'webp', width: 320, height: 200 })
    expect((await sharp(result).metadata()).exif).toBeUndefined()
    // 하늘이 있는 위쪽은 파란색이 가장 세다. 색이 뒤바뀌지 않았는지 본다.
    const { data } = await sharp(result).extract({ left: 160, top: 4, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(data[2]).toBeGreaterThan(data[0])
  })
})

describe('정원 데이터', () => {
  test('기록과 사진을 저장하고 노션의 주소와 ID를 남기지 않는다', async () => {
    routes = { 'https://api.notion.com/': notion([row('2026-12-29', '한 문장', 'a.jpg'), row('2026-12-31')]), 'https://files.example/': image(jpeg) }
    expect(await run()).toBe('fresh')
    const data = await readData()
    expect(data).toEqual({
      fetchedAt: '2026-12-30T03:00:00.000Z',
      days: [{ date: '2026-12-29', checks: ['exercise'], sentence: '한 문장', photo: { url: expect.stringMatching(/^\/garden-photos\/[0-9a-f]{16}\.webp$/), alt: '그날의 사진' } }],
    })
    expect((await sharp(join(output, data.days[0].photo!.url!)).metadata()).format).toBe('webp')
    const logs = JSON.stringify([vi.mocked(console.info), vi.mocked(console.warn), vi.mocked(console.error)].map(({ mock }) => mock.calls))
    expect(JSON.stringify(data) + logs).not.toMatch(/private|files\.example|signature/)
    expect(logs).not.toContain('한 문장')
  })

  test('사진 하나를 못 받아도 나머지를 배포하고, 그 사진은 준비하지 못했다고 남긴다', async () => {
    routes = {
      'https://api.notion.com/': notion([row('2026-12-28', '', 'broken.jpg'), row('2026-12-29', '', 'text.jpg'), row('2026-12-30', '', 'good.jpg')]),
      'https://files.example/private-workspace/broken': () => new Response(null, { status: 403 }),
      'https://files.example/private-workspace/text': () => new Response('not an image'),
      'https://files.example/private-workspace/good': image(jpeg),
    }
    expect(await run()).toBe('fresh')
    expect((await readData()).days.map(({ photo }) => photo?.url && 'saved')).toEqual([null, null, 'saved'])
    expect(await readdir(join(output, 'garden-photos'))).toHaveLength(1)
  })

  test('이미 공개한 사진은 노션에서 다시 받지 않는다', async () => {
    routes = { 'https://api.notion.com/': notion([row('2026-12-30', '', 'a.jpg')]), [`${SITE}/garden-photos/`]: image(jpeg) }
    expect(await run()).toBe('fresh')
    expect((await readData()).days[0].photo?.url).not.toBeNull()
    expect(requested.some((url) => url.startsWith('https://files.example'))).toBe(false)
  })
})

describe('노션을 읽지 못할 때', () => {
  const published: GardenData = {
    fetchedAt: '2026-12-29T00:00:00.000Z',
    days: [{ date: '2026-12-29', checks: ['sleep'], sentence: null, photo: { url: '/garden-photos/0123456789abcdef.webp', alt: '그날의 사진' } }],
  }

  test('마지막으로 공개한 데이터와 사진을 읽은 시각 그대로 유지한다', async () => {
    routes = {
      'https://api.notion.com/': () => new Response(null, { status: 401 }),
      [`${SITE}/garden-data.json`]: () => Response.json(published),
      [`${SITE}/garden-photos/`]: image(jpeg),
    }
    expect(await run()).toBe('stale')
    expect(await readData()).toEqual({ ...published, stale: true })
    expect(await readdir(join(output, 'garden-photos'))).toEqual(['0123456789abcdef.webp'])
  })

  test('비밀값이 없고 공개한 적도 없으면 파일을 만들지 않는다', async () => {
    expect(await writeGardenSnapshot({ env: {}, output, publishedUrl: SITE })).toBe('none')
    expect(await readdir(output)).not.toContain('garden-data.json')
    expect(requested.some((url) => url.includes('notion'))).toBe(false)
  })
})

test('비밀값이나 알 수 없는 사진 주소가 섞이면 공개하지 않는다', () => {
  const day = { date: '2026-12-30', checks: [], sentence: null, photo: null }
  expect(() => assertPublic({ days: [{ ...day, sentence: '노션(notion.so)에 적은 글' }] }, env)).not.toThrow()
  expect(() => assertPublic({ days: [{ ...day, sentence: env.GARDEN_NOTION_TOKEN }] }, env)).toThrow()
  expect(() => assertPublic({ days: [{ ...day, photo: { url: 'https://files.example/a', alt: '' } }] }, env)).toThrow()
})
