import {
  calendarDate,
  dateLabel,
  today,
  total,
  type Analysis,
  type Book,
  type Position,
  type Thesis,
} from './book.ts'

// Keep all concurrent reasons. The compact badge uses the most important one.
export function reasons(s: Position, t: Thesis | undefined, day: string) {
  if (!t) return []
  const entries: { rank: number; text: string }[] = []
  if (t.state === 'Invalidata') entries.push({ rank: 0, text: t.state })
  const eligible = !s.archived && !s.marketMark?.closeDate && !s.marketMark?.lastTradeDate
  if (eligible && t.floor && s.price <= Number(t.floor.replace(',', '.')))
    entries.push({ rank: 1, text: 'Soglia inferiore raggiunta' })
  if (t.state === 'In revisione') entries.push({ rank: 2, text: t.state })
  if (eligible && t.target && s.price >= Number(t.target.replace(',', '.')))
    entries.push({ rank: 3, text: 'Obiettivo raggiunto' })
  if (calendarDate(t.review) && t.review <= day)
    entries.push({ rank: 4, text: t.review === day ? 'Revisione oggi' : 'Revisione scaduta' })
  return entries
}

export function flag(s: Position, t?: Thesis) {
  return reasons(s, t, today())[0]?.text ?? ''
}

export function agenda(rows: Position[], theses: Book['theses'], day: string) {
  const groups = { active: 0, upcoming: 0, missing: 0 }
  const items = rows
    .flatMap((s) => {
      const t = theses[s.id]
      const entries = reasons(s, t, day)
      const date = calendarDate(t?.review) ? t.review : ''
      if (entries.length) groups.active++
      else if (date && Date.parse(date) - Date.parse(day) <= 7 * 86400000) {
        groups.upcoming++
        entries.push({ rank: 5, text: 'Nei prossimi 7 giorni' })
      } else if (!t?.idea?.trim() || !t.invalid?.trim() || !date) {
        groups.missing++
        entries.push({
          rank: 6,
          text: !t?.idea?.trim()
            ? 'Scrivi la tesi'
            : !t.invalid?.trim()
              ? 'Definisci cosa invaliderebbe la tesi'
              : 'Fissa la revisione',
        })
      } else return []
      const labels = entries.map((e) => e.text)
      if (date) labels.push(dateLabel(date))
      return [{ s, rank: entries[0].rank, date, label: labels.join(' · ') }]
    })
    .sort(
      (a, b) =>
        a.rank - b.rank || (a.rank === 5 ? a.date.localeCompare(b.date) : 0) || b.s.weight - a.s.weight,
    )
  return { items, ...groups, weight: total(items.slice(0, groups.active).map(({ s }) => s.weight)) }
}

export function pulse(stats: Analysis) {
  const day = stats.day !== null
  const moves = stats.rows.flatMap((s) => (s.dayEUR == null ? [] : [{ s, amount: s.dayEUR }]))
  const ranked = [...moves].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  const sectors = new Map<string, number>()
  for (const s of stats.rows) sectors.set(s.sector, (sectors.get(s.sector) ?? 0) + s.weight)
  return {
    day,
    ranked,
    moves,
    net: stats.day,
    sectors: [...sectors].sort((a, b) => b[1] - a[1]),
  }
}
