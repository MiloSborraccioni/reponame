import { calendarDate, fmt, pct } from './book.ts'
import { priorYear } from './financialMetrics.ts'
import type { Period, Report } from './market.ts'
import type { Idea, Strategy } from './opportunities.ts'

export const strategies = {
  core: {
    name: 'Selezione',
    focus: 'Prezzo e cassa',
    criteria: 'Rialzo ≥ 2% in cinque sedute oppure, fino a 16× gli utili, dividendo ≥ 3%.',
    catalyst: 'Prossimo bilancio: utile stabile o in crescita e cassa libera ancora positiva.',
    invalid: 'ricavi o utile in calo, perdita di oltre un punto di margine o conversione sotto il 60%.',
  },
  quality: {
    name: 'Quality Growth',
    focus: 'Redditività',
    criteria:
      'Ricavi e utile ≥ +10%, margine operativo ≥ 12%, FCF/utile ≥ 80%, debito netto/patrimonio ≤ 50%.',
    catalyst: 'Prossimo esercizio: crescita a doppia cifra senza diluire la redditività delle vendite.',
    invalid: 'crescita sotto il 10%, margine sotto il 12%, conversione sotto l’80% o leva sopra il 50%.',
  },
  garp: {
    name: 'GARP',
    focus: 'Prezzo / crescita',
    criteria:
      'Almeno 5 confronti settoriali e crescita di ricavi e utile ≥ 8%. P/E sotto stress diviso per la minore delle due crescite in punti percentuali ≤ 1,5. Non è un PEG prospettico.',
    catalyst: 'Nuovi risultati: la crescita tiene il passo con il multiplo pagato.',
    invalid: 'rapporto oltre 1,5, crescita sotto l’8% o P/E sotto stress oltre la mediana settoriale.',
  },
  compounder: {
    name: 'Compounder',
    focus: 'Tre esercizi',
    criteria:
      'Tre esercizi con FCF positivo. In entrambi i passaggi annui, ricavi e utile ≥ +5% e rendimento sul patrimonio medio ≥ 12%.',
    catalyst: 'Nuovo esercizio: il patrimonio continua a produrre utili e cassa.',
    invalid: 'rendimento sul patrimonio medio sotto il 12%, crescita sotto il 5% o FCF non positivo.',
  },
  special: {
    name: 'Special Situations',
    focus: 'Risanamento',
    criteria:
      'Svolta operativa: margine in recupero di almeno 2 punti, utile ≥ +15% e debito netto positivo iniziale ridotto di almeno il 20%. Non segnala operazioni societarie.',
    catalyst: 'Prossima relazione: verificare che il recupero sia operativo e non dipenda da dismissioni.',
    invalid: 'il debito torna a salire o il margine restituisce il recupero di 2 punti.',
  },
  tactical: {
    name: 'Tattica',
    focus: 'Cinque sedute',
    criteria:
      'Rialzo dal 3% all’8%. Serve un trimestre successivo all’esercizio con utile ≥ +10% a/a e margine operativo non in calo.',
    catalyst: 'Prossime cinque sedute: osserva la persistenza della forza dopo i risultati.',
    invalid:
      'rialzo a cinque sedute fuori dalla fascia 3–8%, utile trimestrale sotto +10% o margine in calo.',
  },
} satisfies Record<
  Strategy,
  { name: string; focus: string; criteria: string; catalyst: string; invalid: string }
>

type Evidence = {
  report: Report
  current: Period
  prior: Period
  sales: number
  profit: number
  delta: number
  margin: number
  conversion: number
  leverage: number
  stressed: number
  quarter?: { profit: number; delta: number }
}

// The common earnings, cash, valuation and freshness checks have already passed.
export function strategyTest(idea: Idea, e: Evidence) {
  const key = idea.strategy ?? 'core'
  const growth = Math.min(e.sales, e.profit)
  const judge = (pass: boolean, text: string) =>
    pass
      ? { status: 'pass' as const, text }
      : { status: 'excluded' as const, reason: `${text} ${strategies[key].criteria}` }
  const gap = (reason: string) => ({ status: 'incomplete' as const, reason })
  switch (key) {
    case 'quality':
      return judge(
        growth >= 10 && e.margin >= 12 && e.conversion >= 80 && e.leverage <= 0.5,
        `Crescita minima ${pct(growth)}, margine ${fmt(e.margin)}%, conversione ${fmt(e.conversion)}% e debito netto/patrimonio ${fmt(e.leverage * 100)}%.`,
      )
    case 'garp': {
      if (!idea.benchmark) return gap('Servono cinque confronti di settore anche sotto 16×.')
      if (growth <= 0) return judge(false, `Crescita minima ${pct(growth)}: rapporto non significativo.`)
      const ratio = e.stressed / growth
      return judge(
        growth >= 8 && ratio <= 1.5,
        `P/E sotto stress ${fmt(e.stressed)}× su crescita storica minima ${pct(growth)}: rapporto ${fmt(ratio)}.`,
      )
    }
    case 'compounder': {
      const { current, prior, report } = e
      const matches = priorYear(prior.date, report.yearly)
      const old = matches[0]
      if (
        matches.length !== 1 ||
        old.currency !== current.currency ||
        (old.filed !== null &&
          (!calendarDate(old.filed) || old.filed < old.date || old.filed > report.asOf)) ||
        ![current.equity, prior.equity, old.equity, old.income, old.revenue, old.fcf].every(Number.isFinite)
      )
        return gap('Servono tre esercizi omologhi con patrimonio, ricavi, utile e cassa libera.')
      if ([current.equity, prior.equity, old.equity, old.income, old.revenue, old.fcf].some((n) => n! <= 0))
        return judge(false, 'Base storica non positiva: rendimento o continuità di cassa non dimostrati.')
      const roe = (a: Period, b: Period) => (a.income! / (a.equity! / 2 + b.equity! / 2)) * 100
      const before = roe(prior, old)
      const now = roe(current, prior)
      const pace = Math.min(
        growth,
        ((prior.revenue! - old.revenue!) / old.revenue!) * 100,
        ((prior.income! - old.income!) / old.income!) * 100,
      )
      if (![before, now, pace].every(Number.isFinite)) return gap('Serie storica fuori scala.')
      return judge(
        pace >= 5 && Math.min(before, now) >= 12,
        `ROE su patrimonio medio: ${fmt(before)}% → ${fmt(now)}%. Crescita annua minima di ricavi e utile ${pct(pace)}; tre esercizi con cassa libera positiva.`,
      )
    }
    case 'special': {
      const debt = e.prior.netDebt
      if (debt === null || !Number.isFinite(debt))
        return gap('Manca il debito netto iniziale per verificare il risanamento.')
      if (debt <= 0) return judge(false, 'Nessun debito netto iniziale da abbattere.')
      const reduction = ((debt - e.current.netDebt!) / debt) * 100
      if (!Number.isFinite(reduction)) return gap('Variazione del debito fuori scala.')
      return judge(
        e.delta >= 2 && e.profit >= 15 && reduction >= 20,
        `Margine operativo ${fmt(e.delta)} pp, utile ${pct(e.profit)}, variazione debito netto ${pct(-reduction)}.`,
      )
    }
    case 'tactical':
      if (!e.quarter)
        return gap('Manca il trimestre successivo all’esercizio per verificare il segnale di prezzo.')
      return judge(
        idea.week >= 3 && idea.week <= 8 && e.quarter.profit >= 10 && e.quarter.delta >= 0,
        `Cinque sedute ${pct(idea.week)}; utile trimestrale ${pct(e.quarter.profit)} e margine ${fmt(e.quarter.delta)} pp a/a.`,
      )
    case 'core':
      return judge(
        true,
        idea.pe > 16
          ? 'Crescita a doppia cifra con sconto settoriale.'
          : 'Utile sostenuto dalla cassa a un multiplo contenuto.',
      )
  }
}
