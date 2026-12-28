// Run with `node tests/accounting.ui.mjs` after a Vite build. All data is synthetic and local.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const stock = {
  name: 'Alfa',
  exchange: 'MIL',
  symbol: 'AAA',
  currency: 'EUR',
  quantity: 5,
  cost: 10,
  price: 12,
  sector: 'Test',
  opened: '2024-01-02',
}
const lot = { ...stock, ticker: stock.symbol, symbol: 'MIL:AAA', qty: 5 }
const book = {
  demo: false,
  stocks: [stock],
  fx: 1,
  fxDate: '2024-01-02',
  asOf: '2024-01-02',
  theses: {},
  trades: [],
  snapshots: [{ date: '2024-01-02', value: 60 }],
  activity: {
    open: [{ ...lot, dayEUR: 1, change: 1.69 }],
    closed: [
      { ...lot, opened: '2023-01-02', closed: '2023-12-31', exit: 11, realized: 4.27, returnPct: 8.54 },
    ],
  },
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
    const errors = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === 'https://meridian.test/')
        return route.fulfill({ path: process.argv[2] ?? 'dist/index.html', contentType: 'text/html' })
      if (url === 'https://meridian.test/api/market')
        return route.fulfill({ json: { market: false, preview: true } })
      return route.fulfill({ status: 503, json: {} })
    })
    await page.goto('https://meridian.test/')
    const nav = page.locator('.studio-nav nav button[data-mobile]')
    await nav.filter({ hasText: 'Contabilità' }).click()
    await page.getByText('Contabilità · demo esclusa').waitFor()
    assert.equal(await page.locator('.ac-box input').count(), 0)
    await page.evaluate((data) => localStorage.setItem('meridian.v1', JSON.stringify(data)), book)
    await page.reload()
    await nav.filter({ hasText: 'Diario' }).click()
    assert.match(await page.locator('.lot-total').innerText(), /4,27 €/u)
    await page.locator('.desk-links').getByText('Riconciliazione').click()
    const desk = page.locator('.ac-desk')
    assert.match(await desk.innerText(), /4,27 €/u)
    assert.match(await desk.innerText(), /Nessun eseguito manuale/u)
    assert.doesNotMatch(await desk.innerText(), /Cassa totale|NAV ·/u)
    const period = desk.getByLabel('Periodo contabile')
    await period.selectOption('2024-01')
    assert.doesNotMatch(await desk.innerText(), /4,27 €/u)
    assert.match(await desk.innerText(), /60,00 € di soli titoli/u)
    await period.selectOption('')
    await desk.locator('summary').filter({ hasText: 'Dettaglio dei lotti' }).click()
    await desk.getByLabel('Raggruppa lotti in foto').selectOption('stock')
    assert.match(await desk.locator('table').first().innerText(), /4,27 €/u)
    await desk.locator('summary').filter({ hasText: 'Diario → Aperte' }).click()
    await desk.locator('summary').filter({ hasText: 'Titoli nel periodo' }).click()
    await page.locator('.desk-links').getByText('Banca Sella').click()
    await desk
      .getByLabel('Estratto CSV da confrontare')
      .setInputFiles({
        name: 'test.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'data;titolo;valuta;quantita;tipo;netto_eur\n2023-12-31;MIL:AAA;EUR;5;Vendita;54,27',
        ),
      })
    await desk.getByText('Lotti in foto da verificare: 1').waitFor()
    assert.match(await desk.innerText(), /Solo CSV/u)
    assert.match(await desk.innerText(), /0 corrispondenze/u)
    await page.locator('.desk-links').getByText('Chiusure').click()
    await desk.getByLabel(/Riprendi solo il valore titoli/).selectOption('0')
    assert.equal(await desk.locator('[name=securities]').inputValue(), '60,00')
    for (const key of ['cash', 'cashUsd', 'cashFx'])
      assert.equal(await desk.locator(`[name=${key}]`).inputValue(), '')
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `${engine.name()} ${width}px`,
      )
    }
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('meridian.v1'))), book)
    const dividend = {
      symbol: lot.symbol,
      name: stock.name,
      currency: 'EUR',
      qty: 5,
      price: 1,
      fee: 0.25,
      fx: 1,
      cash: 4.75,
      realized: 4.75,
      type: 'Dividendo',
      date: '2024-01-04',
      tactical: false,
      note: '',
    }
    const mixed = {
      ...book,
      trades: [dividend],
      asOf: dividend.date,
      accounting: {
        closings: [
          { date: '2023-12-31', securities: 59, cash: 1, flow: 0 },
          { date: '2024-01-02', securities: 60, cash: 2, flow: 0 },
        ],
      },
    }
    await page.setViewportSize({ width: 1440, height: 844 })
    await page.evaluate((data) => localStorage.setItem('meridian.v1', JSON.stringify(data)), mixed)
    await page.reload()
    await nav.filter({ hasText: 'Contabilità' }).click()
    const results = desk.locator('section').first()
    assert.match(await results.innerText(), /4,27 €/u)
    assert.match(await results.innerText(), /4,75 €/u)
    assert.match(await desk.locator('#account-dividends').innerText(), /4,75 €/u)
    await period.selectOption('2024-01')
    assert.match(await desk.innerText(), /Periodo parziale/u)
    assert.match(await results.innerText(), /4,75 €/u)
    assert.doesNotMatch(await results.innerText(), /4,27 €/u)
    assert.deepEqual(errors, [])
    console.log(
      `${engine.name()}: demo, Diario → Riconciliazione, periodo, CSV, chiusura e layout verificati`,
    )
  } finally {
    await browser.close()
  }
}
