import type { GardenData } from './types'

/** 배포 경로. GitHub Pages에서는 저장소 이름이 앞에 붙는다. */
const basePath = process.env.NEXT_PUBLIC_CALENDAR_BASE_PATH || ''

/** 빌드할 때 서버 주소를 정하면 실제 기록을, 없으면 예시 데이터를 읽는다. 서버가 실패해도 예시로 바꾸지 않는다. */
const GARDEN_DATA_URL = process.env.NEXT_PUBLIC_GARDEN_API_URL || '/garden-sample.json'

/** 이 사이트 안의 경로(`/…`)에만 배포 경로를 붙인다 */
export function siteUrl(url: string): string {
  return url.startsWith('/') ? `${basePath}${url}` : url
}

export async function fetchGarden(signal: AbortSignal): Promise<GardenData> {
  const response = await fetch(siteUrl(GARDEN_DATA_URL), { signal, cache: 'no-cache' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const data: GardenData = await response.json()
  if (!Array.isArray(data?.days)) throw new Error('Invalid garden data')
  return data
}
