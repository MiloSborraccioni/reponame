create table if not exists meridian_push_keys (
  singleton boolean primary key check (singleton),
  public_key text not null,
  private_key text not null
);
create table if not exists meridian_push_devices (
  owner text not null,
  endpoint text not null unique,
  slot smallint not null check (slot between 1 and 8),
  auth text not null,
  p256dh text not null,
  primary key (owner, slot)
);
