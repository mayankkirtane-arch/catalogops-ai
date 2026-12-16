create table if not exists co_fix_job_events (
  id integer primary key,
  job_id text not null references co_fix_jobs(id) on delete cascade,
  phase text not null,
  happened_at integer not null,
  detail text not null default '',
  edits text check(edits is null or json_valid(edits))
);
create index if not exists co_fix_job_events_recent on co_fix_job_events(job_id,id desc);

insert into co_fix_job_events(job_id,phase,happened_at,detail)
select j.id,j.status,case when j.status='queued' then j.created_at else unixepoch()*1000 end,
  case when j.status='queued' then coalesce(i.feed_error,'')
       else 'Status recorded when history was enabled. '||j.detail end
from co_fix_jobs j join co_issues i on i.id=j.issue_id
where not exists(select 1 from co_fix_job_events e where e.job_id=j.id);

create trigger if not exists co_fix_job_queued after insert on co_fix_jobs
begin
  insert into co_fix_job_events(job_id,phase,happened_at,detail)
  values(new.id,'queued',new.created_at,coalesce((select feed_error from co_issues where id=new.issue_id),''));
end;

create trigger if not exists co_fix_job_progress after update of status on co_fix_jobs
when old.status<>new.status
begin
  insert into co_fix_job_events(job_id,phase,happened_at,detail)
  values(new.id,case when new.status='queued' then 'retry' else new.status end,
    unixepoch()*1000,case when new.status='prepared' then 'Draft revision '||new.revision||' saved' else new.detail end);
end;

create trigger if not exists co_fix_job_review_requested after insert on co_catalog_reviews
when new.status='pending'
begin
  insert into co_fix_job_events(job_id,phase,happened_at)
  select j.id,'review-requested',new.requested_at from co_fix_jobs j
  join co_issues i on i.id=j.issue_id
  where i.agency_id=new.agency_id and i.client_id=new.client_id and j.revision=new.revision;
end;

create trigger if not exists co_fix_job_review_decided after update of status on co_catalog_reviews
when old.status<>new.status
begin
  insert into co_fix_job_events(job_id,phase,happened_at,detail)
  select j.id,new.status,coalesce(new.decided_at,unixepoch()*1000),new.feedback from co_fix_jobs j
  join co_issues i on i.id=j.issue_id
  where i.agency_id=new.agency_id and i.client_id=new.client_id and j.revision=new.revision;
end;

create trigger if not exists co_fix_job_publication after insert on co_catalog_releases
begin
  insert into co_fix_job_events(job_id,phase,happened_at,detail)
  select j.id,'published',new.recorded_at,new.monitor_name from co_fix_jobs j
  join co_issues i on i.id=j.issue_id
  where i.agency_id=new.agency_id and i.client_id=new.client_id
    and i.feed_monitor_id=new.monitor_id and j.revision=new.revision;
end;

create trigger if not exists co_fix_job_verification after update of checked_at on co_catalog_releases
when new.checked_at is not null
begin
  insert into co_fix_job_events(job_id,phase,happened_at,detail)
  select j.id,case when new.check_status='failed' then 'check-failed'
      when exists(select 1 from json_each(new.check_results) t
        where json_extract(t.value,'$.id')=j.issue_id and json_extract(t.value,'$.outcome')='cleared') then 'verified'
      else 'unconfirmed' end,
    new.checked_at,coalesce(json_extract(new.check_summary,'$.error'),'')
  from co_fix_jobs j join co_issues i on i.id=j.issue_id
  where i.agency_id=new.agency_id and i.client_id=new.client_id
    and i.feed_monitor_id=new.monitor_id and j.revision=new.revision;
end;
