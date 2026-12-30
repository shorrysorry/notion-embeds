import { expect, test, type Page } from '@playwright/test'

// 하루 루틴 정원. 예시 데이터에서 12월 30일은 10개, 3일은 3개, 24일은 0개다.

const DATA = '**/garden-sample.json'

test.beforeEach(async ({ page }) => {
  // 한국 시간 2026-12-30 정오
  await page.clock.install({ time: new Date('2026-12-30T03:00:00Z') })
})

const art = (page: Page, name: string) => page.locator(`[data-art="${name}"]`)

async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
}

for (const width of [320, 900]) {
  test(`${width}px: 0개, 3개, 10개인 날을 보여 준다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })

    await page.goto('/garden?date=2026-12-24')
    await expect(page.getByText('0 / 10')).toBeVisible()
    await expect(page.getByRole('list', { name: '완료한 활동' })).toHaveCount(0)
    await expect(page.locator('[data-art]')).toHaveCount(0)
    await expectNoHorizontalScroll(page)

    await page.goto('/garden?date=2026-12-03')
    await expect(page.getByText('3 / 10')).toBeVisible()
    await expect(page.getByRole('list', { name: '완료한 활동' }).getByRole('listitem')).toHaveText(['글쓰기', '취미', '멍때리기·명상'])
    await expect(art(page, 'butterfly')).toHaveCount(1)
    await expect(art(page, 'rainbow')).toHaveCount(0)
    await expectNoHorizontalScroll(page)

    await page.goto('/garden')
    await expect(page.getByRole('heading', { name: '오늘의 정원' })).toBeVisible()
    await expect(page.getByText('2026.12.30')).toBeVisible()
    await expect(page.getByText('10 / 10')).toBeVisible()
    await expect(art(page, 'rainbow')).toHaveCount(1)
    await expect(page.getByText('예시 데이터')).toBeVisible()
    await expectNoHorizontalScroll(page)
  })
}

test('팻말과 액자를 누르면 문장과 사진이 위젯 안에서 열린다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await page.goto('/garden')
  const sign = page.getByRole('button', { name: /그날의 문장/ })
  await sign.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading')).toHaveText('12월 30일의 문장')
  await expect(dialog.locator('blockquote')).not.toBeEmpty()
  // 개발 서버의 StrictMode처럼 닫자마자 다시 열어도, 늦게 온 close 이벤트가 창을 닫지 않는다
  await dialog.evaluate(async (element: HTMLDialogElement) => {
    element.close()
    element.showModal()
    await new Promise((resolve) => element.addEventListener('close', () => setTimeout(resolve, 100), { once: true }))
  })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(sign).toBeFocused()

  await page.getByRole('button', { name: /그날의 사진/ }).click()
  await expect(dialog.getByRole('img')).toHaveJSProperty('naturalWidth', 900)
  await dialog.getByRole('button', { name: '닫기' }).click()
  await expect(dialog).toHaveCount(0)
})

test('한 달 정원에서 날짜를 누르면 그날의 정원이 열리고 돌아올 수 있다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/garden?view=month')
  await expect(page.getByRole('heading', { name: '12월의 정원' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^12월 \d+일/ })).toHaveCount(30)
  await expect(page.getByRole('button', { name: '다음 달' })).toBeDisabled()
  await expectNoHorizontalScroll(page)

  const third = page.getByRole('button', { name: '12월 3일, 3개 완료' })
  await third.click()
  await expect(page.getByRole('heading', { name: '그날의 정원' })).toBeVisible()
  await expect(page).toHaveURL(/date=2026-12-03/)
  await page.getByRole('button', { name: '한 달 정원' }).click()
  await expect(third).toBeFocused()

  await page.getByRole('button', { name: '이전 달' }).click()
  await expect(page.getByRole('heading', { name: '11월의 정원' })).toBeVisible()
})

test('불러오는 중과 실패를 알리고 다시 시도한다', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route(DATA, async (route) => {
    await held
    await route.fulfill({ status: 503 })
  })
  await page.goto('/garden')
  await expect(page.getByText('정원을 불러오는 중…')).toBeVisible()
  release()
  await expect(page.getByText('정원을 불러오지 못했어요.')).toBeVisible()
  await page.unroute(DATA)
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(page.getByText('10 / 10')).toBeVisible()
})

test('새로 체크한 식물만 자라고, 동작 줄이기에서는 움직이지 않는다', async ({ page }) => {
  let checks = ['sleep']
  await page.route(DATA, (route) => route.fulfill({ json: { days: [{ date: '2026-12-30', checks, sentence: null, photo: null }] } }))
  const animation = (name: string) => art(page, name).locator('img').evaluate((img) => getComputedStyle(img).animationName)

  await page.goto('/garden')
  await expect(page.getByText('1 / 10')).toBeVisible()
  expect(await animation('sleep')).toContain('grow')
  // 서버 데이터에는 예시 표시가 없다
  await expect(page.getByText('예시 데이터')).toHaveCount(0)

  checks = ['sleep', 'rest']
  await page.reload()
  await expect(page.getByText('2 / 10')).toBeVisible()
  expect(await animation('sleep')).toBe('none')
  expect(await animation('rest')).toContain('grow')

  checks = ['sleep', 'rest', 'hobby']
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  await expect(page.getByText('3 / 10')).toBeVisible()
  expect(await animation('hobby')).toBe('none')
  expect(await animation('butterfly')).toBe('none')
})

test('열어 둔 위젯은 한국 자정이 지나면 새날의 정원으로 넘어간다', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-12-30T14:59:00Z'))
  await page.goto('/garden')
  await expect(page.getByText('2026.12.30')).toBeVisible()
  await page.clock.runFor(121_000)
  await expect(page.getByText('2026.12.31')).toBeVisible()
  await expect(page.getByText('3 / 10')).toBeVisible()
})

test('열어 둔 동안 다시 읽지 못하면 보던 정원을 두고 알리며, 예시 데이터로 바꾸지 않는다', async ({ page }) => {
  let ok = true
  await page.route(DATA, (route) => (ok
    ? route.fulfill({ json: { days: [{ date: '2026-12-30', checks: ['sleep'], sentence: null, photo: null }] } })
    : route.fulfill({ status: 503 })))
  await page.goto('/garden')
  await expect(page.getByText('1 / 10')).toBeVisible()
  ok = false
  await page.clock.runFor(6 * 60_000)
  const notice = page.getByText('새 기록을 불러오지 못해')
  await expect(notice).toBeVisible()
  await expect(page.getByText('1 / 10')).toBeVisible()
  await expect(page.getByText('예시 데이터')).toHaveCount(0)
  ok = true
  await page.clock.runFor(6 * 60_000)
  await expect(notice).toHaveCount(0)
})

test('기록을 배포한 적이 없으면 연결되지 않았다고 알린다', async ({ page }) => {
  await page.route(DATA, (route) => route.fulfill({ status: 404 }))
  await page.goto('/garden')
  await expect(page.getByText('아직 노션의 정원 기록과 연결되지 않았어요.')).toBeVisible()
  await expect(page.getByText('예시 데이터')).toHaveCount(0)
})

test('배포한 데이터는 읽은 시각을 알리고, 유지한 데이터와 준비하지 못한 사진도 알린다', async ({ page }) => {
  const data = { fetchedAt: '2026-12-29T16:45:00.000Z', stale: true, days: [{ date: '2026-12-30', checks: [], sentence: null, photo: { url: null, alt: '그날의 사진' } }] }
  await page.route(DATA, (route) => route.fulfill({ json: data }))
  await page.goto('/garden')
  await expect(page.getByText('1 / 10')).toBeVisible()
  await expect(page.getByText('데이터 갱신 2026. 12. 30. 01:45')).toBeVisible()
  await expect(page.getByText('마지막으로 읽은 정원을 보여 주고 있어요.')).toBeVisible()
  await page.getByRole('button', { name: /그날의 사진/ }).click()
  await expect(page.getByRole('dialog').getByText('사진을 불러오지 못했어요.')).toBeVisible()
})
