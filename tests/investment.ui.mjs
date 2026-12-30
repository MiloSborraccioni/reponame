import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { lenses } from '../src/investmentProtocol.ts'
import { rotationCalendar, rotationSymbols } from '../src/rotation.ts'

const now = Date.parse('2026-12-30T17:00Z')
const dates = rotationCalendar(now)
const stock = {
  symbol: 'AAPL',
  exchange: 'NASDAQ',
  name: 'Etichetta privata',
  sector: 'Test privato',
  isin: 'US0378331005',
  quantity: 50000,
  cost: 123456,
  price: 131,
  currency: 'USD',
}
const demoBook = {
  demo: false,
  fx: 1.1,
  fxDate: '2026-12-01',
  asOf: '2026-12-01',
  quoteDate: '2026-12-01',
  stocks: [stock],
  theses: {},
  snapshots: [],
  trades: [],
}
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({
      viewport: engine === webkit ? { width: 375, height: 812 } : { width: 1360, height: 950 },
      hasTouch: true,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(8000)
    const errors = [],
      requests = [],
      history = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(
      ({ demoBook, now }) => {
        localStorage.setItem('meridian.v1', JSON.stringify(demoBook))
        // Advance only the mock market pacer; never wait a real minute for fixtures.
        const original = window.fetch
        Date.now = () => now
        window.fetch = (input, options) => {
          if (input === '/api/market' && options?.method === 'POST') now += 62000
          return original(input, options)
        }
      },
      { demoBook, now },
    )
    await page.route('**/*', (route) => {
      const r = route.request(),
        path = new URL(r.url()).pathname
      if (path === '/') return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (path === '/api/market' && r.method() === 'GET')
        return route.fulfill({ json: { market: true, ai: true, privateOpening: true } })
      if (path === '/api/market') {
        const { action, code } = r.postDataJSON()
        if (action === 'history') {
          history.push(code)
          const positive = code === 'SAP.US'
          return route.fulfill({
            json: dates
              .map((date, i) => ({
                date,
                adjusted: 100 + (i === 0 && positive ? 15 : i === 42 && positive ? 20 : 0),
              }))
              .reverse(),
          })
        }
        if (action === 'report')
          return route.fulfill({
            json: {
              code,
              exchange: 'US',
              name: 'Azienda pubblica',
              sector: 'Technology',
              isin: code === 'AAPL.US' ? stock.isin : 'US5949181045',
              pe: 24,
              asOf: '2026-12-29',
              yearly: Array.from({ length: 4 }, (_, i) => ({
                date: `${2025 - i}-12-31`,
                filed: null,
                currency: 'USD',
                revenue: 100 - i * 5,
                income: 10,
                operating: 12,
                netDebt: 7,
                fcf: 10,
                equity: 40,
              })),
              quarterly: [],
            },
          })
      }
      if (path === '/api/analyst') {
        const request = r.postDataJSON()
        requests.push(request)
        const companies = Object.fromEntries(
          (request.research.companies ?? []).map(({ code }) => [
            code,
            Object.fromEntries(Object.keys(lenses).map((k) => [k, `${k} · ipotesi su ${code}`])),
          ]),
        )
        return route.fulfill({ json: { answer: JSON.stringify({ summary: 'Lettura di prova', companies }) } })
      }
      return route.fulfill({ status: 403, json: {} })
    })
    await page.goto('https://meridian.test/')
    await page.locator('.ask-meridian').click()
    const question = page.getByRole('textbox', { name: 'Chiedi a Meridian' })
    await question.fill('Analizza AAPL')
    const include = page.getByRole('checkbox', { name: /Incrocia i settori/ })
    assert.equal(await include.isChecked(), false)
    if (engine === webkit) {
      await include.check()
      await page.locator('.iv-panel').getByText('Studia con OpenAI').click()
      await page.getByText('moat · ipotesi su AAPL.US').waitFor()
      assert.match(requests[0].research.rotation, /6\/6/)
      assert.equal(history.length, rotationSymbols.length + 1)
    }
    await question.fill('Quali rotazioni settoriali emergono?')
    const desk = page.locator('dialog .rotation-desk')
    await desk.waitFor()
    const upfront = engine === webkit ? 1 : 0
    assert.equal(requests.length, upfront)
    assert.equal(history.length, upfront ? rotationSymbols.length + 1 : 0)
    await desk.getByText(upfront ? 'Interpreta con IA' : 'Carica e interpreta con IA').click()
    await desk.locator('.rt-note').waitFor()
    assert.equal(requests.length, upfront + 1)
    assert.equal(history.length, rotationSymbols.length + upfront)
    assert.equal(await desk.locator('.rt-card').count(), 6)
    assert.match(await desk.innerText(), /Sorpasso Europa/)
    await desk.getByText('63 sedute', { exact: true }).click()
    await desk.locator('select').selectOption('us')
    await page.setViewportSize({ width: 320, height: 740 })
    const fits = () =>
      page.evaluate(() => {
        const d = document.querySelector('dialog[open]') ?? document.documentElement
        return d.scrollWidth <= d.clientWidth
      })
    assert.ok(await fits())
    await question.fill('Quel fossato è difendibile per AAPL?')
    await page.locator('.iv-panel').getByText('Studia con OpenAI').click()
    await page.getByText('moat · ipotesi su AAPL.US').waitFor()
    await page.getByText('Indicatori calcolati e fonti').waitFor()
    await page.getByText('Ipotesi e verifiche proposte da OpenAI').waitFor()
    assert.equal(requests.length, upfront + 2)
    assert.match(requests.at(-1).research.rotation, /6\/6/)
    assert.ok(await fits())
    await page.locator('dialog button[aria-label="Chiudi"]').click()
    await page.setViewportSize({ width: 1360, height: 950 })
    await page.locator('.studio-nav nav button[data-mobile]').filter({ hasText: 'Mercati' }).click()
    await page.locator('.mt-route').getByRole('button', { name: 'Radar' }).click()
    await page.setViewportSize({ width: 375, height: 812 })
    const ticker = page.locator('.radar-form').getByLabel('Titolo', { exact: true })
    await ticker.fill('MSFT.US')
    await page.getByText('Studia con OpenAI').click()
    await page.getByText('moat · ipotesi su MSFT.US').waitFor()
    const count = history.length
    await page.getByLabel('Domanda sull’impresa').fill('Quanto è difendibile il margine?')
    await page.getByText('Chiedi a OpenAI sugli stessi dati aziendali').click()
    await page.getByText('Domanda analizzata · Quanto è difendibile il margine?').waitFor()
    assert.equal(history.length, count)
    assert.equal(requests.at(-1).question, 'Quanto è difendibile il margine?')
    assert.doesNotMatch(JSON.stringify(requests.at(-1)), /ipotesi su/)
    assert.ok(await fits())
    await ticker.fill('AAPL.US')
    assert.equal(await page.locator('.iv-answer').count(), 0)
    assert.equal(requests.length, upfront + 4)
    assert.deepEqual(
      requests.slice(upfront).map((r) => r.research.kind),
      ['rotation', 'companies', 'companies', 'companies'],
    )
    assert.ok(requests.every((r) => r.consent === true))
    assert.doesNotMatch(JSON.stringify(requests), /privat[ao]|50000|123456|US0378331005/)
    await page.setViewportSize({ width: 1360, height: 950 })
    await page.locator('.studio-nav nav button[data-mobile]').filter({ hasText: 'Analista' }).click()
    await page.setViewportSize({ width: 375, height: 812 })
    const committee = page.locator('.cm-online').first()
    await committee.locator('textarea').first().fill('Quale vantaggio competitivo ha AAPL?')
    await committee.getByText('Studia con OpenAI').waitFor()
    await committee.locator('textarea').first().fill('Rotazioni geografiche?')
    await committee.getByText('Interpreta con IA').waitFor()
    assert.equal(requests.length, upfront + 4)
    assert.ok(await fits())
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      '· rotazioni, 36 serie, ricerca portafoglio e Radar, privacy e schermo 320px OK',
    )
  } finally {
    await browser.close()
  }
}
