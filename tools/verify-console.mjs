import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

// Test the actual single-file bundle, with an isolated demo book and no network.
// A page-width assertion alone misses text painted over the next reading in WebKit.
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      isMobile: true,
      hasTouch: true,
    })
    page.setDefaultTimeout(6000)
    let privateBook = false
    let subscriptionChecks = 0
    const queries = []
    const reviews = []
    const assisted = []
    const boards = []
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === 'https://meridian.test/')
        return route.fulfill({
          path: 'dist/index.html',
          contentType: 'text/html',
        })
      if (url === 'https://meridian.test/api/subscriptions') subscriptionChecks++
      if (url === 'https://meridian.test/api/analyst') {
        const request = route.request().postDataJSON()
        assisted.push(request)
        const drafts = Object.fromEntries(
          request.evidence.positions.map((_, i) => [
            `T${i + 1}`,
            {
              idea: `Tesi per T${i + 1}`,
              watch: 'Margine',
              invalid: 'Inversione',
            },
          ]),
        )
        return route.fulfill({
          json: {
            answer: JSON.stringify({
              summary: 'T1 ha il peso maggiore.',
              next: 'Controlla i ricavi.',
              drafts: request.evidence.task === 'followup' ? {} : drafts,
            }),
          },
        })
      }
      if (url === 'https://meridian.test/api/thesis') {
        reviews.push(route.request().postDataJSON())
        const review = {
          idea: 'Ipotesi',
          watch: 'Indicatori',
          invalid: 'Condizioni',
        }
        for (const field of ['comparison', 'growth', 'valuation', 'tactical', 'counter', 'next'])
          review[field] = 'Verifica di prova [P] [D]'
        return route.fulfill({ json: { review } })
      }
      if (url === 'https://meridian.test/api/market' && route.request().method() === 'POST') {
        const query = route.request().postDataJSON()
        if (query.action === 'europeResearch') {
          boards.push(query)
          return route.fulfill({
            json: {
              ...query,
              currency: 'EUR',
              warnings: [],
              through: '2026-02-10',
              basis: 'close',
              bars: ['2026-02-09', '2026-02-10'].map((date, i) => ({
                date,
                close: 100 + 25 * i,
                volume: 612,
              })),
            },
          })
        }
        if (['tradeBoard', 'europeBoard', 'europeCatalog'].includes(query.action)) {
          boards.push(query)
          const row = {
            currency: 'EUR',
            isin: '',
            volume: null,
            open: null,
            high: null,
            low: null,
            close: null,
            previous: null,
          }
          const sample =
            query.action === 'tradeBoard'
              ? {
                  trade: { price: 112, timestamp: Date.now() },
                  priorTrade: { price: 100, timestamp: Date.now() - 86400000 },
                }
              : { close: 125, previous: 100, volume: 612 }
          return route.fulfill({
            json: {
              exchange: query.exchange,
              date: '2026-02-10',
              prior: '2026-02-09',
              requested: '2026-02-10',
              issues: [],
              rows: [
                {
                  ...row,
                  ...sample,
                  ...(query.exchange === 'MI'
                    ? { code: 'PRY.MI', isin: 'IT0004176001', name: 'Prysmian' }
                    : { code: 'ASML.AS', isin: 'NL0010273215', name: 'ASML Holding' }),
                },
                { ...row, code: `XXX.${query.exchange}`, name: 'Senza confronto' },
              ],
            },
          })
        }
      }
      if (url === 'https://meridian.test/api/market')
        return route.fulfill({
          json: privateBook
            ? {
                market: true,
                privateOpening: true,
                six: true,
                capitalIq: true,
                ai: true,
              }
            : { market: false, preview: true },
        })
      if (url === 'https://meridian.test/api/research') {
        const query = route.request().postDataJSON()
        queries.push(query)
        const retrieved = Date.now()
        const base = { ...query, retrieved, partial: true }
        if (query.action === 'capitalIq')
          return route.fulfill({
            json: {
              ...base,
              currency: 'EUR',
              unit: 'EUR · scala di prova',
              rows: [
                { period: 'FY', revenue: 120, ebitda: 30, netIncome: null },
                { period: 'FY-1', revenue: 100, ebitda: 20, netIncome: 0 },
              ],
            },
          })
        if (query.mic !== 'XETR')
          return route.fulfill({
            status: 502,
            json: { error: 'Sede senza licenza' },
          })
        if (query.action === 'snapshot')
          return route.fulfill({
            json: {
              ...base,
              quality: 'DELAYED',
              last: { timestamp: retrieved - 3600000, value: 43.21 },
              bid: null,
              ask: null,
            },
          })
        return route.fulfill({
          json: {
            ...base,
            bars: [
              { date: '2026-02-09', close: 21, volume: 100 },
              { date: '2026-02-10', close: 22, volume: 200 },
            ],
          },
        })
      }
      return route.fulfill({ status: 503, json: {} })
    })
    await page.goto('https://meridian.test/')
    const cells = page.locator('.signal-cell')
    await cells.first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await cells.count(), 6)
    const screenshots = process.env.CONSOLE_SCREENSHOTS
    for (const width of [320, 375, 390, 393, 430, 768, 1024, 1100, 1440]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1024 : 844,
      })
      if (screenshots && engine === webkit && [320, 390, 768, 1100, 1440].includes(width))
        await page.screenshot({
          path: `${screenshots}/meridian_flussi_${width}.png`,
          animations: 'disabled',
        })
      const issues = await cells.evaluateAll((cells) => {
        const issues = []
        const chart = document.querySelector('.flow-art').getBoundingClientRect()
        const dots = document.querySelectorAll('.flow-docks i')
        for (const [i, dot] of dots.entries()) {
          const box = dot.getBoundingClientRect()
          if (
            Math.abs(chart.right - box.left - box.width / 2) > 2 ||
            Math.abs(chart.top + (chart.height * (i + 0.5)) / dots.length - box.top - box.height / 2) > 2
          )
            issues.push('flusso non allineato al titolo')
        }
        const labels = document.querySelector('.leader-labels')
        if (labels.offsetWidth !== document.querySelector('button.leader').offsetWidth)
          issues.push('colonne non allineate')
        const rail = cells[0].parentElement
        if (document.documentElement.scrollWidth > innerWidth) issues.push('page overflow')
        const brand = document.querySelector('.brand').getBoundingClientRect()
        if (brand.right > document.querySelector('.tools').getBoundingClientRect().left + 1)
          issues.push('brand overlaps toolbar')
        for (const cell of cells) {
          const box = cell.getBoundingClientRect()
          for (const el of cell.querySelectorAll('time, small')) {
            if (el.offsetHeight > parseFloat(getComputedStyle(el).lineHeight) + 1)
              issues.push(`wrapped: ${el.textContent}`)
          }
          if (innerWidth <= 430 && Math.abs(box.width - rail.clientWidth) > 1)
            issues.push('incomplete mobile slot')
          const lines = []
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          const range = document.createRange()
          while (walker.nextNode()) {
            if (!walker.currentNode.textContent.trim()) continue
            range.selectNodeContents(walker.currentNode)
            lines.push(...range.getClientRects())
          }
          for (const [i, r] of lines.entries()) {
            if (
              r.left < box.left - 1 ||
              r.right > box.right + 1 ||
              r.top < box.top - 1 ||
              r.bottom > box.bottom + 1
            )
              issues.push(`outside slot: ${cell.innerText}`)
            if (
              lines
                .slice(0, i)
                .some(
                  (other) =>
                    Math.min(r.right, other.right) - Math.max(r.left, other.left) > 1 &&
                    Math.min(r.bottom, other.bottom) - Math.max(r.top, other.top) > 1,
                )
            )
              issues.push(`overlap: ${cell.innerText}`)
          }
        }
        return issues
      })
      assert.deepEqual(issues, [], `${engine.name()} ${width}px: ${issues.join('; ')}`)
    }
    const sections = page.locator('.studio-nav nav button[data-mobile]')
    assert.equal(await sections.count(), 13)
    await page.getByRole('button', { name: 'Riduci menu' }).click()
    for (let i = 12; i >= 0; i--) {
      const button = sections.nth(i)
      await button.click()
      await page
        .getByRole('main', {
          name: await button.getAttribute('aria-label'),
          exact: true,
        })
        .waitFor()
    }
    await page.getByRole('button', { name: 'Espandi menu' }).click()
    await sections.filter({ hasText: 'Portafoglio' }).click()
    const heat = page.locator('.positions-map')
    await heat.locator('.pm-tile').first().waitFor()
    assert.equal(await heat.getByRole('radio').count(), 12)
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      if (screenshots && engine === webkit)
        await page.screenshot({
          path: `${screenshots}/meridian_mappa_${width}.png`,
          animations: 'disabled',
        })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `Mappa ${width}`,
      )
    }
    await heat.locator('.pm-tile').nth(1).tap()
    assert.equal(await heat.getByLabel('Seleziona titolo').inputValue(), 'NASDAQ:MSFT')
    await heat.getByRole('button', { name: 'Dal carico' }).tap()
    assert.equal(await heat.locator('.pm-switch [aria-pressed="true"]').textContent(), 'Dal carico')
    await sections.filter({ hasText: 'Panoramica' }).tap()
    await page.setViewportSize({ width: 390, height: 844 })
    for (const [selector, title] of [
      ['.session-jump', 'Seduta'],
      ['.ask-meridian', 'Chiedi a Meridian'],
    ]) {
      await page.locator(selector).tap()
      await page.locator('dialog[open]').filter({ hasText: title }).waitFor()
      await page.locator('dialog button[aria-label="Chiudi"]').tap()
    }
    const map = page.locator('.capital-map')
    const docks = map.locator('.flow-docks button')
    assert.equal(await docks.count(), 5)
    assert.match(await docks.first().textContent(), /ASML/)
    await docks.last().tap()
    assert.equal(await map.locator('.flow-members button').count(), 9)
    await map.getByText('Torna alla distribuzione').tap()
    await map.getByRole('button', { name: 'Settori' }).tap()
    assert.match(await docks.first().textContent(), /Tecnologia/)
    await docks.first().tap()
    await map.locator('.flow-members').getByText('Microsoft').tap()
    await page.locator('dialog[open]').filter({ hasText: 'Microsoft' }).waitFor()
    await page.locator('dialog button[aria-label="Chiudi"]').tap()
    await page.getByText('Impatto €', { exact: true }).tap()
    assert.match(await page.locator('.session-movers').innerText(), /2\.046,52 €/)
    await page.getByRole('button', { name: 'Nascondi importi' }).tap()
    assert.equal(await map.count(), 0)
    assert.doesNotMatch(await page.locator('.bridge').innerText(), /€/)
    await page.getByRole('button', { name: 'Mostra importi' }).tap()
    await map.waitFor()
    const rail = page.locator('.signal-track')
    await rail.evaluate((el) => {
      el.scrollLeft = 0
    })
    for (let i = 1; i <= 6; i++) {
      await page.getByRole('button', { name: 'Indicatore successivo' }).click()
      await page.waitForFunction(
        (index) => {
          const el = document.querySelector('.signal-track')
          return Math.abs(el.scrollLeft - index * el.clientWidth) < 2
        },
        i % 6,
        { timeout: 2500 },
      )
    }
    await page.getByRole('button', { name: 'Indicatore precedente' }).click()
    await cells.last().click()
    await page.locator('.ms-strip button[aria-pressed="true"]').filter({ hasText: 'EUR/CHF' }).waitFor()
    // Reproduce the extra status row above the private dashboard, including a long error.
    privateBook = true
    await page.evaluate(() => {
      localStorage.setItem(
        'meridian.v1',
        JSON.stringify({
          demo: false,
          fx: 1.1,
          fxDate: '2025-01-02',
          asOf: '2025-01-02',
          quoteDate: '2025-01-02',
          stocks: ['AAA', 'BBB', 'CCC', 'DDD'].map((symbol, i) => ({
            name: symbol,
            symbol,
            exchange: 'MIL',
            currency: 'EUR',
            quantity: 10000,
            cost: 80,
            price: 85 + i * 35,
            sector: 'Test',
          })),
          theses: {},
          snapshots: [],
          trades: [],
        }),
      )
    })
    await page.reload()
    const subscriptions = page.locator('.sub-monitor > summary')
    await subscriptions.filter({ hasText: 'Controllo non riuscito' }).waitFor()
    await page.locator('.capital-source[data-mode="archive"]').waitFor()
    if (screenshots && engine === webkit)
      await page.screenshot({
        path: `${screenshots}/meridian_flussi_archivio.png`,
      })
    await subscriptions.tap()
    await page.locator('.sub-monitor[open]').waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await subscriptions.tap()
    await page.locator('.ask-meridian').tap()
    const assistant = page.locator('.ma-panel')
    await assistant.getByText('Analisi completa').waitFor()
    assert.deepEqual(assisted, [])
    await page.setViewportSize({ width: 320, height: 740 })
    await assistant.getByRole('button', { name: 'Tesi', exact: true }).tap()
    await assistant.getByText('Analizza con OpenAI').tap()
    await assistant.getByText('Sintesi OpenAI').waitFor()
    assert.equal(assisted.length, 1)
    assert.equal(assisted[0].evidence.task, 'theses')
    assert.equal(assisted[0].evidence.positions.length, 4)
    assert.doesNotMatch(JSON.stringify(assisted), /AAA|BBB|CCC|DDD|10000/)
    await assistant.getByText('Tesi per MIL:DDD').waitFor()
    await assistant.getByText(/Salva bozze mancanti · 4/).waitFor()
    assert.ok(
      await assistant.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth &&
          el.closest('dialog').scrollWidth <= el.closest('dialog').clientWidth,
      ),
    )
    await assistant.getByText('Nuova analisi').tap()
    await assistant.getByText(/Riapri ultima analisi/).tap()
    await assistant.getByText('Sintesi OpenAI').waitFor()
    await assistant.getByText('Nuova analisi').tap()
    await assistant.getByRole('button', { name: 'Rischio', exact: true }).tap()
    await assistant.getByText('Solo dati e calcoli').tap()
    await assistant.getByText('Stress del paniere').waitFor()
    await assistant.getByText(/Nessuna simulazione/).waitFor()
    assert.equal(assisted.length, 1)
    await assistant.getByText('Chiedi sui dati già raccolti').tap()
    await assistant.getByLabel('Domanda sui risultati').fill('Quale posizione pesa di più?')
    await assistant.getByText('Chiedi a OpenAI').tap()
    await assistant
      .locator('.ma-follow')
      .getByText(/MIL:DDD ha il peso maggiore/)
      .waitFor()
    assert.equal(assisted.length, 2)
    assert.equal(assisted[1].evidence.task, 'followup')
    await assistant.getByText('Nuova analisi').tap()
    await page.setViewportSize({ width: 390, height: 844 })
    await page
      .getByRole('textbox', { name: 'Chiedi a Meridian' })
      .fill('Fammi le tesi di tutti i titoli in portafogli')
    await page.getByRole('button', { name: 'Prepara tutte le tesi' }).click()
    const panel = page.locator('.committee-theses')
    await panel.getByText(/4\/4 bozze pronte/).waitFor()
    assert.equal(await panel.locator(':scope > details').count(), 4)
    await panel.getByText('Anteprima AI · tutte le tesi').click()
    await panel.getByText(/testo per OpenAI/).click()
    const input = await panel.locator('pre').innerText()
    assert.doesNotMatch(input, /AAA|BBB|CCC|DDD|10000/)
    assert.deepEqual(reviews, [])
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      'Comitato',
    )
    await panel.getByRole('button', { name: /Confermo e invio a OpenAI/ }).click()
    await panel.getByText(/Revisioni completate/).waitFor()
    assert.deepEqual(reviews, [{ input, shareDraft: true, shareReports: false, consent: true }])
    const committeeInput = page.locator('.cm-online textarea').first()
    await committeeInput.fill('Scrivi le tesi per tutte le posizioni in portafoglio')
    await committeeInput.press('Enter')
    await panel.getByText(/4\/4 bozze pronte/).waitFor()
    await panel.getByText('Anteprima AI · tutte le tesi').waitFor()
    assert.equal(reviews.length, 1)
    await page.setViewportSize({ width: 1440, height: 900 })
    await sections.filter({ hasText: 'Mercati' }).click()
    await page.locator('.mt-route').getByRole('button', { name: 'Europa' }).click()
    const europe = page.locator('.euro-board')
    assert.deepEqual(boards, [])
    await europe.getByText('Scambi gratuiti').click()
    await europe.getByText('1/2 scambi').waitFor()
    await europe.getByText(/Importa riferimenti NextHistory/).click()
    await europe.getByText(/Due CSV BRED_LST_MTA/).waitFor()
    await page.setViewportSize({ width: 320, height: 700 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1440, height: 900 })
    const listings = europe.locator(':scope > details')
    await europe.getByRole('searchbox').fill('pry')
    assert.equal(await listings.count(), 1)
    assert.match(await listings.innerText(), /\+12,00%/)
    await europe.getByRole('searchbox').fill('')
    await europe.getByLabel('Vista').selectOption('missing')
    assert.match(await listings.innerText(), /XXX.MI/)
    await europe.getByLabel('Vista').selectOption('name')
    assert.equal(await europe.getByText(/Chiusure · fino/).count(), 0)
    await europe.getByRole('combobox', { name: 'Piazza' }).selectOption('AS')
    await europe.getByText(/Solo catalogo/).click()
    await europe.getByText(/prezzi di listino non richiesti/).waitFor()
    await europe.getByRole('searchbox').fill('NL0010273215')
    assert.equal(await listings.count(), 1)
    assert.equal(
      boards.some((b) => b.action === 'europeBoard' || b.action === 'europeResearch'),
      false,
    )
    await europe.getByRole('searchbox').fill('')
    await europe.getByText(/Chiusure · fino/).click()
    await europe.getByText('1/2 chiusure').waitFor()
    await europe.getByText(/Senza due chiusure · 1/).click()
    assert.match(await europe.locator('details').innerText(), /XXX.AS/)
    await europe.getByLabel('Vista').selectOption('name')
    await europe.getByText('ASML Holding').click()
    await europe.getByText(/Volume 612/).waitFor()
    await europe.getByRole('button', { name: 'Storico · 1 credito' }).click()
    await europe.getByRole('slider', { name: /Esplora le sedute di ASML/ }).waitFor()
    assert.deepEqual(
      boards.filter((b) => b.exchange !== 'AS' || b.action !== 'tradeBoard'),
      [
        { action: 'tradeBoard', exchange: 'MI' },
        { action: 'europeCatalog', exchange: 'AS' },
        { action: 'europeBoard', exchange: 'AS' },
        { action: 'europeResearch', exchange: 'AS', code: 'ASML.AS', isin: 'NL0010273215', kind: 'history' },
      ],
    )
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `Europa ${width}`,
      )
      assert.deepEqual(
        await page
          .locator('.mt-route button')
          .evaluateAll((buttons) =>
            buttons.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent),
          ),
        [],
        `Mercati ${width}`,
      )
    }
    await page.locator('.mt-route').getByRole('button', { name: 'Fonti' }).click()
    await page.locator('.providers button').filter({ hasText: 'S&P Capital IQ' }).click()
    await page.getByRole('button', { name: 'Apri Titoli' }).click()
    const isin = 'CH0012221716'
    await page.getByPlaceholder('Es. IT0003128367').fill(isin)
    const desk = page.locator('.research-desk')
    await desk.locator('summary').filter({ hasText: 'SIX Web API' }).click()
    await desk.getByLabel('Sede SIX').selectOption('XETR')
    await desk.locator('summary').filter({ hasText: 'S&P Capital IQ' }).click()
    assert.deepEqual(queries, [])
    await desk.getByText('Prezzi · EUR').click()
    await desk.getByText(/Nessuno scambio verificato/).waitFor()
    assert.match(await desk.locator('.research-prices').innerText(), /43,21/)
    await desk.getByText('Storico · fino a 5 anni').click()
    await desk.getByRole('slider').waitFor()
    await desk.getByText('Bilanci · 5 esercizi').click()
    await desk.getByText(/5\/15 dati/).waitFor()
    assert.match(await desk.innerText(), /\+20,00%/)
    assert.match(await desk.locator('tbody').innerText(), /25,00%\s+—/)
    const listing = { isin, mic: 'XETR', currency: 'EUR' }
    assert.deepEqual(queries, [
      { ...listing, action: 'snapshot' },
      { ...listing, action: 'history' },
      { isin, action: 'capitalIq' },
    ])
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `Ricerca ${width}px`,
      )
    }
    await desk.getByLabel('Sede SIX').selectOption('XFRA')
    assert.equal(await desk.locator('.research-prices,.radar-chart').count(), 0)
    await desk.getByText('Prezzi · EUR').tap()
    await desk.getByText(/Sede senza licenza/).waitFor()
    assert.equal(await desk.locator('table').count(), 1)
    await page.getByPlaceholder('Es. IT0003128367').fill('CH0038863350')
    assert.equal(await desk.locator('table,[role="alert"]').count(), 0)
    assert.equal(queries.length, 4)
    assert.equal(subscriptionChecks, 1, 'La navigazione non deve rilanciare la verifica degli abbonamenti')
    assert.deepEqual(errors, [])
    console.log(
      `${engine.name()}: 9 viewport, 13 sezioni, 6 serie BCE, Macro, Seduta, comandi, tesi e consenso, flussi del capitale, mappa posizioni, privacy, abbonamenti, Europa, SIX e Capital IQ OK`,
    )
  } finally {
    await browser.close()
  }
}
