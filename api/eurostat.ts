import { readEurostat } from '../server/eurostat.ts'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (request.method !== 'GET')
    return Response.json(
      { error: 'Metodo non consentito.' },
      { status: 405, headers: { ...headers, Allow: 'GET' } },
    )
  if (new URL(request.url).search)
    return Response.json({ error: 'Nessun parametro ammesso.' }, { status: 400, headers })
  const data = await readEurostat()
  if (!Object.values(data).some(Boolean))
    return Response.json(
      { error: 'Eurostat non disponibile. Riprova tra un minuto.' },
      { status: 503, headers },
    )
  return Response.json(data, { headers })
}
