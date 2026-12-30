// Exercise the production bundle without reaching private assets, accounts or market services.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const stock = {
  name: 'Alfa',
  symbol: 'AAA',
  exchange: 'MIL',
  currency: 'EUR',
  quantity: 5,
  cost: 10,
  price: 12,
  sector: 'Test',
  opened: '2024-01-02',
}
const lot = { ...stock, symbol: 'MIL:AAA', ticker: 'AAA', qty: 5, price: 11 }
const book = {
  demo: false,
  stocks: [stock],
  fx: 1,
  fxDate: stock.opened,
  asOf: '2024-02-01',
  theses: {},
  snapshots: [],
  trades: [
    {
      type: 'Dividendo',
      cash: 3,
      realized: 3,
      fee: 2,
      price: 1,
      qty: 5,
      currency: 'EUR',
      symbol: lot.symbol,
      name: lot.name,
      fx: 1,
      tactical: false,
      note: 'Cedola',
      date: '2024-02-01',
    },
  ],
  activity: {
    open: [{ ...lot, dayEUR: 1, change: 1.69 }],
    closed: [
      { ...lot, opened: '2022-01-12', closed: '2023-12-28', exit: 11, realized: 4.27, returnPct: 8.54 },
    ],
  },
}

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: true })
    page.setDefaultTimeout(7000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === 'https://meridian.test/')
        return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (url === 'https://meridian.test/api/market')
        return route.fulfill({ json: { preview: true, market: false } })
      return route.fulfill({ status: 503, json: {} })
    })
    await page.addInitScript((data) => {
      if (!localStorage.getItem('meridian.v1')) localStorage.setItem('meridian.v1', JSON.stringify(data))
    }, book)
    const nav = page.locator('.studio-nav nav button[data-mobile]').filter({ hasText: 'Diario' })
    const diary = page.locator('.diary')
    const moves = diary.locator('.diary-move')
    const replay = diary.getByRole('slider')
    const total = diary.locator('.lot-total')
    const button = (name) => diary.getByRole('button', { name, exact: true })
    const layout = async () => {
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 844 })
        const spill = await diary.evaluate((root) =>
          [
            ...root.querySelectorAll(
              '.panel, .diary-move > summary, .diary-holding, .diary-summary, .lot-tabs, .lot-months button',
            ),
          ]
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.className),
        )
        assert.deepEqual(spill, [], `${engine.name()} ${width}px`)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
    }
    await page.goto('https://meridian.test/')
    await nav.click()
    await diary.getByText('4 voci · Tutte le fonti').waitFor()
    assert.match(await total.innerText(), /4,27 €/)
    assert.equal(await moves.count(), 4)
    await replay.press('Home')
    assert.match(await replay.getAttribute('aria-valuetext'), /2022/)
    await replay.press('End')
    await button('Con dividendi').click()
    assert.match(await replay.getAttribute('aria-valuetext'), /7,27 €/)
    await button('Dall’inizio').click()
    assert.match(await moves.first().innerText(), /2022/)
    await moves.first().locator('summary').first().click()
    await moves.first().locator('.lot-card summary').click()
    await layout()
    await diary.getByLabel('Mese', { exact: true }).selectOption('2023-12')
    assert.equal(await moves.count(), 1)
    assert.equal(await replay.getAttribute('aria-valuemax'), '1')
    const downloading = page.waitForEvent('download')
    await button('Esporta selezione').click()
    const download = await downloading
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'))
    assert.equal(exported.entries.length, 1)
    assert.equal(exported.entries[0].source, 'Investing.com')
    assert.equal(exported.totalsEUR.cash, null)
    await diary.getByLabel('Fonte del diario').selectOption('manual')
    assert.equal(await moves.count(), 1)
    assert.match(await moves.first().innerText(), /Dividendo/)
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('meridian.v1'))), book)
    for (const qty of [2, 3]) {
      await button('Registra operazione').click()
      const form = page.locator('form').filter({ has: page.locator('[name=qty]') })
      await form.locator('select').first().selectOption('MIL:AAA')
      await form.locator('select').last().selectOption('Vendita')
      await form.locator('[name=date]').fill('2024-03-01')
      await form.locator('[name=qty]').fill(String(qty))
      await form.locator('[name=price]').fill('14')
      await form.locator('[name=fee]').fill('1')
      await form.getByText('Verifica operazione').click()
      await form.getByText('Conferma registrazione').click()
      await diary.getByText(`${qty + 3} voci · Tutte le fonti`).waitFor()
      assert.match(await total.innerText(), qty === 2 ? /11,27 €/ : /22,27 €/)
      assert.match(await moves.last().innerText(), /2022/)
      await button('Vendite').click()
      assert.equal(await moves.count(), qty)
      await button(`Aperte · ${qty === 2 ? 1 : 0}`).click()
      if (qty === 2) assert.match(await diary.locator('.diary-holding').innerText(), /3 × 12 EUR/)
      else assert.equal(await diary.locator('.diary-holding').count(), 0)
      await diary.locator('.diary-archive > summary').click()
      assert.match(await diary.locator('.lot-card').innerText(), /5 × 10,00 EUR/)
      await layout()
      await button('Cronologia').click()
    }
    await page.setViewportSize({ width: 1440, height: 844 })
    await page.reload()
    await nav.click()
    await diary.getByText('6 voci · Tutte le fonti').waitFor()
    assert.equal(await replay.getAttribute('aria-valuemax'), '5')
    assert.deepEqual(errors, [])
    console.log(
      `${engine.name()}: storico, filtri, Replay, export, vendita parziale e totale, riapertura del Diario e layout OK`,
    )
  } finally {
    await browser.close()
  }
}
