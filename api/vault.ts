import { authorizeViewer, error, json, payload } from "../server/access.ts";
import {
  append,
  InvalidArchive,
  revisions,
  snapshot,
} from "../server/vault.ts";

export async function POST(request: Request) {
  const viewer = await authorizeViewer(request, "vault", 45);
  if (viewer instanceof Response) return viewer;
  const input = await payload(request, 3_900_000);
  const owner = viewer.sub;
  try {
    if (input?.action === "list")
      return json({ versions: await revisions(owner) });
    const { vault, revision, action, document } = input ?? {};
    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      revision >= 2147483647 ||
      (revision === 0
        ? vault !== null
        : typeof vault !== "string" ||
          !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(vault))
    )
      return error("Versione o archivio non validi.", 400);
    if (action === "read" && revision) {
      const raw = await snapshot(owner, vault, revision);
      return raw
        ? json({ document: raw })
        : error("Versione non più disponibile.", 404);
    }
    if (action === "save" && typeof document === "string") {
      const row = await append(owner, vault, revision, document);
      return row
        ? json(row)
        : error("È stata salvata un’altra versione. Confronta le copie.", 409);
    }
    return error("Richiesta archivio non valida.", 400);
  } catch (e) {
    return e instanceof InvalidArchive
      ? error("Sono ammessi solo archivi reali e validi.", 422)
      : error("Archivio remoto non disponibile.", 503);
  }
}
