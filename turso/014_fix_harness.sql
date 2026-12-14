create table if not exists co_fix_jobs (
  id text primary key not null,
  issue_id text not null unique references co_issues(id) on delete cascade,
  status text not null default 'queued' check(status in ('queued','blocked','prepared')),
  revision integer,
  detail text not null default '',
  created_at integer not null
);
create index if not exists co_fix_jobs_queue on co_fix_jobs(status,created_at);

create trigger if not exists co_enqueue_offer_fix after insert on co_issues
when new.feed_offer_key is not null and new.feed_rule in ('price','availability')
begin
  insert into co_fix_jobs(id,issue_id,created_at)
  values(new.id,new.id,new.feed_failed_at);
end;
