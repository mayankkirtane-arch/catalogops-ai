alter table co_monitor_runs add column activity_actor_id text;

alter table co_monitors add column activity_actor_id text;

alter table co_issues add column activity_actor_id text;

drop trigger co_activity_monitor_run;

create trigger if not exists co_activity_monitor_run after insert on co_monitor_runs
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  select 'monitor-run:'||new.id,m.agency_id,m.client_id,'feed',
    case new.status when 'failed' then 'feed.failed' else 'feed.checked' end,
    case new.status when 'failed' then m.name||' check failed' else m.name||' check completed' end,
    case when new.status='failed' then coalesce(json_extract(new.summary,'$.error'),'The feed could not be checked.')
      else coalesce(json_extract(new.summary,'$.health'),'Feed audit completed.')||
        case when json_extract(new.summary,'$.errors') is not null then ' · '||json_extract(new.summary,'$.errors')||' errors' else '' end||
        case when json_extract(new.summary,'$.warnings') is not null then ' · '||json_extract(new.summary,'$.warnings')||' warnings' else '' end end,
    new.id,new.activity_actor_id,new.completed_at
  from co_monitors m where m.id=new.monitor_id;
end;

drop trigger co_activity_monitor_created;

create trigger if not exists co_activity_monitor_created after insert on co_monitors
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('monitor-created:'||new.id,new.agency_id,new.client_id,'feed','feed.connected',new.name||' feed connected',
    'Automated checks are configured.',new.id,new.activity_actor_id,cast(strftime('%s','now') as integer)*1000);
end;

drop trigger co_activity_monitor_toggled;

create trigger if not exists co_activity_monitor_toggled after update of enabled on co_monitors
when old.enabled<>new.enabled
begin
  insert into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('monitor-state:'||new.id||':'||lower(hex(randomblob(12))),new.agency_id,new.client_id,'feed',
    case new.enabled when 1 then 'feed.resumed' else 'feed.paused' end,
    new.name||case new.enabled when 1 then ' monitoring resumed' else ' monitoring paused' end,
    case new.enabled when 1 then 'Scheduled checks are active.' else 'Scheduled checks are paused.' end,
    new.id,new.activity_actor_id,cast(strftime('%s','now') as integer)*1000);
end;

drop trigger co_activity_issue_created;

create trigger if not exists co_activity_issue_created after insert on co_issues
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('issue-created:'||new.id,new.agency_id,new.client_id,'issue','issue.created','Issue added: '||new.title,
    case when new.assignee_id is null then 'Unassigned' else 'An agency teammate was assigned.' end,new.id,new.activity_actor_id,cast(strftime('%s','now') as integer)*1000);
end;

drop trigger co_activity_issue_updated;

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
