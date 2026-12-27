// Browser-only reader for the original PncPubbl.xlsx. No requests, uploads or storage.
import { XMLParser } from 'fast-xml-parser'
import { unzipSync } from 'fflate'
import { validIsin } from '../src/isin.ts'

export type Pnc = { holder: string; issuer: string; percent: number; date: string }
type Positions = { current: Pnc[]; below: Pnc[]; past: Pnc[] }
export type Publication = { published: string; byIsin: Map<string, Positions> }

const mib = 1024 * 1024
export const maxFileSize = 4 * mib
const limits = new Map([
  ['xl/workbook.xml', 65536],
  ['xl/_rels/workbook.xml.rels', 65536],
  ['xl/sharedStrings.xml', mib / 2],
  ['xl/worksheets/sheet1.xml', mib],
  ['xl/worksheets/sheet2.xml', 12 * mib],
  ['xl/worksheets/sheet3.xml', 65536],
])

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Formato PNC non riconosciuto o file incompleto.')
}

function workbook(data: Uint8Array) {
  check(data.length <= maxFileSize && data[0] === 80 && data[1] === 75)
  const sizes = new Map<string, number>()
  let total = 0
  const files = unzipSync(data, {
    // Check before fflate allocates its fixed output buffer. Ignore all unrelated parts.
    filter({ name, size, originalSize, compression }) {
      total += originalSize
      check(sizes.size < 32 && !sizes.has(name) && total <= 16 * mib)
      sizes.set(name, originalSize)
      const limit = limits.get(name)
      if (!limit) return false
      check(originalSize > 0 && originalSize <= limit && originalSize <= size * 100)
      check(compression === 8 || (compression === 0 && size === originalSize))
      return true
    },
  })
  const decoder = new TextDecoder('utf-8', { fatal: true })
  function xml(path: string) {
    check(files[path] && files[path].length === sizes.get(path))
    const text = decoder.decode(files[path])
    check(!text.includes('<!'))
    return text
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    maxNestedTags: 12,
    isArray: (name) => ['si', 'sheet', 'Relationship'].includes(name),
  })
  const book = parser.parse(xml('xl/workbook.xml'), true).workbook
  check(['false', '0', undefined].includes(book.workbookPr?.['@_date1904']))
  const links: Record<string, string>[] = parser.parse(xml('xl/_rels/workbook.xml.rels'), true).Relationships
    .Relationship
  // Never infer which positions are current merely from the ZIP order.
  const names = ['Correnti - Current', 'Storiche - Historic', 'Pubb. Data - Pubb. Date']
  check(book.sheets.sheet.length === names.length)
  for (const [i, name] of names.entries()) {
    const sheet = book.sheets.sheet[i]
    const link = links.find((l) => l['@_Id'] === sheet['@_r:id'])
    check(sheet['@_name'] === name && link?.['@_Target'] === `worksheets/sheet${i + 1}.xml`)
  }
  const shared: { t: string }[] = parser.parse(xml('xl/sharedStrings.xml'), true).sst.si
  const strings = shared.map(({ t }) => {
    check(typeof t === 'string' && t.length <= 512)
    return t.trim()
  })
  return (n: number) => rows(xml(`xl/worksheets/sheet${n}.xml`), strings)
}

// The historical sheet has >180,000 cells. Walk the publisher's flat row format
// without constructing a second XML tree on mobile. Reject gaps and unknown cells
// rather than silently returning a partial set of disclosures.
function* rows(xml: string, strings: string[]): Generator<string[], void> {
  const start = xml.indexOf('<sheetData>')
  check(start >= 0 && xml.trimEnd().endsWith('</worksheet>'))
  let offset = start + '<sheetData>'.length
  const row = /\s*<row r="(\d+)">/y
  const cell = /\s*<c r="([A-G])(\d+)"(?: s="\d+")?(?: t="([sn])"><v>([\d.]{1,16})<\/v><\/c>|\/>)/y
  const endRow = /\s*<\/row>/y
  const endSheet = /\s*<\/sheetData>/y
  for (let i = 1; i <= 50000; i++) {
    endSheet.lastIndex = offset
    if (endSheet.test(xml)) return
    row.lastIndex = offset
    check(row.exec(xml)?.[1] === String(i))
    cell.lastIndex = row.lastIndex
    const values: string[] = []
    let m
    while ((m = cell.exec(xml))) {
      const [, column, index, type, value] = m
      check(column === 'ABCDEFG'[values.length] && index === String(i))
      if (type === 's') {
        check(/^\d+$/.test(value) && strings[Number(value)] !== undefined)
        values.push(strings[Number(value)])
      } else {
        check(type === 'n' || column === 'B' || column === 'D')
        values.push(value ?? '')
      }
      offset = cell.lastIndex
    }
    endRow.lastIndex = offset
    check(endRow.test(xml))
    offset = endRow.lastIndex
    yield values
  }
  check(false)
}

function publicationDate(rows: Generator<string[], void>, today: string) {
  const lines = [...rows]
  check(lines.length === 3 && lines.every((line) => line.length === 1))
  const [english, italian, date] = lines
  check(english[0] === 'Date of publication' && italian[0] === 'Data di pubblicazione')
  check(/^\d\d\/\d\d\/\d{4}$/.test(date[0]))
  const [day, month, year] = date[0].split('/')
  const iso = `${year}-${month}-${day}`
  check(iso >= '2012-01-01' && iso <= today)
  check(new Date(iso).toISOString().slice(0, 10) === iso)
  return iso
}

export function readConsob(data: Uint8Array, today: string): Publication {
  const sheet = workbook(data)
  const published = publicationDate(sheet(3), today)
  const byIsin = new Map<string, Positions>()
  const holders = new Set<string>()
  for (const n of [1, 2]) {
    const lines = sheet(n)
    const headers = lines.next().value
    check(headers?.length === 7 && headers[0] === 'Detentore' && headers[2] === 'Emittente')
    check(
      headers[4] === 'ISIN' &&
        headers[5] === 'Perc. posizione netta corta' &&
        headers[6] === 'Data della posizione',
    )
    check(lines.next().value?.[5] === 'Net Short Position (%)')
    for (const [holder, lei, issuer, , isin, value, serial] of lines) {
      check(holder && issuer && validIsin(isin))
      // Excel serial dates (1900 system); percentages are already percentage points.
      check(/^\d{5}(?:\.0+)?$/.test(serial) && /^\d{1,3}(?:\.\d{1,2})?$/.test(value))
      const date = new Date((Number(serial) - 25569) * 86400000).toISOString().slice(0, 10)
      const percent = Number(value)
      check(date >= '2012-01-01' && date <= published && percent <= 100)
      const item = { holder, issuer, date, percent }
      const group: Positions = byIsin.get(isin) ?? { current: [], below: [], past: [] }
      if (percent < 0.5) group.below.push(item)
      else if (n === 2) group.past.push(item)
      else {
        const key = `${isin}:${lei || holder}`
        check(!holders.has(key))
        holders.add(key)
        group.current.push(item)
      }
      byIsin.set(isin, group)
    }
  }
  check(byIsin.size > 0)
  const newest = (a: Pnc, b: Pnc) => b.date.localeCompare(a.date)
  for (const { current, below, past } of byIsin.values()) {
    current.sort((a, b) => b.percent - a.percent)
    below.sort(newest)
    past.sort(newest)
  }
  return { published, byIsin }
}
