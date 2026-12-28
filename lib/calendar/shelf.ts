// 책장 보기의 순서와 책등 모양
import { colorHash, PALETTE } from './colors'
import type { Entry } from './types'

/** 저장한 자리 하나. 책 ID는 노션 토큰을 바꾸면 달라지므로 제목도 함께 남긴다 */
export type ShelfSlot = { id: string; title: string; front?: boolean }
/** front면 책등 대신 앞표지가 보이게 세운다 */
export type ShelfBook = Entry & { front?: boolean }

export function toSlots(books: ShelfBook[]): ShelfSlot[] {
  return books.map(({ bookId, title, front }) => ({ id: bookId, title, ...(front ? { front } : {}) }))
}

export function parseSlots(json: string | null): ShelfSlot[] {
  if (!json) return []
  try {
    const value: unknown = JSON.parse(json)
    if (!Array.isArray(value)) return []
    return value.flatMap((slot): ShelfSlot[] => typeof slot?.id === 'string' && typeof slot?.title === 'string'
      ? [{ id: slot.id, title: slot.title, ...(slot.front === true ? { front: true } : {}) }]
      : [])
  } catch {
    return []
  }
}

/** 저장한 순서대로 꽂고, 저장한 적 없는 책은 원래 순서대로 끝에 꽂는다 */
export function arrangeShelf(books: Entry[], slots: ShelfSlot[]): ShelfBook[] {
  const rest = new Map(books.map((book) => [book.bookId, book]))
  const take = (book: Entry | undefined) => {
    if (book) rest.delete(book.bookId)
    return book
  }
  // ID가 같은 책을 모두 찾은 뒤에 제목으로 찾아야 동명의 다른 책이 자리를 뺏지 않는다
  const byId = slots.map((slot) => take(rest.get(slot.id)))
  const placed = slots.flatMap((slot, index): ShelfBook[] => {
    const book = byId[index] ?? take([...rest.values()].find((item) => item.title === slot.title))
    return book ? [slot.front ? { ...book, front: true } : book] : []
  })
  return [...placed, ...rest.values()]
}

/**
 * 책장 모양을 주소에 담을 짧은 문자열로 바꾼다.
 * 노션 임베드와 새 탭은 저장소가 분리되어 새 탭이 책장 순서를 직접 읽을 수 없다.
 */
export function encodeShelf(shelf: ShelfBook[]): string {
  return shelf.map((book) => `${book.bookId.slice(0, 8)}${book.front ? '*' : ''}`).join('.')
}

export function decodeShelf(text: string, books: Entry[]): ShelfSlot[] {
  return text.split('.').flatMap((part): ShelfSlot[] => {
    const front = part.endsWith('*')
    const key = front ? part.slice(0, -1) : part
    const book = books.find(({ bookId }) => bookId.slice(0, 8) === key)
    return book ? [{ id: book.bookId, title: book.title, ...(front ? { front } : {}) }] : []
  })
}

/** 책을 빼낸 뒤 남은 책들의 index 자리에 꽂는다 */
export function moveBook(books: ShelfBook[], bookId: string, index: number): ShelfBook[] {
  const book = books.find((item) => item.bookId === bookId)
  if (!book) return books
  const others = books.filter((item) => item !== book)
  return others.toSpliced(Math.max(0, index), 0, book)
}

/** 쪽수 데이터가 없어 제목으로 책등 크기를 정한다. 같은 책은 늘 같은 크기다 */
export function spineSize(title: string): { width: number; height: number } {
  const hash = colorHash(title)
  return { width: 28 + (hash % 15), height: 138 + ((hash >>> 8) % 31) }
}

/** RGBA 픽셀에서 가장 많이 쓰인 색을 고른다. 넓은 흰 여백보다 색이 있는 부분을 우선한다 */
export function pickSpineColor(pixels: Uint8ClampedArray): string | null {
  const buckets = new Map<number, { weight: number; count: number; r: number; g: number; b: number }>()
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, a] = pixels.subarray(i, i + 4)
    if (a < 128) continue
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
    const bucket = buckets.get(key) ?? { weight: 0, count: 0, r: 0, g: 0, b: 0 }
    bucket.weight += 1 + (Math.max(r, g, b) - Math.min(r, g, b)) / 64
    bucket.count++
    bucket.r += r
    bucket.g += g
    bucket.b += b
    buckets.set(key, bucket)
  }
  const top = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0]
  if (!top) return null
  return `#${[top.r, top.g, top.b].map((sum) => Math.round(sum / top.count).toString(16).padStart(2, '0')).join('')}`
}

/** 표지에서 책등 색을 뽑는다 */
export function coverSpineColor(cover: ImageBitmap): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = 24
  canvas.height = 36
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(cover, 0, 0, canvas.width, canvas.height)
  return pickSpineColor(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
}

/** 표지 색을 알 수 없는 책의 책등 색 */
export function fallbackSpineColor(title: string): string {
  return PALETTE[colorHash(title) % PALETTE.length]
}

/** 책장에서 차지하는 크기. 앞표지는 2:3 비율이다 */
export function shelfSize(book: ShelfBook): { width: number; height: number } {
  const { width, height } = spineSize(book.title)
  return { width: book.front ? Math.round((height * 2) / 3) : width, height }
}

/** 책등 색(#rrggbb) 위에서 대비가 더 큰 글자색 */
export function spineInk(color: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(color.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#1a1a1a' : '#ffffff'
}
