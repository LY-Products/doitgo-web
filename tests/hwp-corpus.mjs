// 한컴이 만든 실제 HWP·HWPX 묶음을 열고 → 한 곳을 고치고 → 저장한 뒤, 고치지 않은 내용이 그대로인지 확인합니다.
// 실행: node tests/hwp-corpus.mjs <폴더>    문서는 저장소에 넣지 않습니다. pyhwp(hwp5proc)가 있으면 HWP를 독립된 프로그램으로 다시 읽습니다.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { build } from 'esbuild'
import * as playwright from 'playwright'
import { strFromU8, unzipSync } from 'fflate'
import { serve } from './server.mjs'

const root = process.argv[2]
const out = process.env.OUT ?? '/tmp/doitgo-corpus'
mkdirSync(`${out}/app`, { recursive: true })
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === '.git' ? [] : walk(join(dir, e.name))) : /\.hwpx?$/i.test(e.name) ? [join(dir, e.name)] : []))
const files = walk(root).filter((file) => !process.argv[3] || file.includes(process.argv[3]))
await build({ entryPoints: ['tests/harness.ts'], bundle: true, format: 'esm', splitting: true, outdir: `${out}/app`, entryNames: 'harness', tsconfig: 'tsconfig.json', external: ['fs', 'path', 'crypto', 'module', 'url'], define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error', jsx: 'automatic' })
writeFileSync(`${out}/app/index.html`, '<!doctype html><meta charset="utf-8"><script type="module" src="/harness.js"></script>')
const server = await serve([`${out}/app`, 'public'])
const browser = await playwright.chromium.launch()
const fresh = async () => { const page = await browser.newPage({ locale: 'ko-KR' }); await page.goto(`http://127.0.0.1:${server.port}/`); await page.waitForFunction(() => window.T); return page }
let page = await fresh()
const MARK = '두잇고시험'

const hwpText = (path) => {
  try {
    const xml = execFileSync('hwp5proc', ['xml', '--no-xml-decl', path], { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] })
    return { text: [...xml.matchAll(/<Text[^>]*>([^<]*)<\/Text>/g)].map((m) => m[1]).join(''), count: Object.fromEntries(['TableControl', 'TableCell', 'GShapeObjectControl', 'Paragraph', 'FootNote', 'Header', 'Footer', 'BinData'].map((tag) => [tag, (xml.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length])) }
  } catch (error) { return { error: String(error.stderr ?? error.message).split('\n').filter(Boolean)[0]?.slice(0, 120) } }
}
const hwpxText = (bytes) => {
  const parts = unzipSync(new Uint8Array(bytes))
  const xml = Object.keys(parts).filter((key) => /section\d+\.xml$/.test(key)).sort().map((key) => strFromU8(parts[key])).join('')
  return { parts, text: [...xml.matchAll(/<hp:t(?: [^>]*)?>([\s\S]*?)<\/hp:t>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).join(''), count: Object.fromEntries(['hp:tbl', 'hp:tc', 'hp:pic', 'hp:p', 'hp:footNote', 'hp:header', 'hp:footer', 'hp:equation', 'hp:rect'].map((tag) => [tag, (xml.match(new RegExp(`<${tag}[ >]`, 'g')) ?? []).length])) }
}
const rows = []
for (const file of files) {
  const format = extname(file).slice(1).toLowerCase()
  const source = readFileSync(file)
  const row = { file: file.slice(root.length + 1), format }
  try {
    const result = await Promise.race([page.evaluate(async ([name, data, mark, type]) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const s = await T.session.HwpSession.open(name, bytes)
      const pages = s.pageCount
      let edited = null
      // 글자가 있는 문단을 먼저 찾고, 없으면 빈 문단이나 빈 칸에 씁니다.
      for (const empty of [false, true]) for (let p = 0; p < Math.min(pages, 3) && edited === null; p += 1) {
        const size = s.pageSize(p)
        for (let y = 0.05; y < 0.95 && edited === null; y += 0.03) for (const x of [0.3, 0.5, 0.15]) {
          let target = null
          try { target = s.pick(p, size.width * x, size.height * y) } catch { continue }
          if (target && typeof target.text === 'string' && (empty || target.text.trim())) { try { s.write(target, target.text + mark); edited = target.text } catch (error) { edited = null; window.lastError = error.message } break }
        }
      }
      if (edited === null) { s.close(); return { pages, edited } }
      const report = await s.save(type)
      let binary = ''
      for (let i = 0; i < report.bytes.length; i += 30000) binary += String.fromCharCode(...report.bytes.subarray(i, i + 30000))
      const after = s.pageCount
      s.close()
      return { pages, after, edited, data: btoa(binary), warnings: report.warnings ?? report.notes }
    }, [basename(file), source.toString('base64'), MARK, format]), new Promise((_, reject) => setTimeout(() => reject(new Error('60초 초과')), 60_000))])
    Object.assign(row, { pages: result.pages, after: result.after, edited: result.edited?.slice(0, 30), warnings: result.warnings })
    if (!result.data) row.status = '고칠 글자 없음'
    else {
      const saved = Buffer.from(result.data, 'base64')
      const path = `${out}/${rows.length}.${format}`
      writeFileSync(path, saved)
      const [before, after] = format === 'hwp' ? [hwpText(file), hwpText(path)] : [hwpxText(source), hwpxText(saved)]
      if (before.error) row.status = `비교 불가(원본도 독립 프로그램이 못 읽음)${after.error ? '' : ', 저장본은 읽음'}`
      else if (after.error) row.status = `실패: 저장본을 독립 프로그램이 못 읽음 ${after.error}`
      else {
        const same = after.text.replace(MARK, '') === before.text
        const lost = Object.keys(before.count).filter((key) => before.count[key] !== after.count[key]).map((key) => `${key} ${before.count[key]}→${after.count[key]}`)
        if (format === 'hwpx') for (const key of Object.keys(before.parts)) if (/^Preview\//.test(key)) continue /* 옛 내용이 담긴 미리보기 그림은 일부러 뺍니다 */
        else if (!(key in after.parts)) lost.push(`${key} 사라짐`); else if (/BinData|header\.xml|settings|version|masterpage/i.test(key) && Buffer.compare(Buffer.from(before.parts[key]), Buffer.from(after.parts[key]))) lost.push(`${key} 바뀜`)
        row.status = !after.text.includes(MARK) ? '실패: 고친 글자가 없음' : same && !lost.length ? '통과' : `차이: ${same ? '글자 같음' : `글자 ${before.text.length}→${after.text.replace(MARK, '').length}`} ${lost.join(', ')}`
      }
    }
  } catch (error) {
    row.status = `열기·저장 오류: ${error.message.split('\n')[0].replace('page.evaluate: ', '').slice(0, 140)}`
    if (/초과|crash|closed/i.test(error.message)) { await page.close().catch(() => {}); page = await fresh() }
  }
  rows.push(row)
  if (row.status !== '통과') console.log(`${row.file} [${row.pages ?? '-'}쪽] ${row.status}${row.warnings?.length ? ` | 안내: ${JSON.stringify(row.warnings).slice(0, 160)}` : ''}`)
}
const tally = {}
for (const row of rows) { const key = `${row.format} ${row.status.split(/[:(]/)[0]}`; tally[key] = (tally[key] ?? 0) + 1 }
console.log(`\n${files.length}개`, tally)
writeFileSync(`${out}/report.json`, JSON.stringify(rows, null, 1))
await browser.close(); server.close(); process.exit(0)
