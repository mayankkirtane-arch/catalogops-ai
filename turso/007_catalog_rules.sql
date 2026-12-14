create table if not exists co_catalog_rules (
  agency_id text not null,
  client_id text not null,
  version integer not null check(version > 0),
  config text not null check(length(cast(config as blob)) <= 65536),
  updated_at integer not null,
  updated_by text not null,
  primary key (agency_id,client_id),
  foreign key (agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
