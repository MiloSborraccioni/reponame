import { authorize, error, json, payload } from "../server/access.ts";
import { lookup } from "../server/filings.ts";

export async function POST(req: Request) {
  const denied = await authorize(req, "filings", 15);
  if (denied) return denied;
  const body = await payload(req, 128);
  if (
    !body ||
    Object.keys(body).length !== 1 ||
    typeof body.ticker !== "string" ||
    !/^[A-Z][A-Z0-9-]{0,14}$/.test(body.ticker)
  )
    return error("Ticker non valido.", 400);
  const agent = process.env.SEC_USER_AGENT;
  if (!agent || !/^[ -~]{3,100} [\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}$/.test(agent))
    return error("Contatto SEC del server non configurato. Apri EDGAR.", 503);
  try {
    return json(await lookup(body.ticker, agent));
  } catch {
    return error(
      "Classe non riscontrata o SEC non disponibile. Apri EDGAR.",
      502,
    );
  }
}
