// 하루 루틴 정원 서버 (Cloudflare Worker). 노션 토큰은 여기에만 있다.
//
// GET /garden             위젯 데이터 (lib/garden/types.ts의 GardenData)
// GET /photo/YYYY-MM-DD   그날의 사진. 열 때마다 새 노션 주소로 읽어 만료되지 않는다.
import { todayInSeoul } from '../../lib/calendar/date'
import type { GardenData } from '../../lib/garden/types'
import { loadDays, NotionError, type GardenEnv, type SourceDay } from './notion'

/** 새로고침하면 새 기록이 보이면서도 노션 요청이 몰리지 않을 만큼만 재사용한다 */
const CACHE_MS = 10_000
const PHOTO_TIMEOUT_MS = 20_000

// 요청 사이에 진행 중인 Promise를 나누면 Workers가 막으므로, 끝난 결과만 둔다.
let cached: { until: number; result: SourceDay[] | NotionError } | undefined

async function readDays(env: GardenEnv): Promise<SourceDay[]> {
  if (!cached || cached.until <= Date.now()) {
    let result: SourceDay[] | NotionError
    let keep = CACHE_MS
    try {
      result = await loadDays(env)
    } catch (error) {
      result = error instanceof NotionError ? error : new NotionError('unavailable', 'unexpected')
      // 토큰, ID, 노션의 응답 내용은 로그에도 남기지 않는다
      console.error('[garden] Notion read failed:', result.kind, result.reason, result.status ?? '')
      keep = Math.min((result.retryAfter ?? 5) * 1000, 60_000)
    }
    cached = { until: Date.now() + keep, result }
  }
  if (cached.result instanceof NotionError) throw cached.result
  return cached.result
}

/** 같은 파일이면 같은 값. 노션 주소의 서명은 매번 바뀌므로 뺀다. */
async function photoVersion({ url, hosted }: NonNullable<SourceDay['photo']>): Promise<string> {
  const source = hosted ? url.split('?')[0] : url
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  return [...new Uint8Array(digest).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' }

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...HEADERS, 'Cache-Control': 'no-store', ...headers } })
}

async function gardenResponse(env: GardenEnv, origin: string): Promise<Response> {
  const today = todayInSeoul()
  const days = (await readDays(env)).filter(({ date }) => date <= today)
  const data: GardenData = {
    days: await Promise.all(days.map(async ({ date, checks, sentence, photo }) => ({
      date,
      checks,
      sentence,
      photo: photo && { url: `${origin}/photo/${date}?v=${await photoVersion(photo)}`, alt: '그날의 사진' },
    }))),
  }
  return json(data)
}

async function photoResponse(env: GardenEnv, date: string, version: string | null): Promise<Response> {
  const photo = date <= todayInSeoul() && (await readDays(env)).find((day) => day.date === date)?.photo
  if (!photo) return json({ error: 'not_found' }, 404)
  if (!photo.url.startsWith('https://')) return json({ error: 'photo_unavailable' }, 502)
  const response = await fetch(photo.url, { signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) }).catch(() => null)
  const type = response?.headers.get('Content-Type') ?? ''
  if (!response?.ok || !type.startsWith('image/')) {
    await response?.body?.cancel()
    return json({ error: 'photo_unavailable' }, 502)
  }
  const current = version === await photoVersion(photo)
  return new Response(response.body, {
    headers: {
      ...HEADERS,
      'Content-Type': type,
      // SVG 안의 스크립트가 이 주소에서 실행되지 않게 한다
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': current ? 'public, max-age=86400, immutable' : 'no-store',
    },
  })
}

const worker = {
  async fetch(request: Request, env: GardenEnv): Promise<Response> {
    if (request.method !== 'GET') return json({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
    const url = new URL(request.url)
    try {
      if (url.pathname === '/garden') return await gardenResponse(env, url.origin)
      const photo = /^\/photo\/(\d{4}-\d{2}-\d{2})$/.exec(url.pathname)
      if (photo) return await photoResponse(env, photo[1], url.searchParams.get('v'))
      return json({ error: 'not_found' }, 404)
    } catch (error) {
      // 자세한 원인은 로그의 분류로만 확인하고 밖으로는 알리지 않는다
      if (!(error instanceof NotionError)) return json({ error: 'unavailable' }, 500)
      if (error.kind === 'config') return json({ error: 'misconfigured' }, 500)
      return json({ error: 'unavailable' }, 503, { 'Retry-After': String(Math.ceil(error.retryAfter ?? 5)) })
    }
  },
}

export default worker
