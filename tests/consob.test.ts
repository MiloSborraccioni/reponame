import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { maxFileSize, readConsob } from '../server/consob.ts'

const nl = 'NL00150001Q9'
const it = 'IT0003128367'
const today = '2025-01-04'

// Synthetic records; match the three original sheets, bilingual header,
// optional LEIs and Excel's numeric (already percent) position values.
function fixture() {
  const strings = new Map<string, number>()
  function sheet(rows: (string | number | null)[][]) {
    const content = rows.map((row, i) => {
      const cells = row.map((value, j) => {
        const ref = `${'ABCDEFG'[j]}${i + 1}`
        if (value === null) return `<c r="${ref}"/>`
        if (typeof value === 'number')
          return `<c r="${ref}"${j === 6 ? ' s="1"' : ''} t="n"><v>${value}</v></c>`
        if (!strings.has(value)) strings.set(value, strings.size)
        return `<c r="${ref}" t="s"><v>${strings.get(value)}</v></c>`
      })
      return `<row r="${i + 1}">${cells.join('')}</row>`
    })
    return `<worksheet><sheetData>${content.join('')}</sheetData></worksheet>`
  }
  const header = [
    [
      'Detentore',
      'LEI del Detentore',
      'Emittente',
      "LEI dell'Emittente",
      'ISIN',
      'Perc. posizione netta corta',
      'Data della posizione',
    ],
    [
      'Position Holder',
      'LEI of Position Holder',
      'Share Issuer',
      'LEI of Share Issuer',
      'ISIN',
      'Net Short Position (%)',
      'Position Date',
    ],
  ]
  const names = [' Correnti - Current ', ' Storiche - Historic ', ' Pubb. Data - Pubb. Date ']
  const tabs = names.map((name, i) => `<sheet name="${name}" r:id="rId${i + 3}"/>`)
  const links = names.map((_, i) => `<Relationship Id="rId${i + 3}" Target="worksheets/sheet${i + 1}.xml"/>`)
  return {
    'xl/workbook.xml': `<workbook><workbookPr date1904="false"/><sheets>${tabs.join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${links.join('')}</Relationships>`,
    'xl/worksheets/sheet1.xml': sheet([
      ...header,
      ['Beta', 'LEI-B', 'Società NL', null, nl, 0.5, 45658],
      ['A &amp; B', 'LEI-A', 'Società NL', null, nl, 1.31, 45659],
      ['Gamma', null, 'Società NL', null, nl, 0.49, 45659],
    ]),
    'xl/worksheets/sheet2.xml': sheet([
      ...header,
      ['Beta', 'LEI-B', 'Società NL', null, nl, 0.47, 45351],
      ['Delta', null, 'Società IT', null, it, 0, 45658],
      ['Gamma', null, 'Società NL', null, nl, 0.75, 45658],
    ]),
    'xl/worksheets/sheet3.xml': sheet([['Date of publication'], ['Data di pubblicazione'], ['03/01/2025']]),
    'xl/sharedStrings.xml': `<sst>${Array.from(strings.keys(), (s) => `<si><t>${s}</t></si>`).join('')}</sst>`,
  }
}

function archive(parts: Record<string, string>) {
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])))
}

function read(parts: Record<string, string> = fixture()) {
  return readConsob(archive(parts), today)
}

test('PNC: ISIN NL, confine 0,50%, data Excel e data di pubblicazione separate', () => {
  const { published, byIsin } = read()
  assert.equal(published, '2025-01-03')
  assert.equal(byIsin.size, 2)
  const group = byIsin.get(nl)!
  assert.deepEqual(group.current, [
    { holder: 'A & B', issuer: 'Società NL', percent: 1.31, date: '2025-01-02' },
    { holder: 'Beta', issuer: 'Società NL', percent: 0.5, date: '2025-01-01' },
  ])
  assert.deepEqual(
    group.below.map((p) => [p.percent, p.date]),
    [
      [0.49, '2025-01-02'],
      [0.47, '2024-02-29'],
    ],
  )
  assert.equal(group.past[0].percent, 0.75)
  assert.equal(byIsin.get(it)?.current.length, 0)
  assert.equal(byIsin.get(it)?.below[0].percent, 0)
  assert.equal(byIsin.has('US0378331005'), false)
})

test('PNC: rifiuta file incompleti, incoerenti o modificati senza risultati parziali', () => {
  for (const [from, to] of [
    ['03/01/2025', '31/02/2024'],
    ['03/01/2025', '05/01/2025'],
    ['>45659<', '>45661<'],
    ['date1904="false"', 'date1904="true"'],
    ['worksheets/sheet1.xml', 'worksheets/sheet2.xml'],
    ['>1.31<', '>101<'],
    ['>1.31<', '><'],
    ['LEI-B', 'LEI-A'],
    [nl, 'NL00150001Q8'],
    ['>ISIN<', '>Ticker<'],
    ['r="E3"', 'r="F3"'],
    ['<sst>', '<!DOCTYPE sst><sst>'],
  ]) {
    const parts = Object.entries(fixture()).map(([k, v]) => [k, v.replaceAll(from, to)])
    assert.throws(() => read(Object.fromEntries(parts)), from)
  }
})

test('PNC: blocca HTML, ZIP tronchi, allegati eccessivi e forte espansione XML', () => {
  assert.throws(() => readConsob(strToU8('<!DOCTYPE html>'), today))
  assert.throws(() => readConsob(strToU8('PK'), today))
  const huge = archive(fixture())
  const oversized = new Uint8Array(maxFileSize + 1)
  oversized.set(huge)
  assert.throws(() => readConsob(oversized, today), /Formato PNC/)
  const many = Object.fromEntries(Array.from({ length: 33 }, (_, i) => [`extra${i}`, '']))
  assert.throws(() => read({ ...fixture(), ...many }))
  const parts = fixture()
  parts['xl/worksheets/sheet2.xml'] += ' '.repeat(300000)
  assert.throws(() => read(parts))
})

test('PNC: somma solo correnti, distingue storico e assenza; nessun invio o ISIN nei link', async (t) => {
  const css = registerHooks({
    load(url, context, next) {
      return url.endsWith('/consob.css')
        ? { format: 'module', shortCircuit: true, source: '' }
        : next(url, context)
    },
  })
  t.after(() => css.deregister())
  const calls = t.mock.method(globalThis, 'fetch', () => assert.fail('Richiesta inattesa'))
  const { Consob, ConsobResult } = await import('../src/consob.tsx')
  const file = read()
  const view = (isin: string) => renderToStaticMarkup(createElement(ConsobResult, { file, isin }))
  assert.match(view(nl), /1,81%/)
  assert.match(view(nl), /Discese sotto lo 0,50% · 2/)
  assert.match(view(it), /non equivale a zero/)
  assert.match(view('US0378331005'), /Nessuna comunicazione/)
  const html = renderToStaticMarkup(createElement(Consob, { isin: nl }))
  assert.match(html, /pncpubbl\?download=/)
  assert.match(html, /short interest complessivo né il prestito titoli/)
  assert.doesNotMatch(html, /href="[^"]*NL00150001Q9/)
  assert.equal(calls.mock.callCount(), 0)
})
