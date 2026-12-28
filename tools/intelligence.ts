// On the owner's Mac only. Never follow a sign-in redirect with a key.
try {
  const origin = new URL(process.env.MERIDIAN_ORIGIN ?? '')
  const token = process.env.CURSOR_API_KEY?.trim()
  if (!token || origin.protocol !== 'https:' || origin.port || origin.href !== origin.origin + '/')
    throw Error()
  const response = await fetch(new URL('/api/intelligence', origin), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
    headers: {
      'content-type': 'application/json',
      'x-cursor-app-token': token,
    },
    body: JSON.stringify({ action: 'run' }),
  })
  if (!response.ok || (await response.json()).checked !== true) throw Error()
  console.info('Meridian: controllo eseguito.')
} catch {
  console.error('Meridian: controllo non completato.')
  process.exitCode = 1
}
export {}
