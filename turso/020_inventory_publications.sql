create table if not exists co_inventory_publications (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  connection_id text not null,
  shop text not null,
  variant_id text not null,
  item_id text not null,
  location_id text not null,
  location_name text not null,
  before_qty integer not null check(before_qty between 0 and 1000000),
  after_qty integer not null check(after_qty between 0 and 1000000),
  creator text not null,
  reviewer text,
  status text not null check(status in ('pending','approved','publishing','verified','restoring','restored','uncertain','conflict','cancelled')),
  pilot_test integer not null default 0 check(pilot_test in (0,1)),
  operation text not null default 'publish' check(operation in ('publish','restore')),
  operation_key text,
  created_at integer not null,
  updated_at integer not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
create unique index if not exists co_inventory_active on co_inventory_publications(connection_id,item_id,location_id)
  where status in ('pending','approved','publishing','restoring','uncertain');
