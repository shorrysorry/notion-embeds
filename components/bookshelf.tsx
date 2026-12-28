'use client'

// 완독한 책과 읽는 중인 책을 책등으로 꽂아 두고 끌어서 순서를 바꾸는 책장
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { colorHash, PALETTE } from '@/lib/calendar/colors'
import { monthOf } from '@/lib/calendar/date'
import { arrangeShelf, moveBook, parseSlots, pickSpineColor, spineInk, spineSize, toSlots, type ShelfBook, type ShelfSlot } from '@/lib/calendar/shelf'
import type { Entry, Month } from '@/lib/calendar/types'
import BookDialog from './book-dialog'
import styles from './bookshelf.module.css'

const STORAGE_KEY = 'reading-calendar-shelf'
/** 마우스는 이만큼 움직이면 끌기로 본다 */
const DRAG_DISTANCE = 5
/** 터치는 스크롤과 구분하려고 이만큼 누르고 있어야 끌기로 본다 */
const LONG_PRESS_MS = 300
/** 끄는 동안 화면 위아래 끝에 이만큼 다가가면 스크롤한다 */
const SCROLL_EDGE = 48

type Drag = { bookId: string; order: ShelfBook[]; left: number; top: number }

function bookLabel(book: Entry): string {
  return book.status === 'ongoing' ? `${book.title} · 읽는 중` : book.title
}

function loadSlots(): ShelfSlot[] {
  try {
    return parseSlots(localStorage.getItem(STORAGE_KEY))
  } catch {
    return []
  }
}

const spineColors = new Map<string, Promise<string | null>>()

/** 표지에서 책등 색을 뽑는다. CORS를 허용하지 않는 표지는 null */
function readSpineColor(url: string): Promise<string | null> {
  let color = spineColors.get(url)
  if (!color) {
    color = (async () => {
      const response = await fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) })
      if (!response.ok) return null
      const bitmap = await createImageBitmap(await response.blob())
      const canvas = document.createElement('canvas')
      canvas.width = 24
      canvas.height = 36
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      return pickSpineColor(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
    })().catch(() => null)
    spineColors.set(url, color)
  }
  return color
}

function useSpineColors(books: Entry[]): ReadonlyMap<string, string> {
  const [colors, setColors] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    let active = true
    for (const { bookId, coverUrl } of books) {
      if (!coverUrl) continue
      void readSpineColor(coverUrl).then((color) => {
        if (active && color) setColors((prev) => (prev.get(bookId) === color ? prev : new Map(prev).set(bookId, color)))
      })
    }
    return () => {
      active = false
    }
  }, [books])
  return colors
}

/** 포인터 위치에 맞는 자리. 끄는 책을 뺀 나머지 책들 사이의 순서다. 바꿀 것이 없으면 null */
function dropIndex(list: HTMLElement, order: ShelfBook[], bookId: string, x: number, y: number): number | null {
  const rects = new Map([...list.children].map((item) => [(item as HTMLElement).dataset.book, item.getBoundingClientRect()]))
  const slots = order.flatMap((book) => {
    const rect = rects.get(book.bookId)
    return rect ? [{ bookId: book.bookId, rect }] : []
  })
  const distance = ({ top, bottom }: DOMRect) => (y < top ? top - y : y > bottom ? y - bottom : 0)
  const nearest = Math.min(...slots.map(({ rect }) => distance(rect)))
  const others = slots.filter((slot) => slot.bookId !== bookId)
  const row = others.filter(({ rect }) => distance(rect) === nearest)
  if (row.length === 0) return null
  const next = row.find(({ rect }) => x < rect.left + rect.width / 2)
  return next ? others.indexOf(next) : others.indexOf(row[row.length - 1]) + 1
}

type BookshelfProps = {
  books: Entry[]
  renderBook: (entry: Entry) => ReactNode
  /** null이면 이번 달 */
  onOpenMonth: (month: Month | null) => void
}

export default function Bookshelf({ books, renderBook, onOpenMonth }: BookshelfProps) {
  // 책장은 데이터를 받은 뒤 브라우저에서만 그려지므로 바로 저장소를 읽을 수 있다
  const [slots, setSlots] = useState(loadSlots)
  const [saveFailed, setSaveFailed] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const colors = useSpineColors(books)

  const listRef = useRef<HTMLUListElement>(null)
  const gestureRef = useRef<AbortController | null>(null)
  const draggingRef = useRef(false)
  const suppressClickRef = useRef(false)

  const shelf = arrangeShelf(books, slots)
  const openIndex = shelf.findIndex((book) => book.bookId === openId)
  const openBook = shelf[openIndex]
  const reordered = shelf.some((book, index) => book.bookId !== books[index].bookId)

  const save = (order: ShelfBook[]) => {
    const next = toSlots(order)
    setSlots(next)
    try {
      // 기본 상태와 같으면 저장값을 남기지 않는다
      if (order.some((book, index) => book.front || book.bookId !== books[index].bookId)) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      else localStorage.removeItem(STORAGE_KEY)
      setSaveFailed(false)
    } catch {
      setSaveFailed(true)
    }
  }

  useEffect(() => {
    const list = listRef.current
    // 끌기가 시작된 뒤에만 스크롤을 막는다. React의 onTouchMove는 passive라 막을 수 없다
    const blockScroll = (event: TouchEvent) => {
      if (draggingRef.current) event.preventDefault()
    }
    list?.addEventListener('touchmove', blockScroll, { passive: false })
    return () => {
      list?.removeEventListener('touchmove', blockScroll)
      gestureRef.current?.abort()
    }
  }, [])

  const startGesture = (event: ReactPointerEvent<HTMLButtonElement>, bookId: string) => {
    if (event.button !== 0 || !event.isPrimary) return
    gestureRef.current?.abort()
    const gesture = new AbortController()
    gestureRef.current = gesture
    const { signal } = gesture
    const { pointerId, pointerType, clientX: startX, clientY: startY } = event
    const box = event.currentTarget.getBoundingClientRect()
    let x = startX
    let y = startY
    let order = shelf
    let frame = 0

    const update = () => {
      const list = listRef.current
      const index = list && dropIndex(list, order, bookId, x, y)
      if (index !== null) order = moveBook(order, bookId, index)
      setDrag({ bookId, order, left: box.left + x - startX, top: box.top + y - startY })
    }
    const scrollAtEdge = () => {
      const step = y < SCROLL_EDGE ? -8 : y > window.innerHeight - SCROLL_EDGE ? 8 : 0
      if (step !== 0) {
        const before = window.scrollY
        window.scrollBy(0, step)
        if (window.scrollY !== before) update()
      }
      frame = requestAnimationFrame(scrollAtEdge)
    }
    const begin = () => {
      draggingRef.current = true
      update()
      frame = requestAnimationFrame(scrollAtEdge)
    }
    const timer = pointerType === 'mouse' ? undefined : setTimeout(begin, LONG_PRESS_MS)

    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      draggingRef.current = false
      setDrag(null)
    })
    window.addEventListener('pointermove', (move) => {
      if (move.pointerId !== pointerId) return
      x = move.clientX
      y = move.clientY
      if (draggingRef.current) update()
      else if (Math.hypot(x - startX, y - startY) > DRAG_DISTANCE) {
        if (pointerType === 'mouse') begin()
        // 길게 누르기 전에 움직이면 스크롤이다
        else gesture.abort()
      }
    }, { signal })
    window.addEventListener('pointerup', (up) => {
      if (up.pointerId !== pointerId) return
      if (draggingRef.current) {
        // 놓은 자리에서 이어지는 click이 책을 열지 않게 한다
        suppressClickRef.current = true
        setTimeout(() => {
          suppressClickRef.current = false
        }, 0)
        if (order.some((book, index) => book !== shelf[index])) save(order)
      }
      gesture.abort()
    }, { signal })
    window.addEventListener('pointercancel', (cancel) => {
      if (cancel.pointerId === pointerId) gesture.abort()
    }, { signal })
    window.addEventListener('keydown', (key) => {
      if (key.key === 'Escape') gesture.abort()
    }, { signal })
  }

  const spineClass = (book: ShelfBook, extra: string) => [styles.spine, book.front && styles.front, extra].filter(Boolean).join(' ')
  const spineStyle = (book: ShelfBook): CSSProperties => {
    const color = colors.get(book.bookId) ?? PALETTE[colorHash(book.title) % PALETTE.length]
    const { width, height } = spineSize(book.title)
    return { width: book.front ? Math.round((height * 2) / 3) : width, height, background: color, color: spineInk(color) }
  }
  const renderFace = (book: ShelfBook) => (
    <>
      <span>{book.title}</span>
      {/* 표지를 불러오지 못하면 아래에 깔린 제목이 보인다 */}
      {book.front && book.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- 달력 표지와 같은 주소를 그대로 쓴다
        <img src={book.coverUrl} alt="" draggable={false} referrerPolicy="no-referrer" />
      ) : null}
      {book.status === 'ongoing' ? <i className={styles.bookmark} aria-hidden="true" /> : null}
    </>
  )
  const position = drag && new Map(drag.order.map((book, index) => [book.bookId, index]))
  const dragged = drag && shelf.find((book) => book.bookId === drag.bookId)

  if (books.length === 0) return <p className={styles.empty}>책장에 꽂을 책이 없어요.</p>

  return (
    <div>
      <ul ref={listRef} className={styles.shelf} role="list" aria-label="책장">
        {shelf.map((book) => (
          // 끄는 동안에는 DOM을 옮기지 않고 order로만 자리를 바꿔 터치가 끊기지 않게 한다
          <li key={book.bookId} data-book={book.bookId} style={position ? { order: position.get(book.bookId) } : undefined}>
            <button
              type="button"
              className={spineClass(book, book.bookId === drag?.bookId ? styles.vacant : '')}
              style={spineStyle(book)}
              title={bookLabel(book)}
              aria-label={bookLabel(book)}
              aria-haspopup="dialog"
              onPointerDown={(event) => startGesture(event, book.bookId)}
              onContextMenu={(event) => {
                // 터치로 길게 누를 때 뜨는 메뉴가 끌기를 끊지 않게 한다
                if (gestureRef.current && !gestureRef.current.signal.aborted) event.preventDefault()
              }}
              onClick={() => {
                if (!suppressClickRef.current) setOpenId(book.bookId)
              }}
            >
              {renderFace(book)}
            </button>
          </li>
        ))}
      </ul>

      <div className={styles.help}>
        <p>끌어서 옮기고, 눌러서 표지를 보거나 세워요. 터치 화면에서는 길게 누른 뒤 끌어요.</p>
        {reordered ? (
          <button type="button" onClick={() => save(books.map((book) => shelf.find((item) => item.bookId === book.bookId) ?? book))}>완독 순서로 되돌리기</button>
        ) : null}
      </div>
      {saveFailed ? <p role="alert" className={styles.help}>이 브라우저에서는 책장을 저장할 수 없어요. 새로고침하면 되돌아가요.</p> : null}

      {drag && dragged ? createPortal(
        <div
          className={spineClass(dragged, styles.lifted)}
          style={{ ...spineStyle(dragged), left: drag.left, top: drag.top }}
          aria-hidden="true"
        >
          {renderFace(dragged)}
        </div>,
        document.body,
      ) : null}

      {openBook ? (
        <BookDialog title={openBook.title} onClose={() => setOpenId(null)}>
          <div className={styles.detail}>
            {renderBook(openBook)}
            <div className={styles.detailActions}>
              <p>
                {openBook.status === 'done' ? `${openBook.end.replaceAll('-', '. ')} 완독`
                  : openBook.start ? `읽는 중 · ${openBook.start.replaceAll('-', '. ')} 시작` : '읽는 중'}
              </p>
              <p aria-live="polite">{shelf.length}권 중 {openIndex + 1}번째 자리</p>
              <div className={styles.moveButtons}>
                <button type="button" disabled={openIndex === 0} onClick={() => save(moveBook(shelf, openBook.bookId, openIndex - 1))}>
                  ← 왼쪽으로
                </button>
                <button type="button" disabled={openIndex === shelf.length - 1} onClick={() => save(moveBook(shelf, openBook.bookId, openIndex + 1))}>
                  오른쪽으로 →
                </button>
              </div>
              <button
                type="button"
                onClick={() => save(shelf.map((book) => (book === openBook ? { ...book, front: !book.front } : book)))}
              >
                {openBook.front ? '책등으로 꽂기' : '표지가 보이게 세우기'}
              </button>
              <button type="button" onClick={() => onOpenMonth(openBook.status === 'done' ? monthOf(openBook.end) : null)}>달력에서 보기</button>
            </div>
          </div>
        </BookDialog>
      ) : null}
    </div>
  )
}
