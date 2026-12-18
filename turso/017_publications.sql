-- Keep publication evidence even when a provider is disconnected.
create table if not exists co_publications (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  connection_id text not null,
  provider text not null check(provider in ('merchant','shopify')),
  target text not null,
  source text not null,
  item text not null,
  product_id text not null,
  revision integer not null,
  actor text not null,
  before_title text not null,
  after_title text not null,
  rollback_of text unique references co_publications(id),
  created_at integer not null,
  attempts integer not null default 0,
  last_check integer,
  verified_at integer,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
create unique index if not exists co_publish_once on co_publications(agency_id,client_id,provider,revision) where rollback_of is null;
create unique index if not exists co_publish_pending on co_publications(provider,target) where verified_at is null;
create index if not exists co_publish_history on co_publications(agency_id,client_id,created_at desc);
