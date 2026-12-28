import { readdir, readFile } from "node:fs/promises";
import type { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const cache = globalThis as typeof globalThis & {
  meridianPool?: pg.Pool;
  meridianLocal?: Promise<PGlite>;
};

async function local() {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(
    process.env.NODE_ENV === "production" || process.env.NODE_TEST_CONTEXT
      ? undefined
      : ".pglite",
  );
  try {
    await db.exec(
      "create table if not exists schema_migrations(name text primary key)",
    );
    const completed = new Set(
      (
        await db.query<{ name: string }>("select name from schema_migrations")
      ).rows.map((r) => r.name),
    );
    for (const file of (await readdir("migrations"))
      .filter((f) => f.endsWith(".sql") && !completed.has(f))
      .sort()) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations(name) values ($1)", [
          file,
        ]);
      });
    }
    return db;
  } catch (err) {
    await db.close().catch(() => {});
    throw err;
  }
}

export async function sql<T = Record<string, unknown>>(
  query: string,
  params: unknown[] = [],
): Promise<T[]> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    cache.meridianPool ??= new pg.Pool({
      connectionString: url,
      max: 5,
      connectionTimeoutMillis: 5000,
    });
    return (await cache.meridianPool.query(query, params)).rows as T[];
  }
  if (process.env.CURSOR_APP_ID || process.env.VERCEL)
    throw Error("Database privato non configurato.");
  cache.meridianLocal ??= local().catch((err) => {
    cache.meridianLocal = undefined;
    throw err;
  });
  return (await (await cache.meridianLocal).query<T>(query, params)).rows;
}
