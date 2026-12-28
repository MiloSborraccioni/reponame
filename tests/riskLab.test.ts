import assert from 'node:assert/strict'
import test from 'node:test'
import { align, correlations, factors, histories, risk, simulate } from '../src/riskLabModel.ts'

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-10, `${a} ≠ ${b}`)
const prices = Array.from({ length: 42 }, (_, i) => ({
  date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
  adjusted: 100,
}))

test('use adjusted EUR values only on dates with quotes and ECB rates; fixed FX is explicit', () => {
  const rates = prices.slice(1).map(({ date }, i) => ({ date, value: i ? 2 : 1 }))
  const sample = align([prices, prices], [true, false], rates, 63)
  assert.equal(sample.dates[0], prices[1].date)
  assert.equal(sample.returns[0][0], -0.5)
  assert.equal(sample.returns[1][0], 0)
  assert.equal(align([prices], [true], null, 63).returns[0][0], 0)
  assert.throws(() => align([prices.slice(2), prices], [true, false], rates, 63), /comuni/)
})

test('empirical loss quantile, fractional ES, peak-to-trough and recovery', () => {
  const r = risk([[0.1, -0.2, 0.25, -0.1, ...Array(26).fill(0)]], [100], 95)
  close(r.es, (0.2 + 0.05) / 1.5)
  close(r.varLoss, 0.1)
  close(r.drawdown, -0.2)
  assert.deepEqual([r.from, r.low, r.recovery], [1, 2, 3])
  const open = risk([[0.1, -0.1]], [100], 99)
  assert.equal(open.recovery, -1)
  close(open.volatility, Math.sqrt(0.02 * 252))
})

test('new weights affect portfolio returns, constant assets have undefined correlation', () => {
  const assets = [
    [0.1, -0.1],
    [-0.1, 0.1],
    [0, 0],
  ]
  close(correlations(assets)[0][1]!, -1)
  assert.equal(correlations(assets)[0][2], null)
  close(risk(assets, [1, 1, 1], 95).volatility, 0)
  close(risk(assets, [2, 1, 1], 95).daily[0], 0.025)
})

test('bounded deterministic scenarios compound and preserve percentile order', () => {
  const mesh = simulate(0.2)
  assert.deepEqual(mesh, simulate(0.2))
  assert.equal(mesh.length, 19)
  for (const slice of mesh)
    assert.deepEqual(
      slice,
      slice.toSorted((a, b) => a - b),
    )
  close(simulate(0, [0.01]).at(-1)![0], 1.01 ** 126 - 1)
})

test('coverage excludes blank inputs, not zeroes', () => {
  assert.deepEqual(factors([100, 200, 300], [{ share: 30 }, { beta: -2 }, { share: 0 }], 2), {
    mapped: 400,
    regional: 30,
    sensitive: 200,
    impact: -8,
  })
})

test('only explicit history codes are sent; failure stops further requests', async (t) => {
  const requests: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)))
    return Response.json(requests.length === 1 ? prices : [])
  })
  const signal = new AbortController().signal
  await assert.rejects(histories(['A.US', 'A.US'], signal))
  await assert.rejects(histories(['A.US', 'B.US', 'C.US'], signal), /B.US/)
  assert.deepEqual(requests, [
    { action: 'history', code: 'A.US' },
    { action: 'history', code: 'B.US' },
  ])
})
