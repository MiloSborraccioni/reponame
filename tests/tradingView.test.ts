import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutAddress, layoutKey, savedLayout } from '../src/tradingView.ts'

test('il collegamento conserva il layout privato, non simbolo, intervallo o altri parametri', () => {
  for (const host of ['it.tradingview.com', 'www.tradingview.com', 'tradingview.com']) {
    const address = `https://${host}/chart/aBcd1234/`
    assert.equal(layoutAddress(` ${address}?symbol=MIL%3APRY&interval=15#area `), address)
    assert.equal(layoutAddress(address.slice(0, -1)), address)
  }
})

test('solo indirizzi HTTPS di layout TradingView, mai link a login, immagini o domini diversi', () => {
  for (const input of [
    'https://it.tradingview.com/chart/?symbol=ENR',
    'https://it.tradingview.com/accounts/signin/',
    'https://www.tradingview.com/x/aBcd1234/',
    'http://www.tradingview.com/chart/aBcd1234/',
    'https://www.tradingview.com.example.org/chart/aBcd1234/',
    'https://www.tradingview.com@other.example/chart/aBcd1234/',
    'https://example.org@www.tradingview.com/chart/aBcd1234/',
    'https://www.tradingview.com/chart/../',
    'https://www.tradingview.com/chart/aBcd1234/news/',
    'javascript:alert(1)',
  ])
    assert.equal(layoutAddress(input), '')
})

test('storage non disponibile o indirizzo non valido non impediscono l’apertura di TradingView', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabilitato')
    },
  })
  assert.equal(savedLayout(), '')
  let value = 'https://example.org/chart/abcd/'
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key: string) => (key === layoutKey ? value : null) },
  })
  assert.equal(savedLayout(), '')
  value = 'https://it.tradingview.com/chart/AbCd1234/'
  assert.equal(savedLayout(), value)
})
