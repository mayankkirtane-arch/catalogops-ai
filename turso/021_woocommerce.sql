create table if not exists co_woo_connections (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  origin text not null,
  currency text not null,
  credentials text not null,
  csv text,
  rows_count integer not null default 0,
  last_sync integer,
  last_error text,
  lease_token text,
  lease_until integer not null default 0,
  last_attempt integer,
  created_at integer not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id),
  unique(origin)
);
create trigger if not exists co_woo_connection_limit before insert on co_woo_connections
when (select count(*) from co_woo_connections where agency_id=new.agency_id)
   + (select count(*) from co_provider_connections where agency_id=new.agency_id)
   >= coalesce((select connections from co_entitlements where agency_id=new.agency_id),0)
begin select raise(abort,'PLAN_CONNECTION_LIMIT'); end;
create trigger if not exists co_provider_combined_limit before insert on co_provider_connections
when (select count(*) from co_woo_connections where agency_id=new.agency_id)
   + (select count(*) from co_provider_connections where agency_id=new.agency_id)
   >= coalesce((select connections from co_entitlements where agency_id=new.agency_id),0)
begin select raise(abort,'PLAN_CONNECTION_LIMIT'); end;
