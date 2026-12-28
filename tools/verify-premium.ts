import { POST } from '../api/subscriptions.ts'
import { expiresAt, operations, outcomes, providers, results, validReport } from '../src/subscriptions.ts'

// Exercise the same private handler without a listening socket. No user
// portfolio, tokens, prompt contents or upstream responses in terminal logs.
async function verify() {
  const response = await POST(
    new Request('http://localhost/api/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' },
      body: JSON.stringify({ operational: true }),
    }),
  )
  const report = await response.json()
  if (!response.ok || !validReport(report, true)) throw Error()
  for (const name of providers) {
    const { state, operation } = report[name]
    console.log(
      `${name}: ${outcomes[state]}${operation ? ` · ${operations[name]}: ${results[operation]}` : ''}`,
    )
    if (operation !== 'passed') process.exitCode = 1
  }
  if (expiresAt(report) <= Date.now()) {
    console.error('Verifica scaduta prima del completamento.')
    process.exitCode = 1
  }
}

verify().catch(() => {
  console.error('Verifica degli abbonamenti non completata.')
  process.exitCode = 1
})
