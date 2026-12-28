import { randomUUID } from "node:crypto";
import { sql } from "./db.ts";
import { readArchive } from "../src/opening.ts";

const keep = 30;
export type Stamp = {
  revision: number;
  vault: string;
  saved: Date;
  positions: number;
  transactions: number;
};

export function revisions(owner: string) {
  return sql<Stamp>(
    `select revision, vault, saved, positions, transactions from meridian_archive
    where owner=$1 order by revision desc limit $2`,
    [owner, keep],
  );
}

export async function snapshot(owner: string, vault: string, revision: number) {
  const [row] = await sql<{ document: string }>(
    `select document from meridian_archive
    where owner=$1 and vault=$2 and revision=$3`,
    [owner, vault, revision],
  );
  return row?.document;
}

export class InvalidArchive extends Error {}
export async function append(
  owner: string,
  vault: string | null,
  revision: number,
  document: string,
) {
  let book;
  try {
    book = readArchive(document);
  } catch {
    throw new InvalidArchive();
  }
  if (book.demo || !!revision !== !!vault) throw new InvalidArchive();
  // Two simultaneous saves based on the same revision compete for the same
  // primary key. A missing, stale, or different account's base cannot win.
  const [row] = await sql<Stamp>(
    `with head as (
      select vault, revision from meridian_archive where owner=$1 order by revision desc limit 1
    ), added as (
      insert into meridian_archive (owner, revision, vault, positions, transactions, document)
      select $1, $2::integer + 1, $3::uuid, $4, $5, $6
      where ($2=0 and not exists (select 1 from head))
         or exists (select 1 from head where revision=$2 and vault=$3)
      on conflict do nothing returning revision, vault, saved, positions, transactions
    ), expired as (
      delete from meridian_archive where owner=$1 and revision <= (select revision from added) - $7::integer
    ) select * from added`,
    [
      owner,
      revision,
      vault ?? randomUUID(),
      book.stocks.length,
      book.trades.length,
      document,
      keep,
    ],
  );
  return row;
}
