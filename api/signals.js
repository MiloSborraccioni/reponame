import { readExtras } from '../server/macroExtras.mjs'

export const maxDuration = 45

export async function GET() {
  return Response.json(await readExtras())
}
