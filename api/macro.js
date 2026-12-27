import { macroData } from '../server/macro.mjs'

export async function GET() {
  const data = await macroData()
  return Response.json(data, { status: data.series || data.news ? 200 : 503 })
}
