import { describe, expect, it } from 'vitest'
import { DEMO_ENTRIES, DEMO_TODAY } from '@/lib/calendar/fixture'
import { normalizeCalendar } from '@/lib/calendar/normalize'
import { fitShelf } from '@/lib/calendar/image'
import { arrangeShelf, decodeShelf, encodeShelf, moveBook, parseSlots, pickSpineColor, spineInk, toSlots } from '@/lib/calendar/shelf'
import type { DoneEntry, Entry } from '@/lib/calendar/types'

const book = (bookId: string, title = bookId): DoneEntry => ({
  id: `done:${bookId}`, bookId, title, coverUrl: null, pageUrl: null, status: 'done', start: null, end: '2026-01-01',
})
const ids = (books: Entry[]) => books.map(({ bookId }) => bookId)

describe('책장', () => {
  it('다시 읽은 책은 마지막 완독 회차로 한 번만 꽂고, 보고 있는 달과 무관하다', () => {
    const { shelfBooks } = normalizeCalendar(DEMO_ENTRIES, DEMO_TODAY, '2020-01').response
    expect(shelfBooks.map(({ bookId, end }) => [bookId, end])).toEqual([
      ['b', '2026-09-04'], ['c', '2026-09-10'], ['d', '2026-09-10'], ['a', '2026-09-14'], ['e', null], ['f', null],
    ])
  })

  it('다시 읽는 중인 책은 읽는 중으로 한 번만 꽂고, 완독하면 꾸민 자리를 지킨다', () => {
    const reading: Entry = { ...book('a'), id: 'ongoing:a', status: 'ongoing', start: '2026-02-01', end: null }
    const shelfOf = (entries: Entry[]) =>
      normalizeCalendar(entries, '2026-03-01', '2026-03', { independentSessions: true }).response.shelfBooks
    const before = shelfOf([book('a'), book('b'), reading])
    expect(before.map(({ bookId, status }) => [bookId, status])).toEqual([['b', 'done'], ['a', 'ongoing']])

    const slots = toSlots(moveBook(before, 'a', 0))
    const after = shelfOf([book('a'), book('b'), { ...reading, status: 'done', end: '2026-02-20' }])
    expect(arrangeShelf(after, slots).map(({ bookId, status }) => [bookId, status])).toEqual([['a', 'done'], ['b', 'done']])
  })

  it('저장한 순서를 따르고, 새 책은 끝에 꽂고, 없어진 책은 뺀다', () => {
    const slots = [{ id: 'c', title: 'c' }, { id: 'gone', title: 'gone' }, { id: 'a', title: 'a' }]
    expect(ids(arrangeShelf([book('a'), book('b'), book('c')], slots))).toEqual(['c', 'a', 'b'])
  })

  it('책 ID가 모두 바뀌어도 제목으로 순서를 되찾고, ID가 같은 책을 먼저 찾는다', () => {
    const slots = [{ id: 'old-2', title: '둘' }, { id: 'old-1', title: '하나' }]
    expect(ids(arrangeShelf([book('new-1', '하나'), book('new-2', '둘')], slots))).toEqual(['new-2', 'new-1'])
    const same = [{ id: 'gone', title: '같은 제목' }, { id: 'x', title: '같은 제목' }]
    expect(ids(arrangeShelf([book('x', '같은 제목'), book('y', '같은 제목')], same))).toEqual(['y', 'x'])
  })

  it('세워 둔 표지는 책 ID가 바뀌어도 유지한다', () => {
    const [first, second] = arrangeShelf([book('new', '하나'), book('b')], [{ id: 'old', title: '하나', front: true }])
    expect([first.front, second.front]).toEqual([true, undefined])
    expect(parseSlots(JSON.stringify(toSlots([first, second])))).toEqual([
      { id: 'new', title: '하나', front: true }, { id: 'b', title: 'b' },
    ])
  })

  it('주소에 담은 책장 모양을 되살리고, 모르는 책은 건너뛴다', () => {
    const books = [book('aaaaaaaa-1'), book('bbbbbbbb-2')]
    const shelf = [{ ...books[1], front: true }, books[0]]
    expect(encodeShelf(shelf)).toBe('bbbbbbbb*.aaaaaaaa')
    expect(arrangeShelf(books, decodeShelf('zzz.bbbbbbbb*.aaaaaaaa', books))).toEqual(shelf)
    expect(decodeShelf('', books)).toEqual([])
  })

  it('이미지에 모든 책을 순서대로, 적은 권수는 더 크게 넣는다', () => {
    const many = Array.from({ length: 300 }, (_, i) => book(`book-${i}`))
    const big = fitShelf(many, 1194)
    expect(big.rows.flat()).toEqual(many)
    expect(fitShelf(many.slice(0, 5), 1194).scale).toBeGreaterThan(big.scale)
  })

  it('책을 빼낸 뒤의 자리에 꽂는다', () => {
    const books = [book('a'), book('b'), book('c')]
    expect(ids(moveBook(books, 'a', 2))).toEqual(['b', 'c', 'a'])
    expect(ids(moveBook(books, 'c', 0))).toEqual(['c', 'a', 'b'])
    expect(ids(books)).toEqual(['a', 'b', 'c'])
  })

  it('저장값이 깨졌으면 버린다', () => {
    expect(parseSlots('{')).toEqual([])
    expect(parseSlots('{"id":"a"}')).toEqual([])
    expect(parseSlots('[null,{"id":"a"},{"id":"a","title":"A"}]')).toEqual([{ id: 'a', title: 'A' }])
  })

  it('흰 여백이 넓어도 표지의 색을 고르고, 읽히는 글자색을 쓴다', () => {
    const pixels = new Uint8ClampedArray([
      ...Array(6).fill([255, 255, 255, 255]).flat(), ...Array(4).fill([200, 30, 30, 255]).flat(),
    ])
    expect(pickSpineColor(pixels)).toBe('#c81e1e')
    expect(pickSpineColor(new Uint8ClampedArray(4))).toBeNull()
    expect(spineInk('#c81e1e')).toBe('#ffffff')
    expect(spineInk('#f3c6c6')).toBe('#1a1a1a')
  })
})
