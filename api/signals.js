import { readExtras } from '../server/macroExtras.mjs'

export async function GET() {
  return Response.json(await readExtras())
}
