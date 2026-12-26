import * as playwright from 'playwright'
import { serve } from './server.mjs'
for (const how of ['server', 'emulated']) {
  const site = await serve(['out']); const base = `http://127.0.0.1:${site.port}`
  const browser = await playwright.webkit.launch(); const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } }); const page = await context.newPage()
  const log = []; page.on('console', (m) => log.push(m.text().slice(0, 200))); page.on('pageerror', (e) => log.push('ERR ' + e.message.slice(0, 200))); page.on('requestfailed', (r) => log.push('FAIL ' + r.url().slice(-80) + ' ' + r.failure()?.errorText)); page.on('request', (r) => log.push('REQ ' + r.url().slice(0, 100).replace(base, '')))
  await page.goto(`${base}/editor/`); await page.setInputFiles('input[type=file]', 'tests/fixtures/application.pdf'); await page.waitForURL(/doc=/); await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(1200)
  await page.getByRole('toolbar', { name: '문서 도구' }).getByRole('button', { name: '텍스트', exact: true }).click()
  const box = await page.locator('[data-page-id]').first().boundingBox(); await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.45)
  const area = page.getByRole('complementary', { name: '속성' }).locator('textarea'); await area.fill('오프라인 저장'); await page.getByRole('button', { name: '저장', exact: true }).click(); await page.getByText(/저장했습니다/).first().waitFor(); await page.waitForTimeout(6000)
  log.length = 0
  if (how === 'server') { site.close(); site.closeAll?.() } else await context.setOffline(true)
  await area.fill('끊긴 뒤 저장'); await page.getByRole('button', { name: '저장', exact: true }).click()
  let ok = false; for (let i = 0; i < 40 && !ok; i++) { await page.waitForTimeout(500); ok = await page.getByText(/저장했습니다/).first().isVisible().catch(() => false) }
  console.log(`::notice title=${how}::저장 ${ok} / ${log.slice(0, 14).join(' | ').slice(0, 1500)} / ${(await page.locator('header, dialog[open], [role=status]').allInnerTexts()).join(' ').replace(/\s+/g, ' ').slice(0, 300)}`)
  await browser.close()
}
process.exit(0)
