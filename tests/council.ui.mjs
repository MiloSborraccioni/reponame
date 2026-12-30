import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const stock = {
  name: 'Apple',
  symbol: 'AAPL',
  exchange: 'NASDAQ',
  isin: 'US0378331005',
  currency: 'USD',
  sector: 'Tecnologia',
  price: 131,
  quantity: 50000,
  cost: 123456,
}
const book = {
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
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(7000)
    const errors = [],
      requests = []
    let unavailable = true
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript((book) => {
      localStorage.setItem('meridian.v1', JSON.stringify(book))
      Date.now = () => Date.parse('2026-12-30T18:00Z')
    }, book)
    await page.route('**/*', (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname
      if (path === '/') return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (path === '/api/market' && req.method() === 'GET')
        return unavailable
          ? route.fulfill({ status: 503, json: {} })
          : route.fulfill({ json: { privateOpening: true, market: true, ai: true } })
      if (path === '/api/market') {
        const { code, action } = req.postDataJSON()
        if (action === 'report')
          return route.fulfill({
            json: {
              code,
              exchange: 'US',
              name: 'Apple',
              sector: 'Technology',
              isin: stock.isin,
              pe: 24,
              asOf: '2026-12-29',
              yearly: Array.from({ length: 4 }, (_, i) => ({
                date: `${2025 - i}-12-31`,
                currency: 'USD',
                filed: null,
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
        if (action === 'history') return route.fulfill({ json: [] })
        if (action === 'catalysts') return route.fulfill({ json: { code, news: null, earnings: null } })
      }
      if (path === '/api/thesis') {
        const { hearing } = req.postDataJSON()
        requests.push(hearing)
        const review =
          hearing.role === 'chair'
            ? {
                summary: 'Sintesi di prova',
                decisions: {
                  'AAPL.US': {
                    priority: 'Da approfondire',
                    source: 'facts',
                    advice: 'Rivedi i margini',
                    dissent: 'Cassa insufficiente',
                    idea: 'Proposta da verificare',
                    watch: 'Cassa operativa',
                    invalid: 'Cassa in calo per due esercizi',
                    horizon: '30',
                  },
                },
              }
            : {
                'AAPL.US': {
                  source: 'facts',
                  reading: `Parere ${hearing.role}`,
                  risk: 'Margini',
                  test: 'Ricavi',
                },
              }
        return route.fulfill({ json: { model: 'fixture', review, usage: { total_tokens: 20 } } })
      }
      return route.fulfill({ status: 403, json: {} })
    })
    await page.goto('https://meridian.test/')
    const retry = page.locator('.sub-error').getByRole('button', { name: 'Riprova' })
    await retry.waitFor()
    assert.doesNotMatch(await page.locator('.sub-error').innerText(), /chiave/i)
    unavailable = false
    await retry.click()
    await retry.waitFor({ state: 'hidden' })
    await page.locator('.ask-meridian').click()
    await page
      .getByRole('textbox', { name: 'Chiedi a Meridian' })
      .fill('Che cosa mi consigli di rivedere nella tesi di Apple?')
    const desk = page.locator('dialog .council')
    await desk.waitFor()
    assert.equal(await desk.locator('select').first().inputValue(), 'matched')
    assert.equal(requests.length, 0)
    if (process.env.COUNCIL_SCREEN && engine === webkit)
      await desk.screenshot({ path: process.env.COUNCIL_SCREEN })
    await desk.locator('.cc-run').click()
    await desk.getByText('Proposta da verificare').waitFor()
    assert.deepEqual(requests.map((r) => r.role).sort(), ['capital', 'chair', 'challenge', 'franchise'])
    assert.equal(requests.at(-1).role, 'chair')
    assert.doesNotMatch(JSON.stringify(requests), /US0378331005|123456|50000/)
    await desk.getByText(/Pareri degli specialisti/).click()
    await desk.getByText('Parere challenge').waitFor()
    await desk.getByText(/Dati inviati e limiti/).click()
    assert.match(await desk.innerText(), /Stress ipotetico/)
    await page.setViewportSize({ width: 320, height: 740 })
    assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.locator('dialog button[aria-label="Chiudi"]').click()
    await page.setViewportSize({ width: 1360, height: 950 })
    await page.locator('.studio-nav nav button').filter({ hasText: 'Tesi' }).first().click()
    const main = page.locator('main .council')
    await main.getByText(/Riapri ultimo comitato/).click()
    await main.getByText(/Seleziona solo le nuove/).click()
    const save = main.getByText(/Salva selezionate/)
    page.once('dialog', (d) => d.dismiss())
    await save.click()
    const load = () => page.evaluate(() => JSON.parse(localStorage.getItem('meridian.v1')))
    assert.deepEqual((await load()).theses, {})
    page.once('dialog', (d) => d.accept())
    await save.click()
    await save.waitFor({ state: 'hidden' })
    const next = await load()
    assert.equal(next.theses['NASDAQ:AAPL'].state, 'In revisione')
    assert.equal(next.revisions['NASDAQ:AAPL'][0].idea, 'Proposta da verificare')
    assert.deepEqual(next.stocks, book.stocks)
    assert.equal(requests.length, 4)
    assert.deepEqual(errors, [])
    console.log(
      `${engine.name()} · recupero 503, comitato, fonti, 320px, riapertura senza invii e salvataggio selettivo OK`,
    )
  } finally {
    await browser.close()
  }
}
