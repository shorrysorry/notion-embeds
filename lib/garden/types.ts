// 정원 데이터 형식. 예시 파일과 나중에 만들 서버가 같은 형식을 쓴다.
import type { LocalDate } from '../calendar/types'

/** 노션에서 체크박스로 기록하는 활동 */
export type CheckId = 'sleep' | 'supplement' | 'exercise' | 'reading' | 'writing' | 'study' | 'hobby' | 'rest'

/** 문장과 사진은 체크박스가 없다. 내용이 있으면 완료다. */
export type ActivityId = CheckId | 'sentence' | 'photo'

export type GardenPhoto = {
  /** 절대 주소, 또는 이 사이트 안의 `/`로 시작하는 경로 */
  url: string
  alt: string
}

export type GardenDay = {
  /** 한국 날짜 YYYY-MM-DD. 하루에 한 줄 */
  date: LocalDate
  checks: CheckId[]
  sentence: string | null
  photo: GardenPhoto | null
}

export type GardenData = {
  /** 예시 데이터면 화면에 표시한다 */
  sample?: boolean
  /** 전체 기록. 기록이 없는 날은 생략할 수 있다. 나무의 크기를 여기서 센다. */
  days: GardenDay[]
}
