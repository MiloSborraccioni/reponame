import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { GET as macro } from './api/macro.js'
import { GET as signals } from './api/signals.js'
import { GET as status, POST as market } from './api/market.ts'
import { POST as subscriptions } from './api/subscriptions.ts'
import { POST as analyst } from './api/analyst.ts'
import { POST as live } from './api/live.ts'
import { POST as minutes } from './api/minutes.ts'
import { POST as thesis } from './api/thesis.ts'
import { POST as instruments } from './api/instruments.ts'
import { POST as lseg } from './api/lseg.ts'
import { POST as research } from './api/research.ts'
import { POST as calendar } from './api/calendar.ts'
import { GET as eurostat } from './api/eurostat.ts'
import { POST as directory } from './api/directory.ts'
import { POST as vault } from './api/vault.ts'
import { POST as push } from './api/push.ts'
import { POST as intelligence } from './api/intelligence.ts'
import { POST as filings } from './api/filings.ts'

// Both local servers exercise exactly the same Request handlers as the hosted app.
const routes = new Map([
  ['GET /api/macro', macro],
  ['GET /api/signals', signals],
  ['GET /api/market', status],
  ['POST /api/subscriptions', subscriptions],
  ['POST /api/market', market],
  ['POST /api/analyst', analyst],
  ['POST /api/live', live],
  ['POST /api/minutes', minutes],
  ['POST /api/thesis', thesis],
  ['POST /api/instruments', instruments],
  ['POST /api/lseg', lseg],
  ['POST /api/research', research],
  ['POST /api/calendar', calendar],
  ['GET /api/eurostat', eurostat],
  ['POST /api/directory', directory],
  ['POST /api/vault', vault],
  ['POST /api/push', push],
  ['POST /api/intelligence', intelligence],
  ['POST /api/filings', filings],
])
export async function api(req, res, next) {
  const handler = routes.get(`${req.method} ${req.url}`)
  if (!handler) return next()
  try {
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    const request = new Request('http://localhost' + req.url, {
      signal: controller.signal,
      method: req.method,
      headers: req.headers,
      ...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}),
    })
    const response = await handler(request)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    if (response.body) await pipeline(Readable.fromWeb(response.body), res)
    else res.end()
  } catch {
    if (!res.headersSent && !res.destroyed) res.writeHead(500).end()
    else res.destroy()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = new Map()
  for (const [name, mime] of Object.entries({
    'index.html': 'text/html; charset=utf-8',
    'manifest.webmanifest': 'application/manifest+json',
    'apple-touch-icon.png': 'image/png',
    'icon-192.png': 'image/png',
    'icon-512.png': 'image/png',
    'sw.js': 'text/javascript',
  })) {
    files.set('/' + name, { mime, body: await readFile(new URL('./dist/' + name, import.meta.url)) })
  }
  createServer((req, res) =>
    api(req, res, () => {
      const file = files.get(req.url === '/' ? '/index.html' : req.url)
      if (!file || req.method !== 'GET') return res.writeHead(404).end()
      res.writeHead(200, { 'Content-Type': file.mime, 'Cache-Control': 'no-cache' })
      res.end(file.body)
    }),
  ).listen(Number(process.env.PORT || 4173), '127.0.0.1')
}
