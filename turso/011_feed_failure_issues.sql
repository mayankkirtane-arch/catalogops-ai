-- Preserve existing issues and their report evidence while supporting feed recovery evidence.
create table co_issues_next (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  title text not null check (length(trim(title)) between 1 and 160),
  assignee_id text,
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  resolution_report_id text,
  resolution_kind text not null default 'revision' check (resolution_kind = 'revision'),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  activity_actor_id text,
  feed_monitor_id text references co_monitors(id) on delete cascade,
  feed_error text,
  feed_failed_at integer,
  feed_recovered_at integer,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  foreign key(agency_id,assignee_id) references co_members(agency_id,user_id),
  foreign key(agency_id,client_id,resolution_report_id,resolution_kind) references co_reports(agency_id,client_id,id,kind),
  check (
    (feed_monitor_id is null and feed_error is null and feed_failed_at is null and feed_recovered_at is null
      and (status = 'resolved') = (resolution_report_id is not null))
    or
    (feed_monitor_id is not null and feed_error is not null and feed_failed_at is not null
      and resolution_report_id is null and (status = 'resolved') = (feed_recovered_at is not null))
  )
);

insert into co_issues_next(id,agency_id,client_id,title,assignee_id,status,resolution_report_id,resolution_kind,created_at,activity_actor_id)
select id,agency_id,client_id,title,assignee_id,status,resolution_report_id,resolution_kind,created_at,activity_actor_id
from co_issues;

drop trigger co_unassign_removed_member;
drop table co_issues;
alter table co_issues_next rename to co_issues;
create index if not exists co_issues_client on co_issues(agency_id,client_id,created_at desc);
create trigger if not exists co_unassign_removed_member before delete on co_members begin
  update co_issues set assignee_id = null where agency_id = old.agency_id and assignee_id = old.user_id;
end;

create unique index co_issues_active_feed on co_issues(feed_monitor_id)
where feed_monitor_id is not null and status <> 'resolved';

create trigger if not exists co_activity_issue_created after insert on co_issues
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('issue-created:'||new.id,new.agency_id,new.client_id,'issue','issue.created','Issue added: '||new.title,
    case when new.assignee_id is null then 'Unassigned' else 'An agency teammate was assigned.' end,new.id,new.activity_actor_id,cast(strftime('%s','now') as integer)*1000);
end;



create trigger if not exists co_activity_issue_updated after update of status,assignee_id on co_issues
when old.status<>new.status or old.assignee_id is not new.assignee_id
begin
  insert into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('issue-updated:'||new.id||':'||lower(hex(randomblob(12))),new.agency_id,new.client_id,'issue',
    case when old.status<>new.status then 'issue.status' else 'issue.assignment' end,
    'Issue updated: '||new.title,
    case when old.status<>new.status then 'Status · '||replace(new.status,'_',' ') else case when new.assignee_id is null then 'Unassigned' else 'Assignee changed.' end end,
    new.id,new.activity_actor_id,cast(strftime('%s','now') as integer)*1000);
end;

-- Each saved run comes from the worker's lease-checked write batch.
create trigger co_open_feed_failure_issue after insert on co_monitor_runs
when new.status = 'failed'
begin
  update co_issues set
    feed_error = coalesce(json_extract(new.summary,'$.error'), 'Feed check failed.'),
    feed_failed_at = new.completed_at
  where feed_monitor_id = new.monitor_id and status <> 'resolved'
    and exists(select 1 from co_monitors where id = new.monitor_id and enabled = 1);

  insert into co_issues(id,agency_id,client_id,title,feed_monitor_id,feed_error,feed_failed_at,created_at)
  select new.id,m.agency_id,m.client_id,'Recurring feed failure: ' || m.name,m.id,
    coalesce(json_extract(new.summary,'$.error'), 'Feed check failed.'),new.completed_at,
    strftime('%Y-%m-%dT%H:%M:%fZ',new.completed_at / 1000.0,'unixepoch')
  from co_monitors m
  where m.id = new.monitor_id and m.enabled = 1
    and (select r.status from co_monitor_runs r where r.monitor_id = m.id and r.id <> new.id
      order by r.completed_at desc, r.id desc limit 1) = 'failed'
    and not exists(select 1 from co_issues i where i.feed_monitor_id = m.id and i.status <> 'resolved');
end;

create trigger co_resolve_feed_failure_issue after insert on co_monitor_runs
when new.status = 'success'
begin
  update co_issues set status = 'resolved', feed_recovered_at = new.completed_at, activity_actor_id = null
  where feed_monitor_id = new.monitor_id and status <> 'resolved';
end;
