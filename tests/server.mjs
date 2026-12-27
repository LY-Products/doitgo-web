// 테스트용 정적 서버와 브라우저. 운영과 같은 보안 헤더(CSP)를 붙입니다.
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain' }
const headerFile = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
// Cloudflare처럼 주소에 맞는 규칙을 모두 적용합니다. 같은 헤더가 겹치면 쉼표로 잇고, 브라우저는 둘 다 지킵니다.
const rules = headerFile.split(/\n(?=\/)/).map((block) => ({ path: block.split('\n')[0].trim(), csp: block.match(/Content-Security-Policy: (.+)/)?.[1].trim() })).filter((rule) => rule.csp)
export const cspFor = (path) => rules.filter((rule) => (rule.path.endsWith('*') ? path.startsWith(rule.path.slice(0, -1)) : path === rule.path)).map((rule) => rule.csp).join(', ')
export const CSP = cspFor('/app/')

export function serve(roots, port = 0, handler = null) {
  const server = createServer((request, response) => {
    if (handler?.(request, response)) return
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname)
    for (const root of roots) {
      let file = join(root, path)
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
      if (existsSync(file) && statSync(file).isFile()) {
        response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Security-Policy': cspFor(path), 'Cache-Control': path.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-store' })
        return response.end(readFileSync(file))
      }
    }
    response.writeHead(404).end('not found')
  })
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ port: server.address().port, close: () => { server.close(); server.closeAllConnections() } })))
}
