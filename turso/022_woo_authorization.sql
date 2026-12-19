create table if not exists co_woo_authorizations (
  state_hash text primary key not null,
  user_id text not null references user(id) on delete cascade,
  agency_id text not null,
  client_id text not null,
  origin text not null,
  currency text not null,
  credentials text,
  expires_at integer not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id)
);
