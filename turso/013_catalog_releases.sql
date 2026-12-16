create table if not exists co_approval_exports (
  agency_id text not null,
  client_id text not null,
  revision integer not null,
  csv text not null,
  primary key(agency_id,client_id,revision),
  foreign key(agency_id,client_id,revision) references co_catalog_reviews(agency_id,client_id,revision) on delete cascade
);

-- Seed the current approval and the previous approval if its draft is still retained.
insert or ignore into co_approval_exports
select agency_id, client_id, revision, csv from co_approved_catalogs;
insert or ignore into co_approval_exports
select v.agency_id,v.client_id,v.revision,v.csv
from co_approved_catalogs a
join co_catalog_reviews r on r.agency_id=a.agency_id and r.client_id=a.client_id
join co_catalog_versions v on v.id=r.version_id and v.agency_id=r.agency_id and v.client_id=r.client_id
where r.status='approved' and r.revision=(
  select max(prior.revision) from co_catalog_reviews prior
  where prior.agency_id=a.agency_id and prior.client_id=a.client_id
    and prior.status='approved' and prior.revision<a.revision
);

create trigger if not exists co_keep_approval_exports after update of status on co_catalog_reviews
when new.status='approved' and old.status='pending'
begin
  insert into co_approval_exports(agency_id,client_id,revision,csv)
  select new.agency_id,new.client_id,new.revision,v.csv from co_catalog_versions v where v.id=new.version_id;
  delete from co_approval_exports where agency_id=new.agency_id and client_id=new.client_id
    and revision not in (select revision from co_approval_exports
      where agency_id=new.agency_id and client_id=new.client_id order by revision desc limit 2);
end;

create table if not exists co_catalog_releases (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  revision integer not null,
  monitor_id text references co_monitors(id) on delete set null,
  monitor_name text not null,
  recorded_by text not null,
  recorded_at integer not null,
  tracked text not null check(json_valid(tracked)),
  checked_at integer,
  check_status text check(check_status in ('success','failed')),
  check_summary text check(check_summary is null or json_valid(check_summary)),
  check_results text check(check_results is null or json_valid(check_results)),
  foreign key(agency_id,client_id,revision) references co_catalog_reviews(agency_id,client_id,revision) on delete cascade,
  unique(agency_id,client_id,monitor_id,revision)
);
create index if not exists co_releases_recent on co_catalog_releases(agency_id,client_id,recorded_at desc,id desc);
