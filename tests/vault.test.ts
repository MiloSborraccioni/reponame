import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../api/vault.ts";
import { append, revisions, snapshot } from "../server/vault.ts";
import { digest, direction } from "../src/vault.ts";
import { sample } from "../src/sample.ts";

// Never direct a fixture at the hosted database.
delete process.env.DATABASE_URL;
const send = (data: object, site = "same-origin") =>
  POST(
    new Request("http://localhost/api/vault", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Sec-Fetch-Site": site },
      body: JSON.stringify(data),
    }),
  );
const raw = JSON.stringify({ ...sample(), demo: false });
test("archivio privato: rifiuta demo, dati illeggibili e origini diverse", async () => {
  assert.equal((await send({ action: "list" }, "cross-site")).status, 403);
  assert.equal(
    (
      await send({
        action: "save",
        vault: null,
        revision: 0,
        document: JSON.stringify(sample()),
      })
    ).status,
    422,
  );
  assert.equal(
    (await send({ action: "save", vault: null, revision: 0, document: "{}" }))
      .status,
    422,
  );
});
test("concorrenza, isolamento, ripristino e rotazione delle 30 copie", async () => {
  const first = await append("a", null, 0, raw);
  assert.equal(first.revision, 1);
  assert.equal(await snapshot("b", first.vault, 1), undefined);
  assert.equal(await append("b", first.vault, 1, raw), undefined);
  const writes = await Promise.all(
    [1, 2].map(() => append("a", first.vault, 1, raw)),
  );
  assert.equal(writes.filter(Boolean).length, 1);
  for (let i = 2; i < 32; i++) await append("a", first.vault, i, raw);
  assert.equal(await append("a", null, 0, raw), undefined);
  assert.equal((await revisions("a")).length, 30);
  assert.equal(await snapshot("a", first.vault, 2), undefined);
  assert.equal(await snapshot("a", first.vault, 3), raw);
});
test("le modifiche offline non sostituiscono una versione remota concorrente", async () => {
  const base = { vault: "a", revision: 3, digest: await digest(raw) };
  const head = { ...base, saved: "2026-12-28", positions: 12, transactions: 0 };
  assert.equal(direction(base, head, base.digest), "current");
  assert.equal(direction(base, head, "local"), "upload");
  assert.equal(
    direction(base, { ...head, revision: 4 }, base.digest),
    "download",
  );
  assert.equal(direction(base, { ...head, revision: 4 }, "local"), "conflict");
  assert.equal(direction(base, { ...head, vault: "b" }, "local"), "unlinked");
  assert.equal(direction(null, head, "local"), "detached");
});
