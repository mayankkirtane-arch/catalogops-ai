create table if not exists co_help_quota (
  bucket text primary key not null,
  day integer not null,
  used integer not null check(used>=0),
  minute integer not null,
  minute_used integer not null check(minute_used>=0)
);
