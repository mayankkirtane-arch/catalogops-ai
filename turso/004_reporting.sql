create table if not exists co_report_schedules (
  agency_id text primary key not null references co_agencies(id) on delete cascade,
  interval_hours integer not null check(interval_hours in (24,168)),
  enabled integer not null default 1 check(enabled in (0,1)),
  next_run integer not null,
  lease_token text,
  lease_until integer not null default 0
);
create index if not exists co_report_schedules_due on co_report_schedules(enabled,next_run,lease_until);
create table if not exists co_agency_report_runs (
  id text primary key not null,
  agency_id text not null references co_agencies(id) on delete cascade,
  completed_at integer not null,
  summary text not null check(json_valid(summary) and length(summary)<=100000),
  csv text not null check(length(cast(csv as blob))<=2097152)
);
create index if not exists co_agency_report_runs_order on co_agency_report_runs(agency_id,completed_at desc);
