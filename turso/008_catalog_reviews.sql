-- Keep decision history even after the catalog's rolling 20-version window expires.
create table if not exists co_catalog_reviews (
  agency_id text not null,
  client_id text not null,
  revision integer not null check(revision>0),
  version_id text not null unique,
  requested_by text not null,
  requested_at integer not null,
  request_note text not null check(length(request_note)<=1000),
  status text not null default 'pending' check(status in ('pending','approved','changes','superseded')),
  decided_by text,
  decided_at integer,
  feedback text not null default '' check(length(feedback)<=1000),
  primary key(agency_id,client_id,revision),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  check(decided_by is null or decided_by<>requested_by),
  check(status<>'changes' or length(trim(feedback))>0),
  check((status in ('pending','superseded') and decided_at is null and decided_by is null)
     or (status in ('approved','changes') and decided_at is not null and decided_by is not null))
);
create index if not exists co_reviews_pending on co_catalog_reviews(agency_id,requested_at) where status='pending';

create table if not exists co_approved_catalogs (
  agency_id text not null,
  client_id text not null,
  revision integer not null,
  csv text not null,
  primary key(agency_id,client_id),
  foreign key(agency_id,client_id,revision) references co_catalog_reviews(agency_id,client_id,revision) on delete cascade
);

create trigger if not exists co_supersede_catalog_review after insert on co_catalog_versions
begin
  update co_catalog_reviews set status='superseded'
  where agency_id=new.agency_id and client_id=new.client_id and revision<new.revision and status='pending';
end;

create trigger if not exists co_save_approved_catalog after update of status on co_catalog_reviews
when new.status='approved' and old.status='pending'
begin
  insert into co_approved_catalogs(agency_id,client_id,revision,csv)
    values(new.agency_id,new.client_id,new.revision,(select csv from co_catalog_versions where id=new.version_id))
    on conflict(agency_id,client_id) do update set revision=excluded.revision,csv=excluded.csv;
end;
