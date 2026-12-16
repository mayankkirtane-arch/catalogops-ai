create table if not exists co_catalog_versions (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  revision integer not null check(revision>0),
  source text not null check(length(source) between 1 and 512),
  operation text not null check(operation in ('import','edit','add','remove','restore','provider')),
  row_count integer not null check(row_count between 1 and 2000),
  csv text not null check(length(cast(csv as blob)) between 1 and 524288),
  created_at integer not null,
  created_by text not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id,revision)
);
create index if not exists co_catalog_latest on co_catalog_versions(agency_id,client_id,revision desc);
create trigger if not exists co_limit_catalog_rows before insert on co_catalog_versions when new.row_count>coalesce((select case when plan='free' then 500 else variants end from co_entitlements where agency_id=new.agency_id),0) begin select raise(abort,'PLAN_CATALOG_LIMIT'); end;
