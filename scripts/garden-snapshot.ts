// 노션 정원 DB를 읽어 공개할 데이터와 사진을 만든다. 로그에는 개수와 오류 분류만 남긴다.
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadDays, NotionError, photoVersion, type GardenEnv, type SourceDay } from '../garden-worker/src/notion'
import { todayInSeoul } from '../lib/calendar/date'
import type { GardenData, GardenDay } from '../lib/garden/types'
import { download, toPublicPhoto } from './garden-photo'

const DATA_FILE = 'garden-data.json'
const PHOTO_DIR = 'garden-photos'
const PHOTO_PATH = new RegExp(`^/${PHOTO_DIR}/[0-9a-f]{16}\\.webp$`)
const REQUEST_TIMEOUT_MS = 20_000
/** 사진이 많이 밀려도 배포를 붙잡지 않는다. 남은 사진은 다음 배포에서 이어서 만든다. */
const PHOTO_BUDGET_MS = 3 * 60_000

export type SnapshotOptions = {
  env: GardenEnv
  /** 배포할 폴더 */
  output: string
  /** 지금 공개된 사이트 주소. 만들어 둔 사진과 마지막 정상 데이터를 다시 쓴다. */
  publishedUrl?: string
}

async function save(output: string, path: string, content: Buffer | string) {
  await mkdir(join(output, PHOTO_DIR), { recursive: true })
  await writeFile(join(output, path), content)
}

async function publishPhoto(photo: NonNullable<SourceDay['photo']>, { output, publishedUrl }: SnapshotOptions, deadline: number): Promise<string | null> {
  const path = `/${PHOTO_DIR}/${await photoVersion(photo)}.webp`
  const signal = () => AbortSignal.timeout(Math.max(1, Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now())))
  // 파일 이름이 원본마다 다르므로, 이미 공개한 사진은 다시 만들지 않는다
  const published = publishedUrl && (await download(publishedUrl + path, signal()).catch(() => null))
  if (published) {
    await save(output, path, published)
    return path
  }
  try {
    if (!photo.url.startsWith('https://')) return null
    await save(output, path, await toPublicPhoto(await download(photo.url, signal())))
    return path
  } catch {
    return null
  }
}

/** 허용한 값만 담았는지 마지막으로 확인한다. 문장은 주인이 쓴 글이라 비밀값만 찾는다. */
export function assertPublic(data: GardenData, env: GardenEnv) {
  const text = JSON.stringify(data)
  const secrets = [env.GARDEN_NOTION_TOKEN, env.GARDEN_DATA_SOURCE_ID, env.GARDEN_DATA_SOURCE_ID?.replaceAll('-', '')]
  if (secrets.some((secret) => secret && text.includes(secret))) throw new Error('Private value in garden data')
  for (const { photo } of data.days) {
    if (photo?.url && !PHOTO_PATH.test(photo.url)) throw new Error('Private value in garden data')
  }
}

async function buildFromNotion(options: SnapshotOptions): Promise<GardenData> {
  const today = todayInSeoul()
  const source = (await loadDays(options.env)).filter(({ date }) => date <= today)
  const fetchedAt = new Date().toISOString()
  const deadline = Date.now() + PHOTO_BUDGET_MS
  const days: GardenDay[] = []
  let missing = 0
  // 시간이 모자라면 오래된 사진이 뒤로 밀리도록 최근 날짜부터 만든다
  for (const { date, checks, sentence, photo } of source.reverse()) {
    const url = photo && (await publishPhoto(photo, options, deadline))
    if (photo && !url) missing += 1
    days.unshift({ date, checks, sentence, photo: photo && { url, alt: '그날의 사진' } })
  }
  console.info(`Garden snapshot contains ${days.length} days.`)
  if (missing > 0) console.warn(`${missing} garden photos could not be prepared.`)
  return { fetchedAt, days }
}

/** 마지막으로 공개한 정상 데이터. 공개한 적이 없으면 null */
async function restorePublished({ output, publishedUrl }: SnapshotOptions): Promise<GardenData | null> {
  if (!publishedUrl) return null
  for (let attempt = 0; ; attempt++) {
    try {
      // CDN에 남은 옛 응답을 피한다
      const response = await fetch(`${publishedUrl}/${DATA_FILE}?t=${Date.now()}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data: GardenData = await response.json()
      if (!Array.isArray(data?.days)) return null
      for (const { photo } of data.days) {
        if (!photo?.url || !PHOTO_PATH.test(photo.url)) continue
        const image = await download(publishedUrl + photo.url, AbortSignal.timeout(REQUEST_TIMEOUT_MS)).catch(() => null)
        if (image) await save(output, photo.url, image)
        else photo.url = null
      }
      return { ...data, stale: true }
    } catch {
      // 잠깐의 오류로 마지막 데이터를 잃지 않게 다시 시도한다
      if (attempt === 2) return null
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
  }
}

/** 데이터 파일이 없으면 위젯은 연결되지 않았다고 알린다 */
export async function writeGardenSnapshot(options: SnapshotOptions): Promise<'fresh' | 'stale' | 'none'> {
  const { env, output } = options
  try {
    const data = await buildFromNotion(options)
    assertPublic(data, env)
    await save(output, DATA_FILE, JSON.stringify(data))
    return 'fresh'
  } catch (error) {
    if (error instanceof NotionError) console.error('Could not read the garden database.', error.kind, error.reason, error.status ?? '')
    else console.error('Could not generate the garden snapshot.', error instanceof Error ? error.name : '')
  }

  await rm(join(output, PHOTO_DIR), { recursive: true, force: true })
  const published = await restorePublished(options)
  if (!published) return 'none'
  assertPublic(published, env)
  await save(output, DATA_FILE, JSON.stringify(published))
  return 'stale'
}
