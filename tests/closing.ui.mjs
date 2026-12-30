import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

// The browser and the portfolio are isolated. No subscription or live account.
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
      viewport: engine === webkit ? { width: 375, height: 812 } : { width: 1360, height: 950 },
    })
    page.setDefaultTimeout(5000)
    await page.clock.setFixedTime(new Date('2026-12-29T00:42:00Z'))
    const errors = []
    const queries = []
    let endOfDay = false
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const req = route.request()
      const { pathname } = new URL(req.url())
      if (pathname === '/') return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (pathname === '/api/minutes') errors.push('Intraday su mercato chiuso')
      if (pathname !== '/api/market') return route.fulfill({ status: 403, json: {} })
      if (req.method() === 'GET')
        return route.fulfill({ json: { market: true, eulerpool: true, privateOpening: true } })
      const query = req.postDataJSON()
      queries.push(query)
      if (query.action === 'officialSession')
        return route.fulfill({
          json: {
            prices: endOfDay
              ? [
                  {
                    source: 'Euronext',
                    code: 'PRY.MI',
                    isin: 'IT0004176001',
                    trade: { timestamp: Date.parse('2026-12-28T16:35:23Z'), price: 95 },
                  },
                ]
              : [],
            issues: [],
          },
        })
      if (query.action === 'eulerSessionGroup')
        return route.fulfill({ json: [{ code: 'ASML.AS', bars: [] }] })
      if (query.action === 'sessionGroup')
        return route.fulfill({
          json: [
            {
              code: 'ASML.AS',
              bars: [
                { date: '2026-12-24', close: 115 },
                { date: '2026-12-28', close: 125 },
              ],
            },
          ],
        })
      return route.fulfill({ status: 400, json: {} })
    })
    await page.addInitScript(() => {
      if (!localStorage.getItem('meridian.v1'))
        localStorage.setItem(
          'meridian.v1',
          JSON.stringify({
            demo: false,
            fx: 1.1,
            fxDate: '2026-12-01',
            asOf: '2026-12-01',
            quoteDate: '2026-12-01',
            stocks: [
              {
                name: 'ASML',
                symbol: 'ASML',
                exchange: 'AMS',
                currency: 'EUR',
                isin: 'NL0010273215',
                quantity: 2,
                cost: 70,
                price: 80,
                sector: 'Tech',
              },
            ],
            theses: {},
            snapshots: [],
            trades: [],
          }),
        )
    })
    await page.goto('https://meridian.test/')
    const activate = page.getByRole('button', { name: 'Attiva prezzi automatici', exact: true })
    const amount = page.locator('.flow-value > strong')
    await activate.waitFor()
    assert.match(await amount.innerText(), /160/)
    page.once('dialog', (d) => d.dismiss())
    await activate.click()
    assert.deepEqual(queries, [])
    page.once('dialog', (d) => d.accept())
    await activate.click()
    for (let i = 1; i <= 2; i++) {
      if (i === 2) await page.reload()
      await page.locator('.capital-source').filter({ hasText: '1/1 chiusura' }).waitFor()
      assert.match(await amount.innerText(), /250/)
      assert.deepEqual(
        queries.splice(0),
        ['eulerSessionGroup', 'sessionGroup'].map((action) => ({ action, codes: ['ASML.AS'], trade: false })),
      )
      assert.equal(
        await page.evaluate(() => JSON.parse(localStorage.getItem('meridian.v1')).stocks[0].price),
        80,
      )
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
    await page.locator('.leader-all').click()
    await page
      .getByText(/Chiusura EODHD · /)
      .first()
      .waitFor()
    await page.evaluate(() => {
      localStorage.removeItem('meridian.feed.v1')
      dispatchEvent(new StorageEvent('storage', { key: 'meridian.feed.v1' }))
    })
    await activate.waitFor()
    assert.equal(await page.getByText(/Chiusura EODHD · /).count(), 0)
    await page.evaluate(() => {
      const book = JSON.parse(localStorage.getItem('meridian.v1'))
      book.stocks.push({
        ...book.stocks[0],
        symbol: 'PRY',
        name: 'Prysmian',
        exchange: 'BIT',
        isin: 'IT0004176001',
      })
      const id = JSON.stringify(
        book.stocks.map((s) => [`${s.exchange}:${s.symbol}`, s.currency, s.name, s.isin]).sort(),
      )
      localStorage.setItem('meridian.v1', JSON.stringify(book))
      localStorage.setItem(
        'meridian.feed.v1',
        JSON.stringify({
          id,
          mapping: { 'AMS:ASML': 'ASML.AS', 'BIT:PRY': 'PRY.MI' },
          intraday: true,
          afterHours: true,
          allowLocal: false,
        }),
      )
    })
    await page.reload()
    await page.locator('.price-gaps').filter({ hasText: '1/2 prezzi verificati' }).waitFor()
    assert.match(await amount.innerText(), /320/)
    const reads = queries.length
    await page.getByText('Mostra stima mista per questa sessione').click()
    assert.match(await amount.innerText(), /410/)
    await page.getByText('Torna all’archivio').click()
    assert.match(await amount.innerText(), /320/)
    assert.equal(queries.length, reads)
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('meridian.feed.v1')).allowLocal),
      false,
    )
    endOfDay = true
    await page.reload()
    await page.locator('.price-gaps').filter({ hasText: 'PRY 17:35:23 Roma' }).waitFor()
    assert.match(await amount.innerText(), /320/)
    await page.getByText('Mostra stima mista per questa sessione').click()
    assert.match(await amount.innerText(), /440/)
    await page
      .locator('.capital-source[data-mode="mixed"]')
      .filter({ hasText: '1 ultimo scambio Euronext' })
      .waitFor()
    await page.evaluate(() => {
      const key = 'meridian.feed.v1'
      const feed = JSON.parse(localStorage.getItem(key))
      localStorage.setItem(key, JSON.stringify({ ...feed, allowLocal: true, estimateFromTrades: true }))
    })
    await page.reload()
    await page
      .locator('.capital-source[data-mode="mixed"]')
      .filter({ hasText: '1 ultimo scambio Euronext' })
      .waitFor()
    assert.match(await amount.innerText(), /440/)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await page.locator('.leader-all').click()
    await page
      .getByText(/Stima · Ultimo scambio Euronext · .*17:35:23 Roma/)
      .first()
      .waitFor()
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('meridian.v1')).stocks[1].price),
      80,
    )
    assert.deepEqual(errors, [])
    console.log(engine.name(), '01:42 Roma: consenso, fallback, controvalore, riapertura e revoca OK')
  } finally {
    await browser.close()
  }
}
