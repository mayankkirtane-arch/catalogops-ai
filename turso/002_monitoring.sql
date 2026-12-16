create table if not exists co_monitors (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  name text not null check(length(name) between 1 and 100),
  url text not null check(length(url) between 1 and 2048),
  interval_hours integer not null check(interval_hours in (1,6,12,24)),
  enabled integer not null default 1 check(enabled in (0,1)),
  next_run integer not null,
  lease_token text,
  lease_until integer not null default 0,
  snapshot text check(snapshot is null or (json_valid(snapshot) and length(snapshot)<=4000000)),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id,name)
);
create index if not exists co_monitors_due on co_monitors(enabled,next_run,lease_until);
create table if not exists co_monitor_runs (
  id text primary key not null,
  monitor_id text not null references co_monitors(id) on delete cascade,
  completed_at integer not null,
  status text not null check(status in ('success','failed')),
  summary text not null check(json_valid(summary) and length(summary)<=100000)
);
create index if not exists co_monitor_runs_order on co_monitor_runs(monitor_id,completed_at desc);
