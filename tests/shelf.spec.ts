import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

// 책장 보기. 데모 데이터의 완독 순서는 바다의 기록, 오래된 지도, 저녁의 이름, 가을 편지이고, 읽는 중인 책이 뒤에 온다.
const READING = ['작은 창문', '낮은 목소리']
const DEFAULT = ['바다의 기록', '오래된 지도', '저녁의 이름', '가을 편지', ...READING]

const spine = (page: Page, name: string) => page.getByRole('list', { name: '책장' }).getByRole('button', { name })
const titles = (page: Page) => page.getByRole('list', { name: '책장' }).getByRole('button')

async function openShelf(page: Page) {
  await page.goto('/widget?view=shelf')
  await expect(page.getByRole('heading', { level: 2, name: '책장 · 6권' })).toBeVisible()
}

async function centerOf(page: Page, name: string) {
  const box = await spine(page, name).boundingBox()
  if (!box) throw new Error(`${name} is not visible`)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function dragBefore(page: Page, name: string, target: string) {
  const from = await centerOf(page, name)
  const to = await centerOf(page, target)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x - 5, to.y, { steps: 8 })
}

test('달력에서 책장을 열고 돌아온다', async ({ page }) => {
  await page.goto('/widget?month=2026-09')
  await page.getByRole('button', { name: '책장' }).click()
  await expect(page).toHaveURL(/\?month=2026-09&view=shelf$/)
  await expect(titles(page)).toHaveText(DEFAULT)
  await page.getByRole('button', { name: '월별' }).click()
  await expect(page.getByRole('heading', { level: 2, name: '2026년 9월' })).toBeVisible()
})

test('책을 끌어 옮기면 새로고침해도 순서가 유지되고 되돌릴 수 있다', async ({ page }) => {
  await openShelf(page)
  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.mouse.up()
  const moved = ['가을 편지', '바다의 기록', '오래된 지도', '저녁의 이름', ...READING]
  await expect(titles(page)).toHaveText(moved)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(titles(page)).toHaveText(moved)

  await page.getByRole('button', { name: '완독 순서로 되돌리기' }).click()
  await expect(titles(page)).toHaveText(DEFAULT)
  await page.reload()
  await expect(titles(page)).toHaveText(DEFAULT)
})

test('끄는 중에 Escape를 누르면 원래 자리로 돌아간다', async ({ page }) => {
  await openShelf(page)
  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(titles(page)).toHaveText(DEFAULT)
  await expect(page.getByRole('button', { name: '완독 순서로 되돌리기' })).toHaveCount(0)
})

test('키보드만으로 책을 열어 옮기고 달력으로 간다', async ({ page }) => {
  await openShelf(page)
  await spine(page, '바다의 기록').press('Enter')
  const dialog = page.getByRole('dialog', { name: '바다의 기록' })
  await expect(dialog.getByRole('button', { name: '왼쪽으로' })).toBeDisabled()
  await dialog.getByRole('button', { name: '오른쪽으로' }).press('Enter')
  await expect(dialog).toContainText('6권 중 2번째 자리')
  await page.keyboard.press('Escape')
  await expect(titles(page)).toHaveText(['오래된 지도', '바다의 기록', '저녁의 이름', '가을 편지', ...READING])
  await expect(spine(page, '바다의 기록')).toBeFocused()

  await spine(page, '바다의 기록').press('Enter')
  await dialog.getByRole('button', { name: '달력에서 보기' }).click()
  await expect(page).toHaveURL(/\?month=2026-09$/)
})

test('고른 책만 표지가 보이게 세우고, 옮기거나 새로고침해도 유지한다', async ({ page }) => {
  await openShelf(page)
  const covers = page.getByRole('list', { name: '책장' }).locator('img')
  const book = spine(page, '가을 편지')
  const spineWidth = (await book.boundingBox())!.width
  await book.click()
  await page.getByRole('button', { name: '표지가 보이게 세우기' }).click()
  await page.keyboard.press('Escape')
  await expect(covers).toHaveCount(1)
  expect((await book.boundingBox())!.width).toBeGreaterThan(spineWidth * 2)
  await expect(page.getByRole('button', { name: '완독 순서로 되돌리기' })).toHaveCount(0)

  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.mouse.up()
  await page.reload()
  await expect(titles(page).first()).toHaveText('가을 편지')
  await expect(book.locator('img')).toHaveCount(1)

  // 순서를 되돌려도 세워 둔 표지는 그대로다
  await page.getByRole('button', { name: '완독 순서로 되돌리기' }).click()
  await expect(titles(page)).toHaveText(DEFAULT)
  await expect(covers).toHaveCount(1)
  await book.click()
  await page.getByRole('button', { name: '책등으로 꽂기' }).click()
  await page.keyboard.press('Escape')
  await expect(covers).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('reading-calendar-shelf'))).toBeNull()
})

test('읽는 중인 책은 책갈피를 꽂아 끝에 두고, 옮길 수 있고, 이번 달 달력으로 이어진다', async ({ page }) => {
  await openShelf(page)
  await expect(page.getByRole('button', { name: '읽는 중' })).toHaveCount(2)
  await dragBefore(page, '작은 창문 · 읽는 중', '바다의 기록')
  await page.mouse.up()
  await page.reload()
  await expect(titles(page).first()).toHaveText('작은 창문')

  await spine(page, '낮은 목소리').click()
  await expect(page.getByRole('dialog')).toContainText('읽는 중')
  await page.keyboard.press('Escape')
  await spine(page, '작은 창문').click()
  await expect(page.getByRole('dialog')).toContainText('읽는 중 · 2026. 09. 15 시작')
  await page.getByRole('button', { name: '달력에서 보기' }).click()
  await expect(page.getByRole('heading', { level: 2, name: '2026년 9월' })).toBeVisible()
})

test('마우스를 올리면 앞표지를 미리 보여 주고, 끌거나 벗어나면 숨긴다', async ({ page }) => {
  await openShelf(page)
  const cover = page.locator('body > div[aria-hidden="true"] img')
  await spine(page, '가을 편지').hover()
  await expect(cover).toBeVisible()
  const box = (await cover.boundingBox())!
  const { width, height } = page.viewportSize()!
  expect(Math.min(box.x, box.y, width - box.x - box.width, height - box.y - box.height)).toBeGreaterThanOrEqual(0)
  await page.mouse.move(2, 2)
  await expect(cover).toHaveCount(0)

  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.waitForTimeout(300)
  await expect(cover).toHaveCount(0)
  await page.mouse.up()
})

test('책장을 피드와 스토리 크기로 저장하고, 꾸민 모양이 이미지에 담긴다', async ({ page }) => {
  await openShelf(page)
  const save = async (name: RegExp) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    const png = await readFile(await download.path())
    return { file: download.suggestedFilename(), size: [png.readUInt32BE(16), png.readUInt32BE(20)], png }
  }
  const before = await save(/피드용 이미지 저장/)
  expect([before.file, before.size]).toEqual(['reading-calendar-shelf.png', [1080, 1350]])
  const story = await save(/스토리용 이미지 저장/)
  expect([story.file, story.size]).toEqual(['reading-calendar-shelf-story.png', [1080, 1920]])
  expect((await save(/피드용 이미지 저장/)).png.equals(before.png)).toBe(true)

  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.mouse.up()
  expect((await save(/피드용 이미지 저장/)).png.equals(before.png)).toBe(false)
})

test('임베드에서 저장하면 저장소를 읽지 못하는 새 탭도 꾸민 책장을 저장한다', async ({ page, context, baseURL }) => {
  await page.route('**/host', (route) => route.fulfill({
    contentType: 'text/html',
    body: `<iframe width="900" height="700" src="${baseURL}/widget?view=shelf"
      sandbox="allow-scripts allow-popups allow-forms allow-same-origin allow-popups-to-escape-sandbox"></iframe>`,
  }))
  await page.goto('/host')
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: '바다의 기록' }).click()
  await frame.getByRole('button', { name: '오른쪽으로' }).click()
  await frame.getByRole('button', { name: '표지가 보이게 세우기' }).click()
  await page.keyboard.press('Escape')
  // 분리된 저장소를 흉내 내어 새 탭이 열리기 전에 저장값을 지운다
  await context.addInitScript(() => localStorage.removeItem('reading-calendar-shelf'))
  const downloads: string[] = []
  context.on('page', (tab) => tab.on('download', (download) => downloads.push(download.suggestedFilename())))
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    frame.getByRole('button', { name: /피드용 이미지 저장/ }).click(),
  ])
  await expect.poll(() => downloads).toEqual(['reading-calendar-shelf.png'])
  await expect(titles(tab)).toHaveText(['오래된 지도', '바다의 기록', '저녁의 이름', '가을 편지', ...READING])
  await expect(titles(tab).nth(1).locator('img')).toHaveCount(1)
  await expect(tab).toHaveURL(/\?view=shelf&month=2026-09$/)
})

test('저장소가 막혀 있으면 옮기되 저장할 수 없다고 알린다', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('blocked', 'SecurityError')
    }
  })
  await openShelf(page)
  await dragBefore(page, '가을 편지', '바다의 기록')
  await page.mouse.up()
  await expect(titles(page).first()).toHaveText('가을 편지')
  await expect(page.getByText('책장을 저장할 수 없어요')).toBeVisible()
})

test.describe('터치', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 300 } })

  for (const [name, hold, order] of [
    ['길게 누른 뒤 끌면 스크롤 없이 책을 옮긴다', 450, ['가을 편지', '바다의 기록', '오래된 지도', '저녁의 이름', ...READING]],
    ['바로 밀면 스크롤하고 책은 그대로 둔다', 0, DEFAULT],
  ] as const) {
    test(name, async ({ page }) => {
      await openShelf(page)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
      const from = await centerOf(page, '가을 편지')
      const to = await centerOf(page, '바다의 기록')
      // 화면 끝의 자동 스크롤이 섞이지 않게 가운데 높이에서 움직인다
      const y = 160
      const cdp = await page.context().newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, top: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: top }] })
      await touch('touchStart', from.x, y)
      await page.waitForTimeout(hold)
      for (let i = 1; i <= 8; i++) await touch('touchMove', from.x + ((to.x - 5 - from.x) * i) / 8, y - i * 10)
      await touch('touchEnd', 0, 0)
      await expect(titles(page)).toHaveText([...order])
      const scrolled = await page.evaluate(() => window.scrollY)
      if (hold) expect(scrolled).toBe(0)
      else await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    })
  }
})
