create table if not exists co_email_preferences (
  agency_id text not null,
  user_id text not null,
  feed_alerts integer not null default 0 check(feed_alerts in (0,1)),
  report_delivery integer not null default 0 check(report_delivery in (0,1)),
  enabled_at integer not null,
  primary key(agency_id,user_id),
  foreign key(agency_id,user_id) references co_members(agency_id,user_id) on delete cascade
);
create table if not exists co_email_outbox (
  id text primary key not null,
  agency_id text not null,
  user_id text not null,
  kind text not null check(kind in ('feed','report')),
  source_id text not null,
  created_at integer not null,
  next_attempt integer not null,
  attempts integer not null default 0,
  lease_token text,
  lease_until integer not null default 0,
  sent_at integer,
  failed_at integer,
  unique(agency_id,user_id,kind,source_id),
  foreign key(agency_id,user_id) references co_email_preferences(agency_id,user_id) on delete cascade
);
create index if not exists co_email_outbox_due on co_email_outbox(next_attempt,lease_until) where sent_at is null and failed_at is null;
