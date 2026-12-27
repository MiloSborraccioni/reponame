// Shared by the request allowlist, the coverage request and the Italian table.
type Kind = 'text' | 'money' | 'number' | 'date' | 'currency' | 'percent' | 'count'
type Query = {
  name: string
  product: string
  description: string
  parameters: Record<string, string>
  columns: [string, string, Kind][]
}

const eps: Query['columns'] = [
  ['TR.EPSMean.periodenddate', 'Fine esercizio', 'date'],
  ['TR.EPSMean.date', 'Rilevazione', 'date'],
  ['TR.EPSMean.currency', 'Valuta', 'currency'],
  ['TR.EPSMean', 'EPS medio', 'money'],
  ['TR.EPSMedian', 'Mediana', 'money'],
  ['TR.EPSStdDev', 'Dev. standard', 'number'],
  ['TR.EPSNumberofEstimates', 'Stime', 'count'],
]

export const queries: Record<string, Query> = {
  fundamentals: {
    name: 'Bilanci',
    product: 'Fundamentals',
    description:
      'Ultimi cinque esercizi disponibili · valori in unità della valuta indicata, non in milioni.',
    parameters: { SDate: '0', EDate: '-4', Frq: 'FY', Period: 'FY0', Scale: '0' },
    columns: [
      ['TR.Revenue.periodenddate', 'Fine esercizio', 'date'],
      ['TR.Revenue.currency', 'Valuta', 'currency'],
      ['TR.Revenue', 'Ricavi', 'money'],
      ['TR.NetIncome', 'Utile netto', 'money'],
      ['TR.FreeCashFlow', 'Cassa libera', 'money'],
      ['TR.TotalDebt', 'Debito totale', 'money'],
    ],
  },
  ...Object.fromEntries(
    ['FY1', 'FY2'].map((period) => [
      period,
      {
        name: `EPS ${period}`,
        product: 'I/B/E/S Estimates',
        columns: eps,
        parameters: { Period: period },
        description: `Consenso ${period} per azione. Considera il numero di stime e la dispersione prima di usarlo.`,
      },
    ]),
  ),
  owners: {
    name: 'Azionisti',
    product: 'Ownership',
    description:
      'Primi dieci secondo LSEG. Le date possono differire: non sommare le quote né interpretarle come flussi giornalieri.',
    parameters: { StartNum: '1', EndNum: '10' },
    columns: [
      ['TR.InvestorFullName', 'Investitore', 'text'],
      ['TR.SharesHeld.calcdate', 'Data di calcolo', 'date'],
      ['TR.InvestorType', 'Categoria', 'text'],
      ['TR.PctOfSharesOutHeld', 'Quota', 'percent'],
      ['TR.SharesHeld', 'Azioni', 'number'],
    ],
  },
  insiders: {
    name: 'Dirigenti',
    product: 'Insiders',
    description: 'Ultimi 90 giorni · operazioni dichiarate. Le assegnazioni non sono acquisti sul mercato.',
    parameters: { SDate: '0D', EDate: '-90D' },
    columns: [
      ['TR.TransactionDate', 'Operazione', 'date'],
      ['TR.InsiderFullName', 'Dichiarante', 'text'],
      ['TR.InsiderRole', 'Ruolo', 'text'],
      ['TR.TransactionType', 'Tipo', 'text'],
      ['TR.AsRepSharesTraded', 'Azioni dichiarate', 'number'],
    ],
  },
  geography: {
    name: 'Ricavi per area',
    product: 'Fundamentals · Business & Geographic Segments',
    description:
      'Ultimo esercizio. Le aree sono quelle riportate dal fornitore: totali e subtotali possono sovrapporsi.',
    parameters: { Period: 'FY0', Scale: '0' },
    columns: [
      ['TR.BGS.GeoTotalRevenue.segmentName', 'Area', 'text'],
      ['TR.BGS.GeoTotalRevenue.fperiod', 'Esercizio', 'text'],
      ['TR.BGS.GeoTotalRevenue.currency', 'Valuta', 'currency'],
      ['TR.BGS.GeoTotalRevenue', 'Ricavi', 'money'],
    ],
  },
  close: {
    name: 'Chiusura',
    product: 'Pricing & Reference',
    description:
      'Ultima chiusura del RIC risolto da LSEG. Verifica sede e valuta: non è un prezzo in tempo reale e non modifica il portafoglio.',
    parameters: {},
    columns: [
      ['TR.RIC', 'Listino (RIC)', 'text'],
      ['TR.PriceClose.date', 'Seduta', 'date'],
      ['TR.PriceClose.currency', 'Unità', 'currency'],
      ['TR.PriceClose', 'Chiusura', 'money'],
    ],
  },
}

export type Grid = {
  isin: string
  dataset: string
  retrieved: number
  rows: (string | number | null)[][]
  partial: boolean
}
