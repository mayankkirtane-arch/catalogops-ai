-- Consent is scoped to one provider connection and its current target.
create table if not exists co_publish_automation (
  connection_id text primary key not null references co_provider_connections(id) on delete cascade,
  agency_id text not null,
  client_id text not null,
  provider text not null check(provider in ('shopify','merchant')),
  target text not null,
  actor text not null,
  enabled_at integer not null,
  last_revision integer,
  attempts integer not null default 0 check(attempts between 0 and 3),
  last_attempt integer,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
create index if not exists co_publish_automation_client on co_publish_automation(agency_id,client_id);
