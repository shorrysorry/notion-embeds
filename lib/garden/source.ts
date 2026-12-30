import type { GardenData } from './types'

/** 배포 경로. GitHub Pages에서는 저장소 이름이 앞에 붙는다. */
const basePath = process.env.NEXT_PUBLIC_CALENDAR_BASE_PATH || ''

/** 정원 데이터를 읽는 주소. 서버를 만들면 이 값만 서버 주소로 바꾼다. */
const GARDEN_DATA_URL = '/garden-sample.json'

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
