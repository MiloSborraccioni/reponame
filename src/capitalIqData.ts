export type CapitalIqData = {
  isin: string
  retrieved: number
  partial: boolean
  currency: 'EUR'
  unit: string
  rows: {
    period: string
    revenue: number | null
    ebitda: number | null
    netIncome: number | null
  }[]
}
