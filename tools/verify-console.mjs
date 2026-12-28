import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

// Test the actual single-file bundle, with an isolated demo book and no network.
// A page-width assertion alone misses text painted over the next reading in WebKit.
for (const engine of [webkit, chromium]) {
  const browser = await engine.launch()
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === 'https://meridian.test/')
        return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (url === 'https://meridian.test/api/market') return route.fulfill({ json: { preview: true } })
      return route.fulfill({ status: 503, json: {} })
    })
    await page.goto('https://meridian.test/')
    const cells = page.locator('.signal-cell')
    await cells.first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await cells.count(), 6)
    for (const width of [320, 375, 390, 393, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      const issues = await cells.evaluateAll((cells) => {
        const issues = []
        const rail = cells[0].parentElement
        if (document.documentElement.scrollWidth > innerWidth) issues.push('page overflow')
        for (const cell of cells) {
          const box = cell.getBoundingClientRect()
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
    await page.setViewportSize({ width: 390, height: 844 })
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
    assert.deepEqual(errors, [])
    console.log(`${engine.name()}: 8 viewport, 6 serie BCE, selezione Macro OK`)
  } finally {
    await browser.close()
  }
}
