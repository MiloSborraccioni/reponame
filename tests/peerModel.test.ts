import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, makeBook, readCSV, type Assumptions } from '../src/book.ts'
import { peerResearch, peerSelection, peerShock } from '../src/peerModel.ts'

const day = '2026-03-20'
const book = makeBook(
  readCSV(`symbol;exchange;name;currency;sector;cost;price;quantity
A;BIT;Alfa;EUR;Tecnologia;9;10;40
B;BIT;Beta;EUR;Consumi;12;10;30
A;NYSE;Altra;USD;Tecnologia;8;12;20
C;NYSE;Gamma;USD;Industria;7;12;6
D;BIT;Delta;EUR;Tecnologia;10;10;4`),
  1.2,
  day,
  day,
)
const stats = analyze(book)
const { rows } = stats
const keys = rows.map((s) => s.id)
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`)

test('il primo confronto privilegia il settore del maggior peso, non il simbolo', () => {
  assert.deepEqual(peerSelection(rows, []), [rows[0], rows[2]])
  assert.deepEqual(peerSelection(rows.slice(1), []), [rows[1], rows[2]])
  assert.deepEqual(peerSelection([], keys), [])
  assert.deepEqual(peerSelection(rows.slice(-1), []), [rows[4]])
})

test('scelte distinte, massimo quattro, prezzi aggiornati e sostituzione dei titoli usciti', () => {
  const ids = ['BIT:USCITO', keys[3], keys[3], ...keys]
  assert.deepEqual(peerSelection(rows, ids), [rows[3], rows[0], rows[1], rows[2]])
  const fresh = { ...rows[2], price: 13 }
  assert.deepEqual(peerSelection([rows[1], fresh, rows[4]], [keys[2], keys[0]]), [fresh, rows[4]])
})

test('shock composto anche fuori selezione; pesi, settore e punti sul totale di partenza', () => {
  const result = peerShock(stats, peerSelection(rows, []), -10, 20)
  const [eur, usd] = result.rows
  near(eur.sector, 64)
  near(usd.sector, 64)
  near(result.usdWeight, 20)
  near(eur.impact, -40)
  near(usd.pricePoints, -2)
  near(result.fx, 36)
  near(usd.impact, 16)
  near(usd.points, 1.6)
  near(result.group.impact, -24)
  near(result.rest.impact, -30 + 4.8 - 4)
  near(result.whole.points, -5.32)
  near(result.whole.points, result.group.points + result.rest.points)
})

test('nessun effetto valutario sui titoli in euro, zero e portafoglio interamente selezionato', () => {
  const pair = analyze({ ...book, stocks: book.stocks.slice(0, 2) })
  const result = peerShock(pair, pair.rows, 0, 20)
  assert.equal(result.usdWeight, 0)
  assert.equal(result.fx, 0)
  assert.equal(result.group.impact, 0)
  assert.equal(result.rest.points, 0)
  near(peerShock(pair, pair.rows, 10, -15).whole.points, 10)
  assert.equal(peerShock(stats, rows.slice(0, 4), 0, 0).whole.points, 0)
})

test('soglia e obiettivo sono distanze dal prezzo, non stime; esclude dati incoerenti', () => {
  const thesis = {
    target: '12,50',
    floor: '9',
    state: 'Valida',
    idea: 'Idea',
    watch: '',
    invalid: '',
    strategy: '',
    review: '',
  }
  function research(target: string, floor: string) {
    const theses = { [keys[0]]: { ...thesis, target, floor } }
    return peerResearch({ ...book, theses }, rows[0], day)
  }
  const r = research(thesis.target, thesis.floor)
  near(r.floor!.gap, -10)
  near(r.target!.gap, 25)
  near(r.ratio!, 2.5)
  assert.equal(research('10', '9').ratio, null)
  assert.equal(research('12', '11').ratio, null)
  assert.equal(r.valuation, null)
  assert.equal(research('7', '8').target, null)
  assert.equal(research('8', '8').floor, null)
  for (const raw of ['', '0', '-10', '1.200,00', 'Infinity', '0xFF']) {
    assert.equal(research(raw, '9').target, null)
  }
})

test('valore attuale dal modello salvato con data e fonte valide, mai dal solo obiettivo', () => {
  const model: Assumptions = {
    date: day,
    source: 'Bilancio 2025',
    years: 2,
    eps: 1,
    multiple: 12,
    growth: 10,
    discount: 10,
  }
  function valuation(changes: Partial<Assumptions>) {
    const models = { [keys[0]]: { ...model, ...changes } }
    return peerResearch({ ...book, models }, rows[0], day).valuation
  }
  const r = valuation({})!
  near(r.base.value, 12)
  near(r.base.gap, 20)
  near((model.eps * (1 + r.growth / 100) ** model.years * model.multiple) / 1.1 ** model.years, rows[0].price)
  near(valuation({ multiple: 10 })!.growth, model.growth)
  assert.ok(r.low.gap < 0 && r.high.gap > r.base.gap)
  for (const changes of [
    { date: '2026-02-30' },
    { date: '2026-03-21' },
    { source: ' ' },
    { eps: 0 },
    { discount: NaN },
    { multiple: 501 },
    { years: 0 },
    { growth: -91 },
  ]) {
    assert.equal(valuation(changes), null)
  }
})
