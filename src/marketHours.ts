// Conservative continuous-trading windows, not a real-time exchange calendar.
// Lisbon trades 08:00–16:30 local, aligned with the continental venues.
const clock = (timeZone: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
const us = clock('America/New_York')
const eu = clock('Europe/Rome')

// Gregorian Easter (Meeus/Jones/Butcher); compare civil dates in UTC so
// crossing a DST boundary cannot shift Good Friday or Easter Monday.
function easter(year: number) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const offset = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451)
  return Date.UTC(year, 2, 22 + offset)
}

// Frankfurt specialist equities are not Xetra's main session.
// https://live.deutsche-boerse.com/en/handeln/trading-calendar
export function openingTime(code: string) {
  return code.endsWith('.US') ? '09:30' : code.endsWith('.F') ? '08:00' : '09:00'
}

export function regularTime(code: string, t: number) {
  if (!Number.isSafeInteger(t) || Math.abs(t) > 8.64e15) return false
  const american = code.endsWith('.US')
  const text = (american ? us : eu).format(t)
  const hm = text.slice(-5)
  const frankfurt = code.endsWith('.F')
  if (hm < openingTime(code) || hm >= (american ? '16:00' : frankfurt ? '22:00' : '17:30')) return false
  const date = new Date(text.slice(0, 10))
  const dow = date.getUTCDay()
  const year = date.getUTCFullYear()
  const md = (date.getUTCMonth() + 1) * 100 + date.getUTCDate()
  const day = 86400000
  const fromEaster = (date.getTime() - easter(year)) / day
  if (!dow || dow === 6 || md === 101 || md === 1225 || fromEaster === -2) return false
  if (!american) {
    if (fromEaster === 1 || md === 501 || md === 1226) return false
    if (md === 815 && code.endsWith('.MI')) return false
    if (year === 2026 && md === 1230 && (frankfurt || code.endsWith('.XETRA'))) return hm < '14:00'
    if (frankfurt && ([39, 50, 60].includes(fromEaster) || md === 1003)) return hm < '20:00'
    if (md === 1224 || md === 1231) return !/\.(MI|XETRA|F)$/.test(code) && hm < '14:00'
    return true
  }
  const observed = (d: number) => md === d || (dow === 5 && md === d - 1) || (dow === 1 && md === d + 1)
  if ((year >= 2022 && observed(619)) || observed(704) || observed(1225)) return false
  if (
    dow === 1 &&
    (md === 102 ||
      (md >= 115 && md <= 121) ||
      (md >= 215 && md <= 221) ||
      (md >= 525 && md <= 531) ||
      (md >= 901 && md <= 907))
  )
    return false
  if (dow === 4 && md >= 1122 && md <= 1128) return false
  const short = md === 703 || md === 1224 || (dow === 5 && md >= 1123 && md <= 1129)
  return !short || hm < '13:00'
}
