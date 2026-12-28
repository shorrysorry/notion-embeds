// 월간 달력, 연도별 표지 모음, 책장을 인스타그램 피드(4:5)나 스토리(9:16) 크기 PNG로 그린다.
// 화면을 캡처하지 않고 같은 데이터로 다시 그려 세로 비율에 맞춘다.
import { PALETTE } from './colors'
import { STACK_LIMIT, type MonthLayout } from './layout'
import { coverSpineColor, fallbackSpineColor, shelfSize, spineInk, type ShelfBook } from './shelf'
import type { DoneEntry, Entry } from './types'

export type ImageFormat = 'feed' | 'story'

const IMAGE_WIDTH = 1080
/** inset은 내용을 두지 않는 위아래 여백. 스토리는 이 영역에 프로필과 답장 칸이 겹친다 */
const FORMATS: Record<ImageFormat, { height: number; inset: number }> = {
  feed: { height: 1350, inset: 0 },
  story: { height: 1920, inset: 250 },
}

/** 여백을 뺀, 내용을 그리는 높이 */
function contentHeightOf(format: ImageFormat): number {
  return FORMATS[format].height - FORMATS[format].inset * 2
}

// 달력을 꽉 채우되, 3:4 프로필 격자가 좌우를 34px씩 잘라도 내용은 남긴다
const MARGIN = 36
const TITLE_BASELINE = 84
const WEEKDAY_BASELINE = 138
const GRID_TOP = 154
const COLUMN = (IMAGE_WIDTH - MARGIN * 2) / 7
const DAY_HEIGHT = 40
const BAR_HEIGHT = 28
const BAR_STEP = 33
/** 겹쳐 쌓은 뒤 표지가 앞 표지 밖으로 나오는 폭 */
const STACK_PEEK = { two: 22, more: 15 }

const YEAR_TOP = 120
const YEAR_GAP = 20
const YEAR_CAPTION = 36
/** 한두 권뿐인 해에 표지가 지나치게 커지지 않게 한다 */
const YEAR_MAX_COVER = 480

/** 화면 책장과 같은 비율. 한 줄의 높이, 선반 두께, 줄 사이, 책 사이 (px) */
const SHELF = { row: 170, plank: 10, gap: 22, space: 2, side: 10 }
/** 책이 몇 권뿐일 때 지나치게 커지지 않게 한다 */
const SHELF_MAX_SCALE = 3

type ImageLabels = { title: string; weekdays: string[] }

type Brush = {
  ctx: CanvasRenderingContext2D
  color: (name: string) => string
  font: (size: number, weight: number) => string
  covers: Map<string, ImageBitmap>
}

/** 배경, 제목, 권수까지 그린 캔버스를 준비한다. 권수가 비어 있으면 쓰지 않는다 */
async function createBrush(format: ImageFormat, title: string, count: string, entries: Entry[]): Promise<Brush> {
  const canvas = document.createElement('canvas')
  canvas.width = IMAGE_WIDTH
  canvas.height = FORMATS[format].height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')

  const theme = getComputedStyle(document.documentElement)
  const color = (name: string) => theme.getPropertyValue(`--${name}`).trim()
  const { fontFamily } = getComputedStyle(document.body)
  const font = (size: number, weight: number) => `${weight} ${size}px ${fontFamily}`

  const [covers] = await Promise.all([
    loadCovers(entries),
    document.fonts.load(font(24, 500), title),
  ])

  ctx.fillStyle = color('background')
  ctx.fillRect(0, 0, IMAGE_WIDTH, canvas.height)
  ctx.translate(0, FORMATS[format].inset)

  ctx.fillStyle = color('foreground')
  ctx.font = font(52, 700)
  ctx.fillText(title, MARGIN, TITLE_BASELINE)

  if (count) {
    ctx.fillStyle = color('muted')
    ctx.font = font(32, 600)
    ctx.textAlign = 'right'
    ctx.fillText(count, IMAGE_WIDTH - MARGIN, TITLE_BASELINE)
    ctx.textAlign = 'left'
  }

  return { ctx, color, font, covers }
}

function toPng({ ctx, covers }: Brush): Promise<Blob> {
  covers.forEach((cover) => cover.close())
  return new Promise((resolve, reject) => {
    ctx.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the image'))), 'image/png')
  })
}

export async function renderMonthImage(layout: MonthLayout, labels: ImageLabels, format: ImageFormat): Promise<Blob> {
  const gridBottom = contentHeightOf(format) - 36
  const days = [...layout.coversByDate.values()]
  const count = days.reduce((sum, list) => sum + list.length, 0)
  const brush = await createBrush(format, labels.title, count > 0 ? `${count}권 완독` : '', days.flatMap((list) => list.slice(0, STACK_LIMIT)))
  const { ctx, color, font } = brush
  /** 일요일 0 ~ 토요일 6 */
  const dayColor = (col: number) => color(col === 0 ? 'sunday' : col === 6 ? 'saturday' : 'muted')

  ctx.font = font(24, 500)
  ctx.textAlign = 'center'
  labels.weekdays.forEach((day, col) => {
    ctx.fillStyle = dayColor(col)
    ctx.fillText(day, MARGIN + COLUMN * (col + 0.5), WEEKDAY_BASELINE)
  })

  const rowHeight = (gridBottom - GRID_TOP) / layout.weeks.length
  layout.weeks.forEach((week, row) => {
    const top = GRID_TOP + rowHeight * row
    const contentTop = top + DAY_HEIGHT
    const contentHeight = rowHeight - DAY_HEIGHT - 8

    ctx.fillStyle = color('line')
    ctx.fillRect(MARGIN, top, IMAGE_WIDTH - MARGIN * 2, 2)

    ctx.font = font(24, 500)
    ctx.textAlign = 'right'
    week.days.forEach((date, col) => {
      if (!date) return
      ctx.fillStyle = dayColor(col)
      ctx.fillText(String(Number(date.slice(8))), MARGIN + COLUMN * (col + 1) - 6, top + 30)
    })

    ctx.font = font(20, 500)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    for (const segment of week.segments) {
      const y = contentTop + segment.lane * BAR_STEP
      if (y + BAR_HEIGHT > contentTop + contentHeight) continue
      const x = MARGIN + COLUMN * segment.startCol + 2
      const width = COLUMN * (segment.endCol - segment.startCol + 1) - 4
      ctx.fillStyle = PALETTE[segment.colorIndex]
      ctx.beginPath()
      ctx.roundRect(x, y, width, BAR_HEIGHT, 7)
      ctx.fill()
      ctx.fillStyle = '#3a3a3a'
      ctx.fillText(ellipsize(ctx, segment.title, width - 16), x + 8, y + BAR_HEIGHT / 2 + 1)
    }

    week.days.forEach((date, col) => {
      const dayCovers = date ? layout.coversByDate.get(date) : undefined
      if (!dayCovers) return
      const stack = dayCovers.slice(0, STACK_LIMIT)
      const step = stack.length > 2 ? STACK_PEEK.more : STACK_PEEK.two
      const peek = step * (stack.length - 1)
      const width = Math.min(COLUMN - 4 - peek, contentHeight / 1.5)
      const frontRight = MARGIN + COLUMN * (col + 1) - 2 - peek
      // 뒤 표지부터 그려 먼저 등록한 책이 맨 앞에 온다
      for (let depth = stack.length - 1; depth >= 0; depth--) {
        const layerWidth = width * (1 - 0.05 * depth)
        const x = frontRight + step * depth - layerWidth
        const y = contentTop + ((width - layerWidth) * 1.5) / 2
        drawCover(brush, x, y, layerWidth, stack[depth], stack.length > 1)
      }
      if (dayCovers.length >= STACK_LIMIT) {
        const text = `+${dayCovers.length - 1}`
        drawPill(brush, text, frontRight - 6 - pillWidth(brush, text, 34), contentTop + width * 1.5 - 40, 34)
      }
    })
    ctx.textBaseline = 'alphabetic'
  })

  ctx.fillStyle = color('line')
  ctx.fillRect(MARGIN, gridBottom, IMAGE_WIDTH - MARGIN * 2, 2)

  return toPng(brush)
}

/** 한 해에 완독한 책의 표지를 가능한 한 크게 채워 그린다 */
export async function renderYearImage(books: DoneEntry[], title: string, format: ImageFormat): Promise<Blob> {
  const brush = await createBrush(format, title, `${books.length}권 완독`, books)
  const { ctx, color, font } = brush
  const yearHeight = contentHeightOf(format) - MARGIN - YEAR_TOP
  const { columns, width } = fitYearGrid(books.length, yearHeight)
  const cellHeight = width * 1.5 + YEAR_CAPTION
  const rows = Math.ceil(books.length / columns)
  const top = YEAR_TOP + (yearHeight - rows * cellHeight - (rows - 1) * YEAR_GAP) / 2

  books.forEach((entry, i) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, books.length - row * columns)
    const left = (IMAGE_WIDTH - inRow * width - (inRow - 1) * YEAR_GAP) / 2
    const x = left + (i % columns) * (width + YEAR_GAP)
    const y = top + row * (cellHeight + YEAR_GAP)
    ctx.textBaseline = 'middle'
    drawCover(brush, x, y, width, entry, false)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    ctx.fillStyle = color('muted')
    ctx.font = font(22, 500)
    ctx.fillText(`${Number(entry.end.slice(5, 7))}월`, x + width / 2, y + width * 1.5 + 28)
  })

  return toPng(brush)
}

/** 표지가 가장 커지는 열 수와 표지 너비 */
export function fitYearGrid(count: number, height: number): { columns: number; width: number } {
  let best = { columns: 1, width: 0 }
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns)
    const byWidth = (IMAGE_WIDTH - MARGIN * 2 - YEAR_GAP * (columns - 1)) / columns
    const byHeight = ((height - YEAR_GAP * (rows - 1)) / rows - YEAR_CAPTION) / 1.5
    const width = Math.min(byWidth, byHeight, YEAR_MAX_COVER)
    if (width > best.width) best = { columns, width }
  }
  return best
}

/** 책장을 화면과 같은 순서와 모양으로, 가능한 한 크게 그린다 */
export async function renderShelfImage(books: ShelfBook[], format: ImageFormat): Promise<Blob> {
  const brush = await createBrush(format, '책장', `${books.length}권`, books)
  const { ctx, color } = brush
  const height = contentHeightOf(format) - MARGIN - YEAR_TOP
  const { scale, rows } = fitShelf(books, height)
  const pitch = (SHELF.row + SHELF.plank + SHELF.gap) * scale
  const top = YEAR_TOP + (height - (rows.length * pitch - SHELF.gap * scale)) / 2

  rows.forEach((row, index) => {
    const floor = top + index * pitch + SHELF.row * scale
    ctx.fillStyle = color('wood')
    ctx.fillRect(MARGIN, floor, IMAGE_WIDTH - MARGIN * 2, SHELF.plank * scale)
    ctx.fillStyle = color('wood-edge')
    ctx.fillRect(MARGIN, floor + (SHELF.plank - 3) * scale, IMAGE_WIDTH - MARGIN * 2, 3 * scale)
    let x = MARGIN + SHELF.side * scale
    for (const book of row) {
      drawShelfBook(brush, book, x, floor, scale)
      x += (shelfSize(book).width + SHELF.space) * scale
    }
  })
  return toPng(brush)
}

/** 모든 책이 들어가는 가장 큰 배율과 줄 나눔 */
export function fitShelf(books: ShelfBook[], height: number): { scale: number; rows: ShelfBook[][] } {
  for (let scale = SHELF_MAX_SCALE; ; scale *= 0.98) {
    const limit = (IMAGE_WIDTH - MARGIN * 2) / scale - SHELF.side * 2
    const rows: ShelfBook[][] = []
    let used = Infinity
    for (const book of books) {
      const { width } = shelfSize(book)
      if (used + SHELF.space + width > limit) {
        rows.push([])
        used = -SHELF.space
      }
      rows[rows.length - 1].push(book)
      used += SHELF.space + width
    }
    const needed = rows.length * (SHELF.row + SHELF.plank + SHELF.gap) - SHELF.gap
    if (needed * scale <= height) return { scale, rows }
  }
}

function drawShelfBook(brush: Brush, book: ShelfBook, x: number, floor: number, scale: number) {
  const { ctx, color, font, covers } = brush
  const size = shelfSize(book)
  const width = size.width * scale
  const height = size.height * scale
  const y = floor - height
  ctx.save()
  ctx.textBaseline = 'middle'
  if (book.front) drawCover(brush, x, y, width, { id: book.id, title: book.title }, false)
  else {
    const cover = covers.get(book.id)
    const background = (cover && coverSpineColor(cover)) ?? fallbackSpineColor(book.title)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, [3 * scale, 3 * scale, scale, scale])
    ctx.fillStyle = background
    ctx.fill()
    ctx.clip()
    const shade = ctx.createLinearGradient(x, 0, x + width, 0)
    shade.addColorStop(0, 'rgb(255 255 255 / 35%)')
    shade.addColorStop(0.18, 'rgb(255 255 255 / 0%)')
    shade.addColorStop(0.82, 'rgb(0 0 0 / 0%)')
    shade.addColorStop(1, 'rgb(0 0 0 / 25%)')
    ctx.fillStyle = shade
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = color('cover-edge')
    ctx.lineWidth = 2 * scale
    ctx.stroke()
    ctx.fillStyle = spineInk(background)
    ctx.globalAlpha = 0.45
    for (const line of [8, 10, size.height - 11, size.height - 9]) ctx.fillRect(x, y + line * scale, width, scale)
    ctx.globalAlpha = 1
    ctx.font = font(12 * scale, 600)
    drawVertical(ctx, book.title, x + width / 2, y + height / 2, height - 32 * scale, 12 * scale)
    ctx.restore()
  }
  if (book.status === 'ongoing') {
    const right = x + width - 4 * scale
    const left = right - 8 * scale
    const top = y - 7 * scale
    ctx.fillStyle = '#d8373f'
    ctx.beginPath()
    ctx.moveTo(left, top)
    ctx.lineTo(right, top)
    ctx.lineTo(right, top + 34 * scale)
    ctx.lineTo((left + right) / 2, top + 29 * scale)
    ctx.lineTo(left, top + 34 * scale)
    ctx.fill()
  }
  ctx.restore()
}

/** 세로쓰기. 한글·한자·가나는 세워 쓰고 숫자와 영문은 눕혀 쓴다. 넘치면 말줄임한다 */
function drawVertical(ctx: CanvasRenderingContext2D, text: string, x: number, centerY: number, height: number, fontSize: number) {
  const isUpright = (char: string) => /[\u1100-\u11ff\u3040-\u30ff\u3130-\u318f\u4e00-\u9fff\uac00-\ud7a3]/.test(char)
  // 세워 쓴 글자는 너비가 아니라 글자 크기만큼 자리를 차지한다
  const advance = (char: string) => (isUpright(char) ? fontSize : ctx.measureText(char).width)
  const lengthOf = (chars: string[]) => chars.reduce((sum, char) => sum + advance(char), 0)

  let chars = [...text]
  if (lengthOf(chars) > height) {
    while (chars.length > 0 && lengthOf([...chars, '…']) > height) chars.pop()
    chars = [...chars.join('').trimEnd(), '…']
  }
  let y = centerY - lengthOf(chars) / 2
  ctx.textAlign = 'center'
  for (const char of chars) {
    const size = advance(char)
    ctx.save()
    ctx.translate(x, y + size / 2)
    if (!isUpright(char)) ctx.rotate(Math.PI / 2)
    ctx.fillText(char, 0, 0)
    ctx.restore()
    y += size
  }
}

/** 왼쪽 위를 기준으로 알약 모양 표시를 그린다 */
function drawPill({ ctx, font }: Pick<Brush, 'ctx' | 'font'>, text: string, left: number, top: number, height: number) {
  const width = pillWidth({ ctx, font }, text, height)
  ctx.save()
  ctx.font = font(height * 0.65, 700)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#2b2b2b'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.roundRect(left, top, width, height, height / 2)
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, left + width / 2, top + height / 2 + 1)
  ctx.restore()
}

function pillWidth({ ctx, font }: Pick<Brush, 'ctx' | 'font'>, text: string, height: number): number {
  ctx.save()
  ctx.font = font(height * 0.65, 700)
  const { width } = ctx.measureText(text)
  ctx.restore()
  return width + height * 0.6
}

function drawCover({ ctx, color, font, covers }: Brush, x: number, y: number, width: number, entry: Pick<DoneEntry, 'id' | 'title' | 'readNumber'>, outlined: boolean) {
  const height = width * 1.5
  if (outlined) {
    // 겹친 표지끼리 구분되게 배경색 테두리를 두른다
    ctx.fillStyle = color('background')
    ctx.beginPath()
    ctx.roundRect(x - 2, y - 2, width + 4, height + 4, 8)
    ctx.fill()
  }
  const cover = covers.get(entry.id)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, 6)
  ctx.fillStyle = color('surface')
  ctx.fill()
  ctx.clip()
  if (cover) {
    // object-fit: cover
    const scale = Math.max(width / cover.width, height / cover.height)
    const w = cover.width * scale
    const h = cover.height * scale
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(cover, x + (width - w) / 2, y + (height - h) / 2, w, h)
    // 바깥 절반은 clip에 잘려 2px로 보인다
    ctx.strokeStyle = color('cover-edge')
    ctx.lineWidth = 4
    ctx.stroke()
  } else {
    ctx.strokeStyle = color('line')
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = color('foreground')
    ctx.font = font(16, 500)
    ctx.textAlign = 'center'
    const lines = wrap(ctx, entry.title, width - 12, 4)
    lines.forEach((line, i) => {
      ctx.fillText(line, x + width / 2, y + height / 2 + (i - (lines.length - 1) / 2) * 20)
    })
  }
  ctx.restore()
  if (entry.readNumber) {
    const size = Math.min(36, Math.max(26, width * 0.16))
    drawPill({ ctx, font }, `${entry.readNumber}번째`, x + 6, y + 6, size)
  }
}

/** 불러오지 못한 표지는 빼고 돌려준다. 그 자리에는 책 제목을 그린다. */
async function loadCovers(entries: Entry[]): Promise<Map<string, ImageBitmap>> {
  const covers = new Map<string, ImageBitmap>()
  await Promise.all(entries.map(async ({ id, coverUrl }) => {
    if (!coverUrl) return
    try {
      // 화면의 <img>가 CORS 없이 받아 둔 캐시를 쓰면 canvas에 그릴 수 없어 새로 받는다
      const response = await fetch(coverUrl, {
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(8000),
      })
      if (response.ok) covers.set(id, await createImageBitmap(await response.blob()))
    } catch {
      // CORS를 허용하지 않는 표지 등은 제목으로 대체한다
    }
  }))
  return covers
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  const chars = [...text]
  while (chars.length > 0 && ctx.measureText(`${chars.join('')}…`).width > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number): string[] {
  const lines: string[] = []
  let rest = [...text]
  while (rest.length > 0 && lines.length < maxLines - 1) {
    let count = 1
    while (count < rest.length && ctx.measureText(rest.slice(0, count + 1).join('')).width <= width) count++
    lines.push(rest.slice(0, count).join('').trim())
    rest = rest.slice(count)
  }
  if (rest.length > 0) lines.push(ellipsize(ctx, rest.join('').trim(), width))
  return lines
}
