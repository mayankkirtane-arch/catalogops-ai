create table if not exists co_feed_outputs (
  monitor_id text primary key references co_monitors(id) on delete cascade,
  edit_limit integer not null check(edit_limit in (10,100,1000)),
  generation text not null,
  password_hash text,
  checked_at integer,
  detail text,
  csv text check(length(cast(csv as blob))<=524288)
);

create table if not exists co_sync_schedules (
  connection_id text primary key references co_provider_connections(id) on delete cascade,
  hours integer not null check(hours in (1,6,12,24)),
  next_sync integer not null,
  failures integer not null default 0
);
create index if not exists co_sync_due on co_sync_schedules(next_sync);

create trigger if not exists co_sync_finished after update of lease_token on co_provider_connections
when old.lease_token is not null and new.lease_token is null
begin
  update co_sync_schedules set
    next_sync=max(unixepoch()*1000,new.last_attempt) + case
      when new.last_error is null or new.last_error like 'Provider denied%' then hours*3600000
      when failures=0 then 300000 when failures=1 then 900000 else hours*3600000 end,
    failures=case when new.last_error is null then 0 else failures+1 end
  where connection_id=new.id;
end;

create table if not exists co_priority_models (
  agency_id text not null,
  client_id text not null,
  provider text not null check(provider in ('openai','google','anthropic','xai')),
  model text not null,
  encrypted_key text not null,
  daily_limit integer not null check(daily_limit between 1 and 100),
  usage_day text not null default '',
  calls integer not null default 0,
  primary key(agency_id,client_id),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
