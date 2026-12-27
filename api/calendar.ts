import { authorize, error, json, payload } from '../server/access.ts'
import { calendar, CalendarError, calendarConfigured, isCalendarCountry } from '../server/calendar.ts'

let nextRequest = 0

export async function POST(req: Request) {
  const denied = await authorize(req, 'calendar', 12)
  if (denied) return denied
  const body = await payload(req, 128)
  if (!isCalendarCountry(body?.country) || Object.keys(body).length !== 1)
    return error('Scegli un paese o un’area del calendario.', 400)
  if (!calendarConfigured()) return error('Trading Economics non configurato nella versione privata.', 503)
  // The provider's general limit also spans viewers on the same server instance.
  const now = Date.now()
  if (now < nextRequest) return error('Richieste troppo ravvicinate. Riprova tra poco.', 429)
  nextRequest = now + 200
  try {
    return json(await calendar(body.country))
  } catch (e) {
    return e instanceof CalendarError
      ? error(e.message, e.status)
      : error('Calendario non disponibile o risposta incoerente. Riprova più tardi.', 502)
  }
}
