import type { Catalysts } from '../server/catalysts.ts'
import { analystModel } from './analystModel.ts'
import {
  analyze,
  calendarDate,
  fmt,
  pct,
  today,
  total,
  type Book,
  type Position,
  type Thesis,
} from './book.ts'
import { portfolioBrief, type Markets } from './brief.ts'
import { committeeEvidence } from './committee.ts'
import { reserveRound, type Usage } from './committeeRun.ts'
import { tokenUsage } from './committeeProtocol.ts'
import {
  councilLimit,
  panelSize,
  specialists,
  validAnswer,
  validHearing,
  type Company,
  type Decision,
  type Hearing,
  type Mandate,
  type Panel,
  type Verdict,
} from './councilProtocol.ts'
import { evidenceOf, investigateCompany } from './investment.ts'
import { validCode } from './market.ts'
import { marketData, MarketError, paceAnalysis } from './marketData.ts'
import { measuredFetch } from './meter.ts'
import { flag, reasons } from './priorities.ts'
import { rotationEvidence } from './rotation.ts'
import { rotationSession } from './rotationData.ts'
import { archivedPriceDate } from './thesisEvidence.ts'
import { parseRule } from './thesisMonitor.ts'

export type CouncilInput = {
  book: Book
  rows: Position[]
  codes: Record<string, string>
  markets: Markets
  feeds: { market: boolean; eulerpool: boolean }
}
export type Options = {
  question: string
  shareTheses: boolean
  events: boolean
  sectors: boolean
}
export const defaultQuestion =
  'Quali tesi vanno riviste per prime? Proponi per ogni titolo una tesi verificabile, i rischi e la prossima verifica.'
export type Group = {
  mandate: Mandate
  panel: Partial<Panel>
  verdict?: Verdict
}
export type Minutes = {
  book: Book
  at: number
  ids: Record<string, string>
  gaps: string[]
  groups: Group[]
  usage: Usage[]
}

function clip(s: string, n: number) {
  return s.length <= n ? s : s.slice(0, n - 13) + '… [estratto]'
}
export function previousText(t?: Thesis) {
  if (!t || !(t.idea || t.watch || t.invalid)) return ''
  return `Ipotesi: ${clip(t.idea, 950)}\nIndicatori: ${clip(t.watch, 950)}\nInvalidazione: ${clip(t.invalid, 950)}`
}
function macro({ indicators, headlines }: Markets, day: string) {
  return clip(
    [
      ...indicators
        .filter((i) => calendarDate(i.date) && i.date <= day)
        .slice(0, 6)
        .map(
          (i) =>
            `BCE ${i.date}: ${i.name} ${i.value}${i.unit === '%' ? '' : ' ' + i.unit}${i.change ? ', variazione ' + i.change : ''}`,
        ),
      ...headlines
        .filter((h) => calendarDate(h.date) && h.date <= day)
        .slice(0, 2)
        .map((h) => `Solo titolo ${h.source} ${h.date}: ${h.title}`),
    ].join('\n'),
    1400,
  )
}
export function eventContext(feed: Catalysts, code: string, now: number) {
  if (feed.code !== code) return ''
  const fresh = (f: Catalysts['news'] | Catalysts['earnings']) => f && f.fetchedAt <= now && now < f.expiresAt
  const rows: string[] = []
  if (fresh(feed.earnings)) {
    for (const e of feed.earnings!.items.slice(0, 4)) {
      if (!calendarDate(e.reportDate)) continue
      const surprise =
        !e.upcoming &&
        Date.parse(e.reportDate) <= now &&
        e.actual != null &&
        e.estimate != null &&
        Number.isFinite(e.surprisePct)
          ? `, sorpresa EPS ${pct(e.surprisePct!)}`
          : ''
      rows.push(
        `${e.upcoming ? 'Data attesa, da confermare' : 'Calendario risultati'}: ${e.reportDate}${surprise}`,
      )
    }
  }
  if (fresh(feed.news)) {
    for (const n of feed.news!.items.slice(0, 3)) {
      if (Date.parse(n.date) <= now && now - Date.parse(n.date) <= 30 * 86400000)
        rows.push(`Solo titolo ${n.date.slice(0, 10)} ${n.source}: ${clip(n.title, 230)}`)
    }
  }
  return rows.length ? clip(`EODHD · ${rows.join('\n')}`, 1400) : ''
}

// Keep the archived price basis of DCF/EPS separate from the current portfolio weights.
function contextFor(input: CouncilInput, day: string) {
  const { book, rows } = input
  const archived = analyze(book)
  const evidence = committeeEvidence(book, portfolioBrief(book, archived, flag))
  return (s: Position) => {
    const prev = book.theses[s.id]
    const style = /tattic|trading|swing/i.test(prev?.strategy ?? '')
      ? 'Tattica'
      : /growth|crescita/i.test(prev?.strategy ?? '')
        ? 'Growth'
        : 'Non specificata'
    const priceDate = archivedPriceDate(book, s)
    const basis = s.marketMark?.lastTradeDate
      ? `stima da ultimo scambio del ${s.marketMark.lastTradeDate}`
      : s.marketMark?.closeDate
        ? `chiusura ${s.marketMark.closeDate}`
        : s.marketMark?.timestamp
          ? `scambio ${new Date(s.marketMark.timestamp).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })} Roma`
          : `archivio ${priceDate || 'senza data'}`
    const sector = total(rows.filter((r) => r.sector === s.sector).map((r) => r.weight))
    const currency = total(rows.filter((r) => r.currency === s.currency).map((r) => r.weight))
    const alert = reasons(s, prev, day)
      .map((r) => r.text)
      .join(', ')
    const exposure = [
      `Peso iniziale ${fmt(s.weight)}% sul portafoglio (${basis}; i pesi possono combinare date diverse).`,
      `Stesso settore in archivio ${fmt(sector)}%, stessa valuta di listino ${s.currency} ${fmt(currency)}%.`,
      `Stress ipotetico a cambi costanti sul totale: titolo −10% → ${pct(-s.weight / 10)}; settore −15% → ${pct(-sector * 0.15)}. Non sommare.`,
      `Strategia ${style}. ${prev?.idea?.trim() ? 'Tesi in archivio' : 'Tesi mancante'}.`,
      calendarDate(prev?.review) ? `Revisione pianificata ${prev.review}.` : '',
      alert ? `Avvisi: ${alert}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
    const model = evidence.models.find((m) => m.id === s.id)
    const models = [
      `Archivio, prezzo di riferimento ${priceDate || 'senza data'}. Non è un aggiornamento.`,
      model && [model.assumed, model.required, model.compressed, ...model.gaps].every(Number.isFinite)
        ? `Modello EPS locale ${book.models![s.id].date}. Crescita annua ipotizzata ${pct(model.assumed)}, richiesta ${pct(model.required)}, con multiplo −20% ${pct(model.compressed)}. Scarti prudente/base/espansivo: ${model.gaps.map(pct).join(' / ')}.`
        : '',
      ...(evidence.supporting.get(s.id) ?? []),
    ].filter(Boolean)
    return { exposure, models: models.length > 1 ? clip(models.join('\n'), 1800) : '' }
  }
}

async function consult(
  hearing: Hearing,
  signal: AbortSignal,
  waiting: () => void,
  record: (u: Usage) => void,
) {
  if (!validHearing(hearing)) throw Error('Dati non validi per il comitato.')
  await reserveRound('thesis', signal, waiting)
  signal.throwIfAborted()
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(analystModel.timeoutMs + 5000)])
  let usage: Usage
  try {
    const response = await measuredFetch('OpenAI', '/api/thesis', {
      method: 'POST',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: timeout,
      body: JSON.stringify({ hearing }),
    })
    const data = await response.json()
    usage = tokenUsage(data?.usage)
    timeout.throwIfAborted()
    if (!response.ok || !validAnswer(data?.review, hearing))
      throw Error(response.status === 429 ? 'Limite OpenAI raggiunto.' : 'Parere assente o non verificabile.')
    return data.review
  } finally {
    record(usage)
  }
}

export async function runCouncil(
  input: CouncilInput,
  selected: Position[],
  options: Options,
  signal: AbortSignal,
  progress: (message: string) => void,
  display: (report: Minutes) => void,
) {
  const { book, codes, feeds } = input
  signal.throwIfAborted()
  if (
    book.demo ||
    !selected.length ||
    selected.length > councilLimit ||
    options.question.length > 400 ||
    new Set(selected.map((s) => s.id)).size !== selected.length ||
    selected.some((s) => !input.rows.includes(s))
  )
    throw Error('Selezione non valida.')
  const minutes: Minutes = { book, at: Date.now(), ids: {}, groups: [], gaps: [], usage: [] }
  const emit = () => {
    signal.throwIfAborted()
    display({
      ...minutes,
      ids: { ...minutes.ids },
      gaps: [...minutes.gaps],
      usage: [...minutes.usage],
      groups: minutes.groups
        .filter((g) => g.mandate.companies.length)
        .map((g) => ({
          ...g,
          mandate: { ...g.mandate, companies: [...g.mandate.companies] },
          panel: { ...g.panel },
        })),
    })
  }
  const gap = (text: string) => {
    minutes.gaps.push(text)
    emit()
  }
  const day = today()
  const describe = contextFor(input, day)
  const macroData = macro(input.markets, day)
  const wait = () => progress('Pausa per la quota OpenAI. Riprendo automaticamente…')
  const record = (u: Usage) => minutes.usage.push(u)
  const eligible = selected.filter((s) => {
    const code = codes[s.id]
    if (!validCode(code) || Object.values(codes).filter((v) => v === code).length !== 1) {
      gap(`${s.id}: listino non univoco. Controlla Mercati → Quotazioni.`)
      return false
    }
    minutes.ids[code] = s.id
    return true
  })
  if (!eligible.length) return
  if (options.sectors && feeds.market && !rotationSession.current()?.regional) {
    const result = await rotationSession.load(signal, ({ message, done, total }) =>
      progress(`Settori ${done}/${total} · ${message}`),
    )
    if (result.stopped) return gap(result.stopped)
    if (!result.report?.regional) gap('Campione settoriale insufficiente: rotazioni escluse.')
  }
  paceAnalysis(signal, progress)
  for (let start = 0; start < eligible.length; start += panelSize) {
    const companies: Company[] = []
    const group: Group = {
      mandate: {
        question: options.question.trim() || defaultQuestion,
        macro: macroData,
        shareTheses: options.shareTheses,
        rotation: '',
        companies,
      },
      panel: {},
    }
    minutes.groups.push(group)
    for (const [index, s] of eligible.slice(start, start + panelSize).entries()) {
      const code = codes[s.id]
      progress(`${start + index + 1}/${eligible.length} · ${code} · bilanci e storico`)
      const { finding, stop } = await investigateCompany({ code, isin: s.isin }, feeds, signal)
      if (stop) return gap(`${code}: limite o accesso della fonte. Raccolta sospesa.`)
      if (!finding.observations.length) {
        gap(`${code}: ${finding.limits.join(' ')}`)
        continue
      }
      let events = ''
      if (options.events && feeds.market) {
        progress(`${code} · calendario e notizie`)
        try {
          const data = await marketData<Catalysts>({ action: 'catalysts', code }, signal)
          events = eventContext(data, code, Date.now())
        } catch (e) {
          signal.throwIfAborted()
          if (e instanceof MarketError && [401, 402, 403, 429].includes(e.status))
            return gap(`${code}: accesso o quota eventi. Raccolta sospesa.`)
        }
        if (!events) gap(`${code}: nessun evento verificabile.`)
      }
      companies.push({
        ...evidenceOf(finding),
        ...describe(s),
        events,
        thesis: options.shareTheses ? previousText(book.theses[s.id]) : '',
      })
    }
    if (!companies.length) continue
    const rotation = options.sectors && feeds.market && rotationSession.current()
    if (rotation && rotation.regional) group.mandate.rotation = rotationEvidence(rotation) ?? ''
    emit()
    const title = companies.map((c) => c.code).join(' · ')
    progress(`${title} · tre specialisti indipendenti`)
    // Independent calls get the same frozen data, never the other specialists' answers.
    const controller = new AbortController()
    const active = AbortSignal.any([signal, controller.signal])
    try {
      await Promise.all(
        specialists.map(async (role) => {
          const response = await consult(
            { mandate: group.mandate, role, consent: true },
            active,
            wait,
            record,
          )
          active.throwIfAborted()
          group.panel[role] = response
          emit()
        }),
      )
      signal.throwIfAborted()
      progress(`${title} · sintesi e proposte del presidente`)
      group.verdict = await consult(
        { mandate: group.mandate, role: 'chair', panel: group.panel as Panel, consent: true },
        signal,
        wait,
        record,
      )
      emit()
    } catch (e) {
      controller.abort()
      signal.throwIfAborted()
      gap('Comitato interrotto. I pareri parziali non sono una decisione. Nessun nuovo tentativo automatico.')
      throw e
    }
  }
}

export function reviewDate(at: number, horizon: Decision['horizon']) {
  const day = new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' })
  return new Date(Date.parse(day) + Number(horizon) * 86400000).toISOString().slice(0, 10)
}

export function reviewedBook(book: Book, minutes: Minutes, selected: string[]): Book {
  if (book !== minutes.book || book.demo || !selected.length)
    throw Error('Archivio cambiato. Ripeti la verifica.')
  const theses = { ...book.theses },
    revisions = { ...book.revisions }
  const day = today()
  for (const code of selected) {
    const id = minutes.ids[code]
    const group = minutes.groups.find((g) => g.verdict?.decisions[code])
    const d = group?.verdict?.decisions[code]
    const original = previousText(theses[id])
    const company = group?.mandate.companies.find((c) => c.code === code)
    if (
      !d ||
      !id ||
      !group ||
      !company ||
      (original && (!group.mandate.shareTheses || company.thesis !== original))
    )
      throw Error('Manca un confronto verificabile con la tesi precedente.')
    const before = book.theses[id]
    const rules = before?.invalid.split('\n').filter((line) => parseRule(line)) ?? []
    const next: Thesis = {
      strategy: before?.strategy ?? 'Da definire',
      floor: before?.floor ?? '',
      target: before?.target ?? '',
      state: before?.state === 'Invalidata' ? 'Invalidata' : 'In revisione',
      idea: d.idea,
      watch: d.watch,
      invalid: [d.invalid, ...rules].join('\n'),
      review: before?.review || reviewDate(minutes.at, d.horizon),
    }
    const history = revisions[id] ?? []
    const alreadySaved =
      before &&
      history.length &&
      (Object.keys(before) as (keyof Thesis)[]).every((k) => history[0][k] === before[k])
    revisions[id] = [
      { ...next, date: day },
      ...(before && !alreadySaved ? [{ ...before, date: day }] : []),
      ...history,
    ]
    theses[id] = next
  }
  return { ...book, theses, revisions }
}
