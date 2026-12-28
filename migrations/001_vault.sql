create table if not exists meridian_archive (
    owner text not null,
    revision integer not null check (revision > 0),
    vault uuid not null,
    saved timestamptz not null default now(),
    positions integer not null,
    transactions integer not null,
    document text not null,
    primary key (owner, revision)
);
