import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { isLocalDate, todayInSeoul } from '@/lib/calendar/date'
import { BUTTERFLIES, GROUND, PLANTS, RAINBOW, SKY } from '@/lib/garden/art'
import { ACTIVITIES, completedOf, FULL_GROWTH, growthScale, indexDays, monthCells, moodOf, newlyGrown, sizeOn } from '@/lib/garden/garden'
import type { GardenData, GardenDay } from '@/lib/garden/types'

const day = (date: string, rest: Partial<GardenDay> = {}): GardenDay => ({ date, checks: [], sentence: null, photo: null, ...rest })
const ALL = ACTIVITIES.map(({ id }) => id)

describe('완료한 활동', () => {
  test('기록이 없는 날은 0개다', () => {
    expect(completedOf(undefined)).toEqual([])
    expect(completedOf(day('2026-12-24'))).toEqual([])
  })

  test('문장과 사진은 내용이 있을 때만 완료로 세고, 정해진 순서로 돌려준다', () => {
    const done = completedOf(day('2026-12-03', { checks: ['rest', 'sleep'], sentence: '한 문장', photo: { url: '/a.png', alt: '' } }))
    expect(done).toEqual(['sleep', 'sentence', 'photo', 'rest'])
    expect(completedOf(day('2026-12-03', { sentence: '  ' }))).toEqual([])
  })

  test('체크가 중복되거나 모르는 값이 와도 10개를 넘지 않는다', () => {
    const checks = ['sleep', 'sleep', 'unknown'] as GardenDay['checks']
    expect(completedOf(day('2026-12-03', { checks }))).toEqual(['sleep'])
  })
})

describe('날짜', () => {
  test('한국 자정에 하루가 바뀐다', () => {
    expect(todayInSeoul(new Date('2026-12-30T14:59:59Z'))).toBe('2026-12-30')
    expect(todayInSeoul(new Date('2026-12-30T15:00:00Z'))).toBe('2026-12-31')
  })

  test('오늘 이후의 기록은 빼고 찾는다', () => {
    const days = indexDays([day('2026-12-30'), day('2026-12-31')], '2026-12-30')
    expect([...days.keys()]).toEqual(['2026-12-30'])
  })

  test('달력은 1일의 요일만큼 비우고 말일까지 채운다', () => {
    const december = monthCells('2026-12')
    expect(december.slice(0, 3)).toEqual([null, null, '2026-12-01'])
    expect(december).toHaveLength(2 + 31)
    expect(monthCells('2028-02').at(-1)).toBe('2028-02-29')
  })
})

describe('성장', () => {
  test('기록이 쌓일수록 커지고 다 자라면 멈춘다', () => {
    const sizes = [0, 1, 10, 30, FULL_GROWTH].map(growthScale)
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
    expect(new Set(sizes).size).toBe(sizes.length)
    expect(growthScale(FULL_GROWTH)).toBe(1)
    expect(growthScale(FULL_GROWTH * 5)).toBe(1)
  })

  test('그날까지의 기록만 세고, 쉬어 간 날이 있어도 작아지지 않는다', () => {
    const days = indexDays([
      day('2026-12-01', { checks: ['exercise'] }),
      day('2026-12-02'),
      day('2026-12-20', { checks: ['exercise', 'reading'] }),
    ], '2026-12-30')
    expect(sizeOn('exercise', '2026-12-01', days)).toBe(growthScale(1))
    expect(sizeOn('exercise', '2026-12-19', days)).toBe(growthScale(1))
    expect(sizeOn('exercise', '2026-12-20', days)).toBe(growthScale(2))
    expect(sizeOn('reading', '2026-12-20', days)).toBe(growthScale(1))
  })

  test('나무가 아닌 요소는 크기가 같다', () => {
    expect(sizeOn('sleep', '2026-12-01', new Map())).toBe(1)
  })
})

test('새로 나타난 활동만 자란다', () => {
  expect(newlyGrown(['sleep', 'rest'], '2026-12-30', null)).toEqual(['sleep', 'rest'])
  expect(newlyGrown(['sleep', 'rest'], '2026-12-30', { date: '2026-12-30', ids: ['sleep'] })).toEqual(['rest'])
  expect(newlyGrown(['sleep'], '2026-12-31', { date: '2026-12-30', ids: ['sleep'] })).toEqual(['sleep'])
})

test('하루 문장은 오늘과 지난날을 구분하고 레퍼런스의 문장을 쓴다', () => {
  expect(moodOf([], true)).not.toBe(moodOf([], false))
  expect(moodOf(['writing', 'hobby', 'rest'], true)).toBe('작은 쉼이 피어난 날.')
  expect(moodOf(['supplement', 'exercise', 'reading', 'study', 'sentence'], true)).toBe('차근차근 자라난 하루.')
  expect(moodOf(ALL.slice(0, 7), true)).toBe('다채롭게 물든 하루.')
  expect(moodOf(ALL, true)).toBe('오늘은 정원이 가득 피어난 날이에요.')
})

test('활동 10개에 그림이 하나씩 있고 파일이 모두 있다', () => {
  expect(PLANTS.map(({ id }) => id).sort()).toEqual([...ALL].sort())
  const files = [SKY.src, GROUND.src, RAINBOW.src, ...BUTTERFLIES.map(({ src }) => src), ...PLANTS.flatMap(({ src }) => src)]
  for (const file of files) expect(existsSync(`public${file}`), file).toBe(true)
})

test('예시 파일은 데이터 형식을 지킨다', () => {
  const data: GardenData = JSON.parse(readFileSync('public/garden-sample.json', 'utf8'))
  expect(data.sample).toBe(true)
  expect(data.days.every(({ date }) => isLocalDate(date))).toBe(true)
  expect(new Set(data.days.map(({ date }) => date)).size).toBe(data.days.length)
  for (const { checks, photo } of data.days) {
    for (const id of checks) expect(ALL).toContain(id)
    if (photo) expect(existsSync(`public${photo.url}`)).toBe(true)
  }
})
