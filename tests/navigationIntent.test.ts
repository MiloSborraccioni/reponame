import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../api/analyst.ts'
import { localDestination, matchHoldings, parseDestination } from '../src/navigationIntent.ts'

test('destinazioni italiane senza rete, niente modifica e nessuna scelta arbitraria fra omonimi', () => {
  assert.equal(localDestination('Mostrami i grafici di Engie'), 'grafico')
  assert.equal(localDestination('Mostrami lo storico dei prezzi di ABB'), 'fondamentali')
  assert.equal(localDestination('Bilanci e flussi di cassa di Nestlé'), 'bilanci')
  assert.equal(localDestination('Storico e bilanci di ABB'), 'fondamentali')
  assert.equal(localDestination('Bilanci di ABB'), 'bilanci')
  const abb = { symbol: 'ABJ', name: 'ABB Ltd' }
  assert.deepEqual(matchHoldings([abb], 'Bilanci di ABB'), [abb])
  assert.equal(localDestination('Analisi fondamentale di Prysmian'), 'fondamentali')
  assert.equal(localDestination('Come è andata oggi?'), 'seduta')
  assert.equal(localDestination('Apri la contabilità'), 'contabilita')
  assert.equal(localDestination('Vendi AMD'), 'nessuna')
  const rows = [
    { symbol: 'ASML', name: 'ASML Holding' },
    { symbol: 'ASML', name: 'ASML ADR' },
  ]
  assert.equal(matchHoldings(rows, 'mostrami ASML').length, 2)
  assert.equal(matchHoldings(rows, 'ASMLX').length, 0)
  const su = { symbol: 'SU', name: 'Schneider Electric' }
  assert.deepEqual(matchHoldings([su, ...rows], 'grafico su ASML'), rows)
  assert.deepEqual(matchHoldings([su, ...rows], 'grafico di SU'), [su])
  for (const value of ['non-json', '{"destination":"compra"}', '{"destination":"tesi","url":"external"}'])
    assert.equal(parseDestination(value), 'nessuna')
})

test('navigazione AI: richiede consenso, non trasmette portafoglio e ammette solo viste note', async (t) => {
  const original = { ...process.env }
  t.after(() => {
    process.env = original
  })
  process.env.OPENAI_API_KEY = 'fixture'
  const call = (consent: boolean) =>
    POST(
      new Request('http://localhost/api/analyst', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: 'andamento dei titoli',
          context: 'navigation',
          route: true,
          consent,
          portfolio: 'escluso',
        }),
      }),
    )
  let destination = 'portafoglio'
  const mock = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    assert.deepEqual(JSON.parse(body.input), { question: 'andamento dei titoli' })
    assert.equal(body.store, false)
    assert.equal(body.text.format.strict, true)
    return Response.json({
      model: 'test',
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ destination }) }] },
      ],
    })
  })
  assert.equal((await call(false)).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  assert.equal(parseDestination((await (await call(true)).json()).answer), 'portafoglio')
  destination = 'operazione'
  assert.equal(parseDestination((await (await call(true)).json()).answer), 'nessuna')
})
