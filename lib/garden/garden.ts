// 정원 계산. 화면과 떨어진 순수 함수만 둔다.
import { firstDayOfMonth, lastDayOfMonth, toDayNumber, fromDayNumber, weekdayIndex } from '../calendar/date'
import type { LocalDate, Month } from '../calendar/types'
import type { ActivityId, GardenDay } from './types'

export const ACTIVITIES: { id: ActivityId; label: string }[] = [
  { id: 'sleep', label: '숙면' },
  { id: 'supplement', label: '영양제' },
  { id: 'exercise', label: '운동' },
  { id: 'reading', label: '독서' },
  { id: 'writing', label: '글쓰기' },
  { id: 'study', label: '공부' },
  { id: 'sentence', label: '하루 한 문장' },
  { id: 'photo', label: '하루 한 사진' },
  { id: 'hobby', label: '취미' },
  { id: 'rest', label: '멍때리기·명상' },
]

/** 기록이 쌓일수록 커지는 나무 */
const GROWING: readonly ActivityId[] = ['exercise', 'reading', 'study']
const SMALLEST = 0.55
/** 이만큼 기록하면 다 자란 크기가 된다 */
export const FULL_GROWTH = 60

/** 날짜로 찾는다. 오늘 이후의 기록은 아직 보여 주지 않는다. */
export function indexDays(days: GardenDay[], today: LocalDate): Map<LocalDate, GardenDay> {
  return new Map(days.filter((day) => day.date <= today).map((day) => [day.date, day]))
}

/** 완료한 활동. 순서는 ACTIVITIES를 따른다. */
export function completedOf(day: GardenDay | undefined): ActivityId[] {
  if (!day) return []
  return ACTIVITIES.map(({ id }) => id).filter((id) => {
    if (id === 'sentence') return Boolean(day.sentence?.trim())
    if (id === 'photo') return Boolean(day.photo?.url)
    return day.checks.includes(id)
  })
}

/** 기록 수에 따른 크기(0~1). 처음에 빨리 자라고 갈수록 천천히 자란다. */
export function growthScale(count: number): number {
  return SMALLEST + (1 - SMALLEST) * Math.sqrt(Math.min(count, FULL_GROWTH) / FULL_GROWTH)
}

/** 그날까지 쌓인 기록으로 정한 그림 크기. 나무가 아니면 항상 1이다. */
export function sizeOn(id: ActivityId, date: LocalDate, days: ReadonlyMap<LocalDate, GardenDay>): number {
  if (!GROWING.includes(id)) return 1
  let count = 0
  for (const day of days.values()) if (day.date <= date && completedOf(day).includes(id)) count += 1
  return growthScale(count)
}

/** 하루를 표현하는 한 문장 */
export function moodOf(done: readonly ActivityId[], isToday: boolean): string {
  const has = (id: ActivityId) => done.includes(id)
  if (done.length === 0) return isToday ? '고요한 풀밭에서 시작하는 하루예요.' : '고요한 풀밭으로 쉬어 간 날.'
  if (done.length === ACTIVITIES.length) return isToday ? '오늘은 정원이 가득 피어난 날이에요.' : '정원이 가득 피어난 날.'
  if (done.length >= 7) return '다채롭게 물든 하루.'
  if (GROWING.filter(has).length >= 2) return '차근차근 자라난 하루.'
  if (has('rest')) return '작은 쉼이 피어난 날.'
  if (has('sentence') || has('photo')) return '마음에 담아 둔 순간이 있는 날.'
  if (GROWING.some(has)) return '든든한 나무가 선 하루.'
  return '꽃이 산뜻하게 피어난 하루.'
}

export type SeenGarden = { date: LocalDate; ids: ActivityId[] }

/** 지난번에 본 뒤 새로 나타난 활동. 오늘을 처음 보면 모두 새것이다. */
export function newlyGrown(done: readonly ActivityId[], today: LocalDate, seen: SeenGarden | null): ActivityId[] {
  return done.filter((id) => seen?.date !== today || !seen.ids.includes(id))
}

/** 달력 칸. 첫 주의 빈칸은 null이다. */
export function monthCells(month: Month): (LocalDate | null)[] {
  const first = firstDayOfMonth(month)
  const start = toDayNumber(first)
  const length = toDayNumber(lastDayOfMonth(month)) - start + 1
  return [...Array<null>(weekdayIndex(first)).fill(null), ...Array.from({ length }, (_, i) => fromDayNumber(start + i))]
}
