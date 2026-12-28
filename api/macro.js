import { macroData } from "../server/macro.mjs";

export const maxDuration = 15;
export async function GET(request) {
  const data = await macroData(request?.headers.get("X-Meridian-Macro"));
  return Response.json(data, {
    status: data.series || data.news ? 200 : 503,
    headers: { "Cache-Control": "no-store", Vary: "X-Meridian-Macro" },
  });
}
