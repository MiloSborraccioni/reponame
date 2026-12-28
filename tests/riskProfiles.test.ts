import test from 'node:test'
import assert from 'node:assert/strict'
import { clusters, risk } from '../src/riskLabModel.ts'
import { scenario, validRiskHypotheses, type Profile } from '../src/riskLabFactors.ts'
const profile: Profile = {
  name: 'Alfa',
  currency: 'EUR',
  date: '2025-01-01',
  source: 'Ipotesi',
  shares: { italy: 20 },
  betas: { usd: 1, oil: 0 },
}
test('shock comuni solo su coefficienti coperti; schema, unità e quote', () => {
  const data = { profiles: { 'MI:ALFA': profile }, shocks: { usd: -10, oil: 15 } }
  assert.ok(validRiskHypotheses(data))
  assert.ok(!validRiskHypotheses({ ...data, shocks: { ecb: 6 } }))
  assert.ok(
    !validRiskHypotheses({
      ...data,
      profiles: { 'MI:ALFA': { ...profile, shares: { italy: 80, china: 30 } } },
    }),
  )
  const m = scenario([100, 200, 100], [profile, { ...profile, betas: { oil: 1 } }, undefined], data.shocks)
  assert.equal(m.joint.amount, -10)
  assert.equal(m.joint.coverage, 0.25)
  assert.equal(m.mapped, 60)
})
test('gruppi indiretti e additività di volatilità ed ES con parità in coda', () => {
  assert.deepEqual(
    clusters(
      [
        [1, 0.8, 0.4],
        [0.8, 1, 0.9],
        [0.4, 0.9, 1],
      ],
      0.7,
    ),
    [[0, 1, 2]],
  )
  const m = risk(
    [
      [0.01, -0.02, 0.03],
      [0.02, -0.01, -0.06],
    ],
    [100, 100],
    95,
  )
  assert.ok(Math.abs(m.contributions.reduce((n, c) => n + c.es, 0) - m.es * m.nav) < 1e-9)
  assert.ok(Math.abs(m.contributions.reduce((n, c) => n + c.volatility!, 0) - m.volatility) < 1e-9)
})
