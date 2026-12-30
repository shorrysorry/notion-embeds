import type { GardenData } from './types'

/** 배포 경로. GitHub Pages에서는 저장소 이름이 앞에 붙는다. */
const basePath = process.env.NEXT_PUBLIC_CALENDAR_BASE_PATH || ''

/**
 * 정원 데이터 주소. 실제 기록을 읽지 못해도 예시로 바꾸지 않는다.
 * 1. 서버 주소를 정해 빌드하면 그 서버 (garden-worker)
 * 2. GitHub Pages에서는 배포할 때 만든 파일 (scripts/write-garden-data.ts)
 * 3. 로컬에서는 예시 데이터
 */
const GARDEN_DATA_URL = process.env.NEXT_PUBLIC_GARDEN_API_URL
  || (process.env.NEXT_PUBLIC_CALENDAR_PAGES === '1' ? '/garden-data.json' : '/garden-sample.json')

/** 아직 한 번도 기록을 배포하지 못했다 */
export class GardenNotConnectedError extends Error {}

/** 이 사이트 안의 경로(`/…`)에만 배포 경로를 붙인다 */
export function siteUrl(url: string): string {
  return url.startsWith('/') ? `${basePath}${url}` : url
}

export async function fetchGarden(signal: AbortSignal): Promise<GardenData> {
  const response = await fetch(siteUrl(GARDEN_DATA_URL), { signal, cache: 'no-cache' })
  if (response.status === 404) throw new GardenNotConnectedError()
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data: GardenData = await response.json()
  if (!Array.isArray(data?.days)) throw new Error('Invalid garden data')
  return data
}
