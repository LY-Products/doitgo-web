// 출시 검수: 실제 상황을 처음부터 끝까지 해 보고, 결과 파일을 두잇고가 아닌 다른 프로그램(Poppler, qpdf, LibreOffice)으로 확인합니다.
// 실행: pnpm build && node tests/audit.mjs [chromium|firefox|webkit] [시험 이름의 일부]    합성 문서만 씁니다.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import * as playwright from 'playwright'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { serve } from './server.mjs'

const name = process.argv[2] ?? process.env.BROWSER ?? 'chromium'
const only = process.argv[3] ? new RegExp(process.argv[3]) : /./
const out = `tests/output/audit-${name}`
mkdirSync(out, { recursive: true })
const site = process.env.BASE_URL ? null : await serve(['out'])
const base = process.env.BASE_URL?.replace(/\/$/, '') ?? `http://127.0.0.1:${site.port}`
const browser = await playwright[name].launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {})
const fixture = (file) => `tests/fixtures/${file}`
const has = (command, arg = '--version') => { try { execFileSync(command, [arg], { stdio: 'ignore' }); return true } catch (error) { return error.code !== 'ENOENT' } }
// Git for Windows에 든 옛 pdftotext는 한글을 읽지 못하므로, 짝이 되는 pdfinfo까지 있을 때만 씁니다.
const tools = { poppler: has('pdftotext', '-v') && has('pdfinfo', '-v'), qpdf: has('qpdf'), office: has('soffice') }
console.log(`${name} ${browser.version()}  외부 확인 도구: ${Object.entries(tools).filter(([, ok]) => ok).map(([key]) => key).join(', ') || '없음'}`)
const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] })
const expect = (value, message) => { if (!value) throw new Error(message) }
const flat = (text) => text.replace(/\s/g, '')
const problems = []
const results = []

async function open(options = {}, setup) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...options })
  await setup?.(context)
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  page.problems = []
  // WebKit은 화면을 옮길 때 끊긴 '다음 화면 미리 읽기' 요청을 접근 오류라고 적습니다(tests/ui.mjs와 같은 기준).
  page.on('pageerror', (error) => !(name === 'webkit' && /\/\/?[\w.:-]*\/\S* due to access control checks/.test(error.message)) && page.problems.push(error.message))
  page.on('crash', () => page.problems.push('페이지 충돌'))
  return page
}
async function test(title, action) {
  if (!only.test(title)) return
  const started = Date.now()
  let page
  try {
    const detail = await Promise.race([action(async (...args) => (page = await open(...args))), new Promise((_, reject) => setTimeout(() => reject(new Error('150초 안에 끝나지 않음')), 150_000).unref())])
    if (page?.problems.length) throw new Error(`화면 오류: ${page.problems.slice(0, 3).join(' / ')}`)
    results.push(true)
    console.log(`통과  ${title}  (${Date.now() - started}ms)${detail ? `  ${detail}` : ''}`)
  } catch (error) {
    results.push(false)
    console.log(`실패  ${title}\n      ${String(error.message).split('\n').slice(0, 6).join('\n      ')}`)
    await page?.screenshot({ path: `${out}/fail-${results.length}.png` }).catch(() => {})
  }
  await page?.context().close().catch(() => {})
}
const stored = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const request = indexedDB.open('paperly')
  request.onerror = () => reject(request.error)
  request.onsuccess = () => {
    if (!request.result.objectStoreNames.contains('documents')) { request.result.close(); return resolve([]) }
    const get = request.result.transaction('documents').objectStore('documents').getAll()
    get.onsuccess = () => { request.result.close(); resolve(get.result.map(({ blob, bytes, ...item }) => ({ ...item, bytes: bytes?.byteLength ?? blob?.size })).sort((a, b) => b.updatedAt - a.updatedAt)) }
  }
}))
const bytesOf = async (page, id) => Buffer.from(await page.evaluate((key) => new Promise((resolve) => {
  const request = indexedDB.open('paperly')
  request.onsuccess = () => {
    const get = request.result.transaction('documents').objectStore('documents').get(key)
    get.onsuccess = () => {
      request.result.close()
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.readAsDataURL(get.result.bytes ? new Blob([get.result.bytes]) : get.result.blob)
    }
  }
}), id), 'base64')
/** 단추를 누른 뒤 새로 저장된 문서를 파일로 꺼냅니다. */
async function produce(page, action, file) {
  const before = new Set((await stored(page)).map((item) => item.id))
  await action()
  for (let i = 0; i < 160; i += 1) {
    const next = (await stored(page)).find((item) => !before.has(item.id))
    if (next) { const path = `${out}/${file}`; writeFileSync(path, await bytesOf(page, next.id)); return { ...next, path } }
    await page.waitForTimeout(500)
  }
  throw new Error(`저장된 결과가 없음 (${file})`)
}
const pdfText = (path) => (tools.poppler ? run('pdftotext', '-layout', path, '-') : null)
const pdfOk = (path) => { if (tools.qpdf) run('qpdf', '--check', path) }
const pages = (path) => Number(run('pdfinfo', path).match(/Pages:\s+(\d+)/)[1])
/** Poppler로 그린 두 쪽에서 [x0,y0,x1,y1](비율) 바깥의 다른 화소 비율. */
function outside(a, b, page, boxes, pageB = page) {
  const draw = (path, number) => {
    run('pdftoppm', '-r', '72', '-gray', '-f', String(number), '-l', String(number), '-singlefile', path, `${out}/tmp`)
    const data = readFileSync(`${out}/tmp.pgm`)
    const [, width, height] = data.subarray(0, 40).toString('latin1').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/)
    return { width: Number(width), height: Number(height), pixels: data.subarray(data.length - width * height) }
  }
  const [one, two] = [draw(a, page), draw(b, pageB)]
  expect(one.width === two.width && one.height === two.height, `쪽 크기가 달라짐 ${one.width}×${one.height} → ${two.width}×${two.height}`)
  let changed = 0
  for (let y = 0; y < one.height; y += 1) for (let x = 0; x < one.width; x += 1) {
    if (boxes.some(([x0, y0, x1, y1]) => x / one.width >= x0 && x / one.width <= x1 && y / one.height >= y0 && y / one.height <= y1)) continue
    if (Math.abs(one.pixels[y * one.width + x] - two.pixels[y * one.width + x]) > 60) changed += 1
  }
  return changed / (one.width * one.height)
}
const office = (path, format) => { run('soffice', '--headless', `-env:UserInstallation=file:///tmp/doitgo-lo`, '--convert-to', format, '--outdir', out, path); return `${out}/${path.split('/').pop().replace(/\.[^.]+$/, '')}.${format.split(':')[0]}` }

async function openPdf(page, file, origin = base) {
  await page.goto(`${origin}/editor/`)
  await page.setInputFiles('input[type=file]', file)
  await page.waitForURL(/doc=/)
  await page.locator('[data-page-id] canvas').first().waitFor()
  await page.waitForTimeout(1200)
}
const at = async (page, x, y, index = 0) => { const box = await page.locator('[data-page-id]').nth(index).boundingBox(); return [box.x + box.width * x, box.y + box.height * y] }
const tool = (page, label) => page.getByRole('toolbar', { name: '문서 도구' }).getByRole('button', { name: label, exact: true })
const properties = (page) => page.getByRole('complementary', { name: '속성' })
const save = (page) => page.getByRole('button', { name: '저장', exact: true }).click()
async function drawSignature(page, label) {
  await page.goto(`${base}/app/signature/`)
  const pad = page.getByRole('img', { name: /서명 입력 패드/ })
  const box = await pad.boundingBox()
  await page.mouse.move(box.x + 60, box.y + 60); await page.mouse.down()
  for (let i = 1; i <= 20; i += 1) await page.mouse.move(box.x + 60 + i * 8, box.y + 60 + Math.sin(i) * 25)
  await page.mouse.up()
  await page.getByLabel('서명 이름').fill(label)
  await page.getByRole('button', { name: '서명 저장' }).click()
  await page.getByText(label, { exact: true }).first().waitFor()
}

await test('상황 1. 공공기관 응시원서: HWP 열기 → 칸 채우기·체크·서명 → HWP 저장 → PDF 제출본', async (start) => {
  const page = await start()
  await page.goto(`${base}/app/hwp/`)
  await page.setInputFiles('input[type=file]', fixture('form-application.hwp'))
  const canvas = page.locator('canvas[data-hwp-page="0"]')
  await canvas.waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500)
  const original = await produce(page, () => page.getByRole('button', { name: 'PDF', exact: true }).click(), 's1-before.pdf')
  const click = async (x, y) => { const box = await canvas.boundingBox(); await canvas.click({ position: { x: box.width * x, y: box.height * y } }) }
  const fill = async (x, y, text) => {
    await click(x, y)
    const input = page.getByRole('textbox', { name: '표 칸 내용' })
    await input.waitFor({ timeout: 5000 }); await input.fill(text); await input.press('Enter'); await page.waitForTimeout(250)
  }
  const values = ['2026-0042', '일반행정', '홍길동', '1996.01.02', '洪吉童', '010-0000', '경기도 시흥시 예시로 1']
  await fill(0.381, 0.167, values[0]); await fill(0.675, 0.167, values[1]); await fill(0.44, 0.1815, values[2]); await fill(0.675, 0.1815, values[3]); await fill(0.44, 0.197, values[4]); await fill(0.675, 0.197, values[5]); await fill(0.5, 0.212, values[6])
  await click(0.374, 0.2277)
  await page.getByRole('group', { name: '확인란' }).getByRole('button', { name: /취업지원대상자/ }).first().click()
  await page.keyboard.press('Escape')
  await page.setInputFiles('input[data-stamp]', 'public/icons/icon-192.png')
  await page.getByText('문서에서 놓을 자리를 누르세요.').first().waitFor()
  await click(0.8, 0.341); await page.waitForTimeout(600)
  await page.screenshot({ path: `${out}/s1-hwp.png` })
  const hwp = await produce(page, () => page.getByRole('button', { name: 'HWP로 저장' }).click(), 's1.hwp')
  expect(readFileSync(hwp.path).subarray(0, 4).toString('hex') === 'd0cf11e0', 'HWP 형식이 아님')
  // 저장한 HWP를 새로 열어 PDF로 냅니다. 저장본에 내용이 빠졌다면 여기서 드러납니다.
  await page.goto(`${base}/app/hwp/?doc=${hwp.id}`)
  await canvas.waitFor({ timeout: 60_000 }); await page.waitForTimeout(1500)
  const pdf = await produce(page, () => page.getByRole('button', { name: 'PDF', exact: true }).click(), 's1.pdf')
  if (!tools.poppler) return '외부 확인 생략'
  pdfOk(pdf.path)
  const text = flat(pdfText(pdf.path))
  const missing = [...values, '응시원서(합성)', '합성기관장귀하', '취업지원대상자'].filter((value) => !text.includes(flat(value)))
  expect(!missing.length, `제출본에 없는 내용: ${missing}`)
  expect(/[☑■☒✓]/.test(text), '체크가 없음')
  expect(run('pdfimages', '-list', pdf.path).split('\n').length > 3, '도장 그림이 없음')
  expect(pages(pdf.path) === pages(original.path), '쪽수가 달라짐')
  const drift = outside(original.path, pdf.path, 1, [[0.14, 0.14, 0.87, 0.25], [0.7, 0.3, 0.95, 0.42]])
  expect(drift < 0.001, `손대지 않은 곳이 ${(drift * 100).toFixed(2)}% 달라짐`)
  return `채운 값 ${values.length}개 확인, 손대지 않은 곳 변화 ${(drift * 100).toFixed(3)}%`
})

await test('상황 2·7. 이력서에 서명 → 증빙 PDF 3개와 합치기', async (start) => {
  const page = await start()
  await drawSignature(page, '검수 서명')
  await page.getByRole('link', { name: /PDF에 서명/ }).or(page.getByRole('button', { name: /PDF에 서명/ })).first().click()
  await page.waitForTimeout(1000)
  await page.locator('dialog[open] input[type=file]').setInputFiles(fixture('application.pdf'))
  await page.waitForURL(/doc=/); await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(500)
  // 문서가 열리자마자 한 번만 누릅니다. 알림 창이 자리를 가려 첫 클릭이 사라지던 결함이 있었습니다.
  await page.mouse.click(...(await at(page, 0.7, 0.5)))
  await page.locator('[data-overlay-id]').first().waitFor()
  const signed = await produce(page, () => save(page), 's2-signed.pdf')
  await page.goto(`${base}/app/organize/?mode=merge`)
  await page.setInputFiles('input[type=file]', [signed.path, fixture('form.pdf'), fixture('scan.pdf'), fixture('office-export.pdf')])
  await page.getByText('office-export.pdf').first().waitFor()
  const merged = await produce(page, () => page.getByRole('button', { name: 'PDF 병합', exact: true }).click(), 's2-merged.pdf')
  if (!tools.poppler) return '외부 확인 생략'
  pdfOk(signed.path); pdfOk(merged.path)
  const parts = [signed.path, fixture('form.pdf'), fixture('scan.pdf'), fixture('office-export.pdf')]
  const count = parts.reduce((sum, path) => sum + pages(path), 0)
  expect(pages(merged.path) === count, `쪽수 ${pages(merged.path)} / ${count}`)
  const touched = outside(fixture('application.pdf'), signed.path, 1, [[0.4, 0.3, 1, 0.7]])
  expect(touched < 0.0005, `서명 밖이 ${(touched * 100).toFixed(2)}% 달라짐`)
  expect(outside(fixture('application.pdf'), signed.path, 1, []) > 0.0002, '서명이 그려지지 않음')
  let next = 1; let worst = 0
  for (const path of parts) for (let i = 1; i <= pages(path); i += 1) worst = Math.max(worst, outside(path, merged.path, i, [], next++))
  expect(worst < 0.002, `합친 뒤 모양이 ${(worst * 100).toFixed(2)}% 달라진 쪽이 있음`)
  return `${count}쪽, 원본과 가장 다른 쪽 ${(worst * 100).toFixed(3)}%`
})

await test('상황 3. 개인정보 문서: 사본 만들기 → 가리기 → 파일 안에 남은 흔적 검사', async (start) => {
  const page = await start()
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const first = doc.addPage([595, 842])
  first.drawText('RRN 900101-1234567', { x: 60, y: 760, size: 14, font }); first.drawText('Public notice text stays', { x: 60, y: 500, size: 14, font })
  doc.addPage([595, 842]).drawText('Second page unchanged', { x: 60, y: 760, size: 14, font })
  doc.setTitle('RRN 900101-1234567 record'); doc.setSubject('900101-1234567')
  writeFileSync(`${out}/s3-source.pdf`, await doc.save({ useObjectStreams: false }))
  await openPdf(page, `${out}/s3-source.pdf`)
  await page.goto(`${base}/app/documents/`)
  await page.getByText('s3-source.pdf').first().waitFor()
  const copy = await produce(page, () => page.getByRole('button', { name: 's3-source.pdf 사본 만들기' }).click(), 's3-copy.pdf')
  await page.goto(`${base}/editor/?doc=${copy.id}`)
  await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(1200)
  await tool(page, '개인정보 가림').click()
  await page.mouse.move(...(await at(page, 0.08, 0.07))); await page.mouse.down(); await page.mouse.move(...(await at(page, 0.5, 0.11)), { steps: 6 }); await page.mouse.up()
  const redacted = await produce(page, () => save(page), 's3-redacted.pdf')
  expect((await stored(page)).some((item) => item.name === 's3-source.pdf'), '원본이 사라짐')
  if (!tools.qpdf || !tools.poppler) return '외부 확인 생략'
  pdfOk(redacted.path)
  run('qpdf', '--qdf', '--object-streams=disable', redacted.path, `${out}/s3.qdf`)
  const raw = readFileSync(`${out}/s3.qdf`, 'latin1')
  const hex = (text, wide) => Buffer.from(text, 'latin1').toString('hex').replace(/../g, (pair) => (wide ? `00${pair}` : pair))
  for (const secret of ['900101', '1234567']) for (const form of [secret, hex(secret), hex(secret, true)]) expect(!raw.toLowerCase().includes(form.toLowerCase()), `파일 안에 ${secret} 흔적이 남음 (${form.slice(0, 20)})`)
  expect(!/900101|1234567/.test(run('pdfinfo', redacted.path) + pdfText(redacted.path)), '문서 정보나 글자에 남음')
  expect(pdfText(redacted.path).includes('Second page unchanged'), '가리지 않은 쪽의 글자가 사라짐')
  return '글자·문서 정보·압축을 푼 내부 데이터에 흔적 없음'
})

await test('상황 4. Excel 정산표: 값 수정 → 합계 → 다른 프로그램에서 다시 계산한 값과 비교', async (start) => {
  const page = await start()
  await page.goto(`${base}/app/sheet/`)
  await page.setInputFiles('input[type=file]', fixture('settlement-calc.xlsx'))
  const cell = (key) => page.locator(`[data-cell="${key}"]`)
  await cell('F12').waitFor()
  const box = await cell('D4').boundingBox()
  await page.mouse.click(box.x + 10, box.y + box.height / 2); await page.keyboard.type('12'); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  const total = Number((await cell('F12').innerText()).replace(/[^\d.-]/g, ''))
  const xlsx = await produce(page, () => page.getByRole('button', { name: 'XLSX로 저장' }).click(), 's4.xlsx')
  const [before, after] = [unzipSync(new Uint8Array(readFileSync(fixture('settlement-calc.xlsx')))), unzipSync(new Uint8Array(readFileSync(xlsx.path)))]
  const lost = Object.keys(before).filter((key) => !(key in after) && !/calcChain/.test(key))
  expect(!lost.length, `사라진 구성 요소: ${lost}`)
  const changed = Object.keys(before).filter((key) => key in after && Buffer.compare(Buffer.from(before[key]), Buffer.from(after[key])))
  if (!tools.office) return `합계 ${total}, 바뀐 구성 요소 ${changed}`
  const csv = readFileSync(office(xlsx.path, 'csv'), 'utf8').split('\n')
  const seen = csv.map((line) => flat(line).replace(/(\d),(?=\d{3})/g, '$1')).join('\n')
  expect(seen.includes(String(total)), `LibreOffice 결과에 합계 ${total}이 없음`)
  return `합계 ${total.toLocaleString('ko')} 일치, 바뀐 구성 요소 ${changed.join(', ')}`
})

await test('상황 5. 스마트폰: PDF 지원서를 손가락으로 고치고 저장', async (start) => {
  if (name === 'firefox') return '이 브라우저의 자동화는 휴대전화 흉내를 지원하지 않아 생략'
  const page = await start({ ...playwright.devices[name === 'webkit' ? 'iPhone 14' : 'Pixel 7'], locale: 'ko-KR' })
  await openPdf(page, fixture('application.pdf'))
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '옆으로 넘침')
  await page.screenshot({ path: `${out}/s5-open.png` })
  await page.getByRole('button', { name: '텍스트', exact: true }).first().tap()
  await page.touchscreen.tap(...(await at(page, 0.4, 0.45)))
  const area = page.locator('textarea:visible').last()
  await area.waitFor(); await area.fill('휴대전화 수정 확인')
  await page.screenshot({ path: `${out}/s5-edit.png` })
  // 속성 창이 열려 있으면 저장 단추가 가려지므로 이용자처럼 먼저 닫습니다.
  const close = page.getByRole('button', { name: /닫기|완료/ }).last()
  if (await close.isVisible().catch(() => false)) await close.tap()
  const saved = await produce(page, () => page.getByRole('button', { name: '저장', exact: true }).tap(), 's5.pdf')
  await page.screenshot({ path: `${out}/s5-saved.png` })
  if (!tools.poppler) return saved.name
  pdfOk(saved.path)
  expect(flat(pdfText(saved.path)).includes('휴대전화수정확인'), '저장본에 글자가 없음')
  return saved.name
})

await test('상황 6. 저장하지 않고 새로고침: PDF·Excel·입사지원서 내용 복구', async (start) => {
  const page = await start()
  page.on('dialog', (dialog) => void dialog.accept())
  await openPdf(page, fixture('application.pdf'))
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('새로고침 복구')
  await page.waitForTimeout(2500); await page.reload()
  await page.locator('[data-overlay-id]').first().waitFor()
  await page.goto(`${base}/app/sheet/`)
  await page.setInputFiles('input[type=file]', fixture('settlement-calc.xlsx'))
  await page.locator('[data-cell="D4"]').waitFor()
  const box = await page.locator('[data-cell="D4"]').boundingBox()
  await page.mouse.click(box.x + 10, box.y + box.height / 2); await page.keyboard.type('77'); await page.keyboard.press('Enter'); await page.waitForTimeout(2500)
  await page.reload()
  await page.getByRole('button', { name: '이어서 편집' }).first().click()
  await page.locator('[data-cell="D4"]').waitFor()
  expect((await page.locator('[data-cell="D4"]').innerText()).includes('77'), 'Excel 내용이 복구되지 않음')
  await page.goto(`${base}/app/apply/`)
  const field = page.locator('main input:visible').first()
  await field.fill('복구 확인 회사'); await page.waitForTimeout(1500); await page.reload(); await field.waitFor()
  await page.waitForFunction(() => [...document.querySelectorAll('main input')].some((node) => node.value === '복구 확인 회사'))
})

await test('상황 B. 행정 담당자: 한글 이름의 PDF를 끌어다 놓고 → 쪽 순서 변경·회전·삭제 → 제출본', async (start) => {
  const page = await start()
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const label of ['PAGE-A', 'PAGE-B', 'PAGE-C', 'PAGE-D']) doc.addPage([595, 842]).drawText(label, { x: 60, y: 760, size: 20, font })
  const data = Buffer.from(await doc.save()).toString('base64')
  await page.goto(`${base}/`)
  await page.waitForTimeout(800)
  // 파일 탐색기에서 끌어 놓는 것과 같은 신호를 보냅니다.
  const transfer = await page.evaluateHandle(([content, label]) => { const list = new DataTransfer(); list.items.add(new File([Uint8Array.from(atob(content), (c) => c.charCodeAt(0))], label, { type: 'application/pdf' })); return list }, [data, '2026년 제출 서류 (최종).pdf'])
  for (const type of ['dragenter', 'dragover', 'drop']) await page.locator('[data-hero-drop]').dispatchEvent(type, { dataTransfer: transfer })
  await page.waitForURL(/doc=/); await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(1000)
  const list = page.getByRole('complementary', { name: '페이지 목록' })
  const select = (number) => list.getByRole('button', { name: new RegExp(`^${number} — 페이지로 이동`) }).click()
  await list.getByRole('button', { name: '페이지 1 아래로 이동' }).click() // B A C D
  await select(3); await list.getByRole('button', { name: '페이지 3 회전' }).click() // C를 90도
  await select(4); await list.getByRole('button', { name: '페이지 4 삭제' }).click() // D 삭제
  const confirm = page.locator('dialog[open]').getByRole('button', { name: /삭제/ })
  if (await confirm.isVisible().catch(() => false)) await confirm.click()
  const saved = await produce(page, () => save(page), 'b.pdf')
  expect(saved.name.startsWith('2026년 제출 서류 (최종)'), `파일 이름이 바뀜: ${saved.name}`)
  const result = await PDFDocument.load(readFileSync(saved.path))
  expect(result.getPageCount() === 3 && result.getPage(2).getRotation().angle === 90 && result.getPage(0).getRotation().angle === 0, '쪽수나 회전이 다름')
  if (tools.poppler) { pdfOk(saved.path); expect(run('pdftotext', saved.path, '-').match(/PAGE-./g)?.join() === 'PAGE-B,PAGE-A,PAGE-C', '순서가 다름') }
  return saved.name
})

await test('처리 중 취소와 재시도: 문자 인식을 멈춘 뒤, 또 잘못된 파일을 고른 뒤에도 바로 다시 쓸 수 있음', async (start) => {
  const page = await start()
  await openPdf(page, fixture('scan.pdf'))
  const count = (await stored(page)).length
  await tool(page, '문자 인식').click()
  const dialog = page.locator('dialog[open]')
  await dialog.getByRole('button', { name: '시작' }).last().click()
  await page.waitForTimeout(1500)
  const stop = dialog.getByRole('button', { name: '중단' })
  await stop.click(); await page.waitForTimeout(2500)
  expect((await stored(page)).length === count, '취소했는데 문서가 저장됨')
  await page.keyboard.press('Escape')
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('취소 뒤 편집')
  await produce(page, () => save(page), 'after-cancel.pdf')
  // 일괄 처리도 도중에 멈출 수 있고, 멈춘 문서는 다시 시작할 수 있어야 합니다.
  await page.goto(`${base}/app/batch/?job=ocr`)
  await page.locator('input[type=file]').first().setInputFiles([{ name: 'scan.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('scan.pdf')) }, { name: 'scan-2.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('scan.pdf')) }])
  const batched = (await stored(page)).length
  await page.getByRole('button', { name: '시작', exact: true }).click(); await page.getByText(/글자를 읽는 중/).first().waitFor()
  await page.getByRole('button', { name: '중단' }).click(); await page.getByRole('button', { name: '시작', exact: true, disabled: false }).waitFor()
  await page.waitForTimeout(1500)
  expect((await stored(page)).length === batched, '일괄 처리를 멈췄는데 저장됨')
  await page.goto(`${base}/app/organize/?mode=merge`)
  const input = page.locator('input[type=file]').first()
  await input.setInputFiles({ name: '깨진 파일.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nx') }); await page.waitForTimeout(800)
  for (let round = 1; round <= 3; round += 1) {
    const remove = page.getByRole('button', { name: '목록 비우기' })
    if (await remove.isVisible().catch(() => false)) await remove.click()
    await input.setInputFiles([fixture('application.pdf'), fixture('office-export.pdf')]); await page.getByText('office-export.pdf').first().waitFor()
    const merged = await produce(page, () => page.getByRole('button', { name: 'PDF 병합', exact: true }).click(), `again-${round}.pdf`)
    expect((await PDFDocument.load(readFileSync(merged.path))).getPageCount() === 3, `${round}번째 결과의 쪽수`)
    await page.goto(`${base}/app/organize/?mode=merge`)
  }
})

await test('키보드만으로: 첫 화면 → 작업 공간 → 편집기 도구, 초점 표시', async (start) => {
  const page = await start()
  await page.goto(`${base}/`)
  const mod = name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  const seen = []; let hidden = 0
  for (let i = 0; i < 16; i += 1) {
    await page.keyboard.press(mod)
    const info = await page.evaluate(() => { const node = document.activeElement; if (!node || node === document.body) return null; const shown = node.matches('input[type=file]') ? node.closest('label') : node; const style = getComputedStyle(shown); return { text: (node.getAttribute('aria-label') ?? node.innerText ?? node.type).trim().slice(0, 20), ring: style.outlineStyle !== 'none' || style.boxShadow !== 'none' } })
    if (info) { seen.push(info.text); if (!info.ring) hidden += 1 }
  }
  expect(seen.some((text) => /본문으로/.test(text)) && seen.some((text) => /작업 공간/.test(text)), `이동 순서: ${seen.join(' → ')}`)
  expect(hidden === 0, `초점이 보이지 않는 곳 ${hidden}개`)
  await openPdf(page, fixture('application.pdf'))
  await tool(page, '텍스트').focus(); await page.keyboard.press('Enter')
  expect((await tool(page, '텍스트').getAttribute('aria-pressed')) === 'true', 'Enter로 도구가 켜지지 않음')
  return `${seen.length}곳 이동`
})

// ── 저장과 배포가 순탄하지 않은 경우 ─────────────────────────────
await test('저장 공간 부족: 작업한 결과를 잃지 않고 파일로 받을 수 있음', async (start) => {
  const page = await start({}, (context) => context.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, ...rest) {
      if (window.__full && ['documents', 'versions'].includes(this.name)) throw new DOMException('Quota exceeded', 'QuotaExceededError')
      return put.call(this, value, ...rest)
    }
  }))
  await openPdf(page, fixture('application.pdf'))
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('공간 부족 시험')
  await page.evaluate(() => { window.__full = true })
  const download = page.waitForEvent('download', { timeout: 20_000 }).catch(() => null)
  await save(page)
  await page.getByText(/저장 공간이 부족/).first().waitFor()
  await page.screenshot({ path: `${out}/quota.png` })
  const file = await download
  expect(file, '저장도 내려받기도 되지 않아 결과를 꺼낼 수 없음')
  await file.saveAs(`${out}/quota.pdf`)
  if (tools.poppler) expect(flat(pdfText(`${out}/quota.pdf`)).includes('공간부족시험'), '받은 파일에 고친 내용이 없음')
  expect((await page.locator('[data-overlay-id]').count()) === 1, '편집 내용이 화면에서 사라짐')
})

await test('편집 중 새 버전 배포: 이전 파일이 없어져도 내용이 남고 할 일을 알려 줌', async (start) => {
  const page = await start()
  page.on('dialog', (dialog) => void dialog.accept())
  await openPdf(page, fixture('application.pdf'))
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('배포 중 편집')
  await page.waitForTimeout(2500)
  // 새로 배포하면 예전 화면이 찾는 코드 조각의 주소가 사라집니다.
  let missing = 0
  await page.route(/_next\/static\/.*\.js/, (route) => { missing += 1; return route.fulfill({ status: 404, contentType: 'text/html', body: 'not found' }) })
  await page.evaluate(async () => { for (const key of await caches.keys()) await caches.delete(key) })
  const count = (await stored(page)).length
  await save(page); await page.waitForTimeout(4000)
  const saved = (await stored(page)).length > count
  const text = await page.locator('body').innerText()
  await page.screenshot({ path: `${out}/stale.png` })
  if (missing && !saved) expect(/새로고침|새로 고침|다시 불러/.test(text), `실패 안내에 새로고침이 없음: ${text.match(/.{0,40}(오류|실패|못했).{0,60}/)?.[0]}`)
  await page.unroute(/_next\/static\/.*\.js/)
  page.problems = []
  await page.reload()
  await page.locator('[data-page-id] canvas').first().waitFor()
  if (!saved) await page.locator('[data-overlay-id]').first().waitFor()
  return missing ? (saved ? '저장 성공' : '안내 후 새로고침하니 내용이 남아 있음') : '저장에 필요한 코드가 이미 있어 영향 없음'
})

await test('편집 중 새 버전 배포: 한글 문서를 PDF로 내보내는 기능이 없어진 경우', async (start) => {
  const page = await start()
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto(`${base}/app/hwp/`)
  await page.setInputFiles('input[type=file]', fixture('consent.hwpx'))
  await page.locator('canvas[data-hwp-page="0"]').waitFor({ timeout: 60_000 })
  await page.getByLabel('찾을 글자').fill('개인정보'); await page.getByLabel('바꿀 글자').fill('배포시험'); await page.getByRole('button', { name: '모두 바꾸기' }).click()
  await page.waitForTimeout(2500)
  let missing = 0
  await page.route(/_next\/static\//, (route) => { missing += 1; return route.fulfill({ status: 404, contentType: 'text/html', body: 'not found' }) })
  await page.evaluate(async () => { for (const key of await caches.keys()) await caches.delete(key) })
  const count = (await stored(page)).length
  await page.getByRole('button', { name: 'PDF', exact: true }).click(); await page.waitForTimeout(5000)
  const saved = (await stored(page)).length > count
  await page.screenshot({ path: `${out}/stale-hwp.png` })
  const notice = (await page.locator('[role=alert], [role=status], [data-error]').allInnerTexts()).join(' ').replace(/\s+/g, ' ').trim()
  if (missing && !saved) expect(/새로고침|새로 고침/.test(notice), `안내에 새로고침이 없음: ${notice.slice(0, 160)}`)
  page.problems = []
  await page.unroute(/_next\/static\//)
  await page.goto(`${base}/app/hwp/`)
  await page.getByRole('button', { name: '이어서 편집' }).first().waitFor()
  return saved ? '저장 성공' : `안내: ${notice.slice(0, 90)}`
})

// ── 손상되거나 해로운 파일 ──────────────────────────────────
const xlsx = (sheet, extra = {}) => zipSync({
  '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
  '_rels/.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
  'xl/workbook.xml': strToU8('<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>'),
  'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
  'xl/worksheets/sheet1.xml': strToU8(sheet), ...extra,
}, { level: 9 })
const cells = (inner) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${inner}</sheetData></worksheet>`
const HTML = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>'
const escaped = HTML.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const files = {
  '빈 파일.pdf': Buffer.alloc(0), '무작위.pdf': Buffer.from(Array.from({ length: 20000 }, (_, i) => (i * 7919 + (i >> 3)) & 255)), '머리만.pdf': Buffer.from('%PDF-1.7\n'),
  '무작위.hwp': Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(8000, 65)]), '깨진.hwpx': Buffer.from('PK\x03\x04garbage'), '다른 zip.hwpx': Buffer.from(zipSync({ 'a.txt': strToU8('x') })),
  '깨진.xlsx': Buffer.from('PK\x03\x04garbage'), '다른 zip.xlsx': Buffer.from(zipSync({ 'a.txt': strToU8('x') })), '잘린 시트.xlsx': Buffer.from(xlsx('<?xml version="1.0"?><worksheet><sheetData><row')),
  '깨진.docx': Buffer.from('PK\x03\x04garbage'), '깨진.pptx': Buffer.from(zipSync({ 'ppt/presentation.xml': strToU8('<p') })), '깨진.png': Buffer.from('89504e470d0a1a0a00', 'hex'),
}
await test('손상된 파일 12종: 멈추지 않고 이유를 알려 줌', async (start) => {
  const page = await start()
  const silent = []
  for (const [file, buffer] of Object.entries(files)) {
    const extension = file.split('.').pop()
    await page.goto(`${base}${{ pdf: '/editor/', hwp: '/app/hwp/', hwpx: '/app/hwp/', xlsx: '/app/sheet/', docx: '/app/convert/', pptx: '/app/convert/', png: '/app/convert/?mode=images-to-pdf' }[extension]}`)
    await page.locator('input[type=file]').first().waitFor({ state: 'attached' })
    await page.locator('input[type=file]').first().setInputFiles({ name: file, mimeType: '', buffer })
    if (['docx', 'pptx', 'png'].includes(extension)) {
      const go = page.getByRole('button', { name: extension === 'png' ? 'PDF 만들기' : '변환', exact: true })
      await page.waitForTimeout(400)
      if (await go.isEnabled({ timeout: 1000 }).catch(() => false)) await go.click()
    }
    const notice = page.locator('[role=alert], [role=status], [data-error]').filter({ hasText: /(않|못|없|손상|아닙|비어|잘못|지원)/ })
    await notice.first().waitFor({ timeout: 12_000 }).catch(() => silent.push(file))
  }
  expect(!silent.length, `안내가 없는 파일: ${silent.join(', ')}`)
})

await test('해로운 내용: 셀·파일 이름·폴더 이름의 코드가 실행되지 않음', async (start) => {
  const page = await start()
  await page.goto(`${base}/app/sheet/`)
  await page.setInputFiles('input[type=file]', { name: '<img src=x onerror=window.__xss=1>.xlsx', mimeType: '', buffer: Buffer.from(xlsx(cells(`<row r="1"><c r="A1" t="inlineStr"><is><t>${escaped}</t></is></c><c r="B1"><f>HYPERLINK("javascript:window.__xss=1","x")</f><v>0</v></c></row>`))) })
  await page.locator('[data-cell="A1"]').waitFor()
  expect((await page.locator('[data-cell="A1"]').innerText()).includes('onerror'), '글자 그대로 보이지 않음')
  await produce(page, () => page.getByRole('button', { name: 'XLSX로 저장' }).click(), 'xss.xlsx')
  await openPdf(page, { name: '<svg onload=window.__xss=1>.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('application.pdf')) })
  for (const path of ['/app/documents/', '/app/']) { await page.goto(base + path); await page.waitForTimeout(700); expect(!(await page.evaluate(() => window.__xss)), `${path}에서 코드가 실행됨`) }
  await page.goto(`${base}/app/documents/?q=${encodeURIComponent(HTML)}#${encodeURIComponent(HTML)}`); await page.waitForTimeout(500)
  expect(!(await page.evaluate(() => window.__xss)), '주소의 코드가 실행됨')
})

await test('압축 폭탄: 작은 파일이 크게 풀려도 화면이 죽지 않음', async (start) => {
  const page = await start()
  const huge = Buffer.alloc(600 * 1024 * 1024, 32)
  huge.write(cells('<row r="1"><c r="A1"><v>1</v></c></row>').replace('</sheetData></worksheet>', '')); huge.write('</sheetData></worksheet>', huge.length - 24)
  const bomb = Buffer.from(xlsx('', { 'xl/worksheets/sheet1.xml': new Uint8Array(huge.buffer), 'Contents/section0.xml': new Uint8Array(huge.buffer), mimetype: strToU8('application/hwp+zip') }))
  const messages = []
  for (const [path, file] of [['/app/sheet/', 'bomb.xlsx'], ['/app/hwp/', 'bomb.hwpx']]) {
    await page.goto(base + path)
    await page.setInputFiles('input[type=file]', { name: file, mimeType: '', buffer: bomb })
    const notice = page.locator('[role=alert], [role=status], [data-error]').filter({ hasText: /(않|못|없|손상|아닙|큽|커서|초과)/ })
    await notice.first().waitFor({ timeout: 40_000 }).catch(() => {})
    messages.push(`${file}: ${(await notice.first().innerText({ timeout: 500 }).catch(() => '안내 없음')).replace(/\s+/g, ' ').slice(0, 70)}`)
    expect(await page.evaluate(() => 1 + 1) === 2, '화면이 멈춤')
  }
  expect(messages.every((item) => item.includes('크기가 너무 큽니다')), messages.join(' / '))
  return `${Math.round(bomb.length / 1024)}KB → 600MB. ${messages.join(' / ')}`
})

await test('50MB를 넘는 파일: 읽기 전에 막음', async (start) => {
  const page = await start()
  const big = `${out}/big.pdf`
  if (!existsSync(big)) writeFileSync(big, Buffer.concat([readFileSync(fixture('application.pdf')), Buffer.alloc(51 * 1024 * 1024)]))
  for (const path of ['/editor/', '/app/organize/?mode=merge', '/app/batch/?job=compress']) {
    await page.goto(base + path); await page.locator('input[type=file]').first().waitFor({ state: 'attached' }); await page.locator('input[type=file]').first().setInputFiles(big)
    await page.getByText(/50\s?MB/).filter({ hasText: /(넘|초과|이하|까지|큽|커)/ }).first().waitFor({ timeout: 10_000 })
    expect(!/doc=/.test(page.url()), `${path}에서 열림`)
  }
})

await test('한글: 기관 문서에 흔한 글꼴 6종이 없으면 이름과 대체 사실을 저장 전에 알림 (PC·휴대전화)', async (start) => {
  const names = ['맑은 고딕', '신명조', '휴먼명조', '함초롬바탕', '바탕', '나눔명조']
  const parts = unzipSync(new Uint8Array(readFileSync(fixture('consent.hwpx'))))
  let header = strFromU8(parts['Contents/header.xml'])
  let section = strFromU8(parts['Contents/section0.xml'])
  // 글꼴 목록에 6종을 넣고, 글자 모양 6개가 하나씩 쓰게 한 뒤 본문의 글자 조각에 돌아가며 붙입니다.
  header = header.replace(/(<hh:fontface [^>]*?)fontCnt="\d+"([^>]*>)[\s\S]*?(<\/hh:fontface>)/g, (_, a, b, c) => `${a}fontCnt="6"${b}${names.map((face, id) => `<hh:font id="${id}" face="${face}" type="TTF" isEmbedded="0"/>`).join('')}${c}`)
  let turn = 0
  header = header.replace(/<hh:fontRef [^>]*\/>/g, () => { const id = turn++ % 6; return `<hh:fontRef hangul="${id}" latin="${id}" hanja="${id}" japanese="${id}" other="${id}" symbol="${id}" user="${id}"/>` })
  const shapes = [...header.matchAll(/<hh:charPr id="(\d+)"/g)].map((m) => m[1])
  let part = 0
  section = section.replace(/(<hp:run charPrIDRef=)"\d+"([^>]*><hp:t>[^<\s])/g, (_, a, b) => `${a}"${shapes[part++ % 6]}"${b}`)
  parts['Contents/header.xml'] = strToU8(header); parts['Contents/section0.xml'] = strToU8(section)
  const buffer = Buffer.from(zipSync(parts))
  const report = []
  for (const phone of [false, true]) {
    if (phone && name === 'firefox') continue
    const page = await start(phone ? { ...playwright.devices['Pixel 7'], defaultBrowserType: undefined, locale: 'ko-KR' } : {})
    await page.goto(`${base}/app/hwp/`)
    await page.setInputFiles('input[type=file]', { name: '글꼴.hwpx', mimeType: '', buffer })
    await page.locator('canvas[data-hwp-page="0"]').waitFor({ timeout: 60_000 }); await page.waitForTimeout(800)
    if (phone) { await page.getByText(/대체 글꼴 \d+개/).first().waitFor(); await page.screenshot({ path: `${out}/fonts-phone.png` }); await page.context().close(); continue }
    const listed = await page.getByRole('complementary', { name: '문서 도구' }).innerText()
    // 이 컴퓨터에 깔린 글꼴은 목록에 없는 것이 맞습니다. 나눔명조는 두잇고가 함께 제공합니다.
    report.push(...names.map((face) => `${face} ${new RegExp(`(^|\\n)${face}`).test(listed) ? '없음으로 표시' : '표시 안 됨(사용 가능)'}`))
    await page.context().close()
  }
  const expected = names.filter((face) => face !== '나눔명조')
  expect(report.includes('나눔명조 표시 안 됨(사용 가능)'), '함께 제공하는 나눔명조를 없는 글꼴로 표시함')
  if (process.platform === 'linux') expect(expected.every((face) => report.includes(`${face} 없음으로 표시`)), report.join(', '))
  return report.join(', ')
})

await test('한글: 배포용으로 잠근 문서는 열지 않음', async (start) => {
  const page = await start()
  const locked = Buffer.from(readFileSync(fixture('form-application.hwp')))
  const header = locked.indexOf('HWP Document File')
  locked.writeUInt32LE(locked.readUInt32LE(header + 36) | 4, header + 36)
  for (const path of ['/app/hwp/', '/app/convert/']) {
    await page.goto(base + path)
    await page.locator('input[type=file]').first().waitFor({ state: 'attached' }); await page.locator('input[type=file]').first().setInputFiles({ name: '배포용.hwp', mimeType: '', buffer: locked })
    if (path.includes('convert')) await page.getByRole('button', { name: '변환', exact: true }).click()
    await page.getByText(/배포용으로 잠근 문서/).first().waitFor()
  }
  expect((await page.locator('canvas[data-hwp-page]').count()) === 0, '문서가 열림')
})

// ── 개인정보, 설치형 웹앱, 자원 ───────────────────────────────
await test('개인정보: 주소·콘솔·localStorage에 문서 내용이나 파일 이름이 남지 않고, 모두 삭제하면 비워짐', async (start) => {
  const page = await start()
  const logs = []; const urls = []
  page.on('console', (message) => logs.push(message.text())); page.on('request', (request) => urls.push(request.url())); page.on('framenavigated', (frame) => urls.push(frame.url()))
  await openPdf(page, { name: '비밀이름-900101.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('application.pdf')) })
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('비밀내용-1234567')
  await produce(page, () => save(page), 'privacy.pdf')
  const leak = /비밀|900101|1234567|%EB%B9%84%EB%B0%80/i
  expect(!logs.some((text) => leak.test(text)), `콘솔: ${logs.find((text) => leak.test(text))}`)
  expect(!urls.some((text) => leak.test(text)), `주소: ${urls.find((text) => leak.test(text))}`)
  expect(!leak.test(await page.evaluate(() => JSON.stringify({ ...localStorage }) + document.cookie)), 'localStorage나 쿠키에 남음')
  await page.goto(`${base}/app/settings/`)
  await page.getByRole('button', { name: /모든 데이터.*(삭제|지우)|전체 삭제|데이터 삭제/ }).first().click()
  const dialog = page.locator('dialog[open], [role=dialog], [role=alertdialog]').last()
  const typed = dialog.locator('input[type=text], input:not([type])')
  if (await typed.count()) await typed.first().fill('삭제')
  await dialog.getByRole('button', { name: /삭제|지우/ }).last().click()
  await page.waitForTimeout(1500)
  const left = await page.evaluate(async () => {
    const report = {}
    for (const { name } of await (indexedDB.databases?.() ?? [])) {
      const db = await new Promise((resolve) => { const request = indexedDB.open(name); request.onsuccess = () => resolve(request.result) })
      for (const store of db.objectStoreNames) { const count = await new Promise((resolve) => { const request = db.transaction(store).objectStore(store).count(); request.onsuccess = () => resolve(request.result) }); if (count) report[`${name}/${store}`] = count }
      db.close()
    }
    return report
  })
  expect(!leak.test(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))), '모두 삭제한 뒤에도 문서 이름이 이 창의 저장소에 남음')
  const bad = Object.keys(left).filter((key) => !/settings|\/meta$/.test(key)) // meta는 자료 이전을 마쳤다는 표시로, 이용자 자료가 아닙니다.
  expect(!bad.length, `지운 뒤 남은 자료: ${JSON.stringify(left)}`)
  return `남은 것 ${JSON.stringify(left)}`
})

await test('설치형 웹앱: manifest와 아이콘, 서비스 워커가 문서를 저장하지 않음, 연결이 끊겨도 열린 편집은 저장됨', async (start) => {
  const page = await start()
  const manifest = await (await page.request.get(`${base}/manifest.webmanifest`)).json()
  for (const icon of manifest.icons) { const response = await page.request.get(base + icon.src); expect(response.ok(), icon.src); const data = await response.body(); expect(`${data.readUInt32BE(16)}x${data.readUInt32BE(20)}` === icon.sizes, `${icon.src} 크기`) }
  // 시험 도구의 '오프라인' 흉내는 WebKit에서 브라우저 안의 파일 읽기까지 막습니다. 그래서 이 시험만의 서버를 띄우고 실제로 끊습니다.
  let own = process.env.BASE_URL ? null : await serve(['out'])
  const port = own?.port
  await openPdf(page, fixture('application.pdf'), own ? `http://127.0.0.1:${port}` : base)
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.3, 0.45))); await properties(page).locator('textarea').fill('오프라인 저장')
  const first = await produce(page, () => save(page), 'online.pdf')
  await page.waitForTimeout(500)
  const lost = []
  page.on('requestfailed', (request) => lost.push(new URL(request.url()).pathname))
  if (own) own.close()
  else await page.context().setOffline(true)
  await properties(page).locator('textarea').fill('끊긴 뒤 저장')
  await save(page)
  let updated = false
  for (let i = 0; i < 30 && !updated; i += 1) { await page.waitForTimeout(500); updated = (await stored(page)).find((item) => item.id === first.id)?.updatedAt > first.updatedAt }
  const notice = updated ? '' : (await page.locator('[role=status], [role=alert]').allInnerTexts()).join(' ').replace(/\s+/g, ' ')
  if (own) own = await serve(['out'], port)
  else await page.context().setOffline(false)
  expect(updated, `연결이 끊기면 저장되지 않음. 안내: ${notice || '없음'} / 끊긴 뒤 실패한 요청: ${lost.join(', ')}`)
  page.once('dialog', (dialog) => void dialog.accept())
  await page.reload(); await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(1500)
  const cached = await page.evaluate(async () => { const list = []; for (const key of await caches.keys()) for (const request of await (await caches.open(key)).keys()) list.push(new URL(request.url).pathname); return list })
  expect(cached.length > 0, '서비스 워커가 동작하지 않음')
  expect(cached.every((path) => path.startsWith('/_next/static/')), `캐시에 다른 자료: ${cached.find((path) => !path.startsWith('/_next/static/'))}`)
  own?.close()
  return `캐시 ${cached.length}개는 모두 화면 파일`
})

await test('반복 사용: 문서를 12번 열고 넘겨도 메모리가 계속 늘지 않음', async (start) => {
  if (name !== 'chromium') return 'Chromium에서만 잴 수 있어 생략'
  const page = await start()
  const cdp = await page.context().newCDPSession(page)
  const measure = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(300); await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters'); return { mb: usedSize / 1048576, nodes, jsEventListeners } }
  await openPdf(page, fixture('application.pdf'))
  await page.goto(`${base}/app/documents/`)
  const names = page.getByRole('link', { name: '편집', exact: true }).or(page.getByRole('link', { name: /application\.pdf.*편집|편집.*application/ }))
  const marks = []
  for (let i = 0; i < 12; i += 1) {
    await names.first().click(); await page.waitForURL(/editor/); await page.locator('[data-page-id] canvas').first().waitFor(); await page.waitForTimeout(500)
    await page.getByRole('button', { name: '다음 페이지' }).click(); await page.getByRole('button', { name: '확대', exact: true }).click(); await page.waitForTimeout(400)
    await page.getByRole('link', { name: '내 문서로 돌아가기' }).click(); await page.waitForURL(/documents/); await names.first().waitFor()
    if (i === 3 || i === 7 || i === 11) marks.push(await measure())
  }
  const report = marks.map((item) => `${item.mb.toFixed(1)}MB/${item.nodes}개`).join(' → ')
  expect(marks[2].mb - marks[1].mb < 4 && marks[2].nodes < marks[1].nodes * 1.3 + 500, `계속 늘어남: ${report}`)
  return report
})

for (const [label, file] of [['PDF 300쪽', 'large']]) await test(`큰 문서: ${label} 열기 → 끝 쪽 이동 → 편집 → 저장`, async (start) => {
  const page = await start()
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 1; i <= 300; i += 1) { const sheet = doc.addPage([595, 842]); for (let line = 0; line < 45; line += 1) sheet.drawText(`Page ${i} line ${line} sample text for a large document`, { x: 50, y: 790 - line * 16, size: 11, font }) }
  writeFileSync(`${out}/${file}.pdf`, await doc.save())
  const started = Date.now()
  await openPdf(page, `${out}/${file}.pdf`)
  const opened = Date.now() - started
  await tool(page, '텍스트').click(); await page.mouse.click(...(await at(page, 0.5, 0.45))); await properties(page).locator('textarea').fill('큰 문서 확인')
  const begin = Date.now()
  const saved = await produce(page, () => save(page), `${file}-saved.pdf`)
  if (tools.poppler) { pdfOk(saved.path); expect(pages(saved.path) === 300, '쪽수'); expect(flat(pdfText(saved.path)).includes('큰문서확인'), '고친 내용') }
  return `열기 ${(opened / 1000).toFixed(1)}초, 저장 ${((Date.now() - begin) / 1000).toFixed(1)}초`
})

await browser.close(); site?.close()
console.log(`\n${results.filter(Boolean).length}/${results.length} 통과`)
process.exit(results.every(Boolean) ? 0 : 1)
