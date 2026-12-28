import { getIdentity } from "../cursor/identity.ts";

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export const error = (message: string, status: number) =>
  json({ error: message }, status);
const windows = new Map<string, { until: number; count: number }>();
export async function authorize(
  request: Request,
  service: string,
  limit: number,
) {
  const viewer = await authorizeViewer(request, service, limit);
  if (viewer instanceof Response) return viewer;
}

export async function authorizeViewer(
  request: Request,
  service: string,
  limit: number,
) {
  const viewer = await getIdentity(request);
  // Only the bundled, public exchange directory can be explored in a signed-in preview.
  if (
    !viewer.verified ||
    viewer.kind !== "person" ||
    (viewer.stage !== "production" && service !== "directory")
  )
    return error("Accedi alla versione privata di Meridian.", 401);
  if (
    [
      "market",
      "live",
      "minutes",
      "thesis",
      "subscriptions",
      "vault",
      "push",
      "intelligence",
      "filings",
    ].includes(service) &&
    !viewer.simulated &&
    viewer.appVisibility !== "private"
  )
    return error(
      "I dati di mercato sono disponibili solo nella versione privata di Meridian.",
      403,
    );
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (site ? site !== "same-origin" : !origin || origin === "null")
    return error("Origine non autorizzata.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return error("Formato non valido.", 415);
  const key = `${viewer.sub}:${service}`;
  const now = Date.now();
  for (const [k, entry] of windows) if (entry.until <= now) windows.delete(k);
  const window = windows.get(key) ?? { until: now + 60000, count: 0 };
  windows.set(key, window);
  if (++window.count > limit)
    return error("Troppe richieste. Riprova tra un minuto.", 429);
  return viewer;
}

export async function payload(req: Request, maxBytes: number) {
  if (!req.body || Number(req.headers.get("content-length")) > maxBytes)
    return null;
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  }
}
