create table if not exists co_provider_connections (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  provider text not null check(provider in ('merchant','shopify')),
  target text not null,
  credentials text not null,
  inventory_enabled integer not null default 0 check(inventory_enabled in (0,1)),
  created_at integer not null,
  lease_token text,
  lease_until integer not null default 0,
  last_sync integer,
  last_attempt integer,
  last_error text,
  summary text check(summary is null or (json_valid(summary) and length(summary)<=150000)),
  csv text check(csv is null or length(cast(csv as blob))<=2097152),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id,provider),
  unique(provider,target)
);
create table if not exists co_provider_oauth (
  state_hash text primary key not null,
  agency_id text not null,
  client_id text not null,
  user_id text not null references user(id) on delete cascade,
  provider text not null check(provider in ('merchant','shopify')),
  target text not null,
  verifier text not null,
  inventory_requested integer not null default 0 check(inventory_requested in (0,1)),
  claimed integer not null default 0 check(claimed in (0,1)),
  expires_at integer not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
create index if not exists co_provider_oauth_expiry on co_provider_oauth(expires_at);
create unique index if not exists co_provider_oauth_target on co_provider_oauth(provider,target);
create unique index if not exists co_provider_oauth_client on co_provider_oauth(agency_id,client_id,provider);
