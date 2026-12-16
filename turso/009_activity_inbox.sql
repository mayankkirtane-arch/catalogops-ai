-- Durable, tenant-scoped activity for workspace events. Keep only recent events
-- per agency so feed workers cannot grow this table without bound.
create table if not exists co_activity_events (
  id text primary key not null,
  agency_id text not null references co_agencies(id) on delete cascade,
  client_id text,
  category text not null check(category in ('feed','store','catalog','review','issue','report')),
  event_type text not null check(length(event_type) between 1 and 64),
  title text not null check(length(title) between 1 and 160),
  detail text not null default '' check(length(detail)<=1000),
  reference_id text not null,
  actor_id text,
  created_at integer not null,
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade
);
create index if not exists co_activity_recent on co_activity_events(agency_id,created_at desc,id desc);
create index if not exists co_activity_client on co_activity_events(agency_id,client_id,created_at desc);

create table if not exists co_activity_reads (
  event_id text not null references co_activity_events(id) on delete cascade,
  user_id text not null references user(id) on delete cascade,
  read_at integer not null,
  primary key(event_id,user_id)
);
create index if not exists co_activity_reads_user on co_activity_reads(user_id,event_id);

create trigger if not exists co_activity_bound after insert on co_activity_events
begin
  delete from co_activity_events where agency_id=new.agency_id and id not in
    (select id from co_activity_events where agency_id=new.agency_id order by created_at desc,id desc limit 5000);
end;

create trigger if not exists co_activity_monitor_run after insert on co_monitor_runs
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  select 'monitor-run:'||new.id,m.agency_id,m.client_id,'feed',
    case new.status when 'failed' then 'feed.failed' else 'feed.checked' end,
    case new.status when 'failed' then m.name||' check failed' else m.name||' check completed' end,
    case when new.status='failed' then coalesce(json_extract(new.summary,'$.error'),'The feed could not be checked.')
      else coalesce(json_extract(new.summary,'$.health'),'Feed audit completed.')||
        case when json_extract(new.summary,'$.errors') is not null then ' · '||json_extract(new.summary,'$.errors')||' errors' else '' end||
        case when json_extract(new.summary,'$.warnings') is not null then ' · '||json_extract(new.summary,'$.warnings')||' warnings' else '' end end,
    new.id,new.completed_at
  from co_monitors m where m.id=new.monitor_id;
end;

create trigger if not exists co_activity_monitor_created after insert on co_monitors
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('monitor-created:'||new.id,new.agency_id,new.client_id,'feed','feed.connected',new.name||' feed connected',
    'Automated checks are configured.',new.id,cast(strftime('%s','now') as integer)*1000);
end;

create trigger if not exists co_activity_monitor_toggled after update of enabled on co_monitors
when old.enabled<>new.enabled
begin
  insert into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('monitor-state:'||new.id||':'||new.enabled||':'||strftime('%s','now'),new.agency_id,new.client_id,'feed',
    case new.enabled when 1 then 'feed.resumed' else 'feed.paused' end,
    new.name||case new.enabled when 1 then ' monitoring resumed' else ' monitoring paused' end,
    case new.enabled when 1 then 'Scheduled checks are active.' else 'Scheduled checks are paused.' end,
    new.id,cast(strftime('%s','now') as integer)*1000);
end;

create trigger if not exists co_activity_provider_connected after insert on co_provider_connections
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('provider-connected:'||new.id,new.agency_id,new.client_id,'store','store.connected',
    case new.provider when 'merchant' then 'Google Merchant Center connected' else 'Shopify connected' end,
    'The first catalog snapshot was imported.',new.id,new.created_at);
end;

create trigger if not exists co_activity_provider_synced after update of last_sync on co_provider_connections
when new.last_sync is not null and new.last_sync is not old.last_sync
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('provider-sync:'||new.id||':'||new.last_sync,new.agency_id,new.client_id,'store','store.synced',
    case new.provider when 'merchant' then 'Google Merchant Center sync completed' else 'Shopify sync completed' end,
    'A fresh catalog snapshot is ready to review.',new.id,new.last_sync);
end;

create trigger if not exists co_activity_provider_failed after update of last_error on co_provider_connections
when new.last_error is not null and new.last_error is not old.last_error
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('provider-failed:'||new.id||':'||coalesce(new.last_attempt,cast(strftime('%s','now') as integer)*1000),
    new.agency_id,new.client_id,'store','store.failed',
    case new.provider when 'merchant' then 'Google Merchant Center sync failed' else 'Shopify sync failed' end,
    new.last_error,new.id,coalesce(new.last_attempt,cast(strftime('%s','now') as integer)*1000));
end;

create trigger if not exists co_activity_provider_disconnected after delete on co_provider_connections
begin
  insert into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('provider-disconnected:'||old.id||':'||cast(strftime('%s','now') as integer),old.agency_id,old.client_id,
    'store','store.disconnected',case old.provider when 'merchant' then 'Google Merchant Center disconnected' else 'Shopify disconnected' end,
    'The saved connection and cached snapshot were removed.',old.id,cast(strftime('%s','now') as integer)*1000);
end;

create trigger if not exists co_activity_catalog_revision after insert on co_catalog_versions
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('catalog-revision:'||new.id,new.agency_id,new.client_id,'catalog','catalog.revision',
    'Catalog revision '||new.revision||' saved',new.operation||' · '||new.row_count||' rows',new.id,new.created_by,new.created_at);
end;

create trigger if not exists co_activity_review_submitted after insert on co_catalog_reviews
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  select 'review:'||new.version_id||':submitted',new.agency_id,new.client_id,'review','review.submitted',
    'Catalog revision '||new.revision||' submitted for review','A teammate needs to approve this revision or request changes.',
    new.version_id,new.requested_by,new.requested_at;
end;

create trigger if not exists co_activity_review_decided after update of status on co_catalog_reviews
when new.status<>old.status and new.status in ('approved','changes','superseded')
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('review:'||new.version_id||':'||new.status,new.agency_id,new.client_id,'review',
    case new.status when 'approved' then 'review.approved' when 'changes' then 'review.changes' else 'review.superseded' end,
    'Catalog revision '||new.revision||case new.status when 'approved' then ' approved' when 'changes' then ' needs changes' else ' replaced by a newer revision' end,
    case new.status when 'approved' then 'The reviewed revision was approved.' when 'changes' then 'The reviewer left feedback on this revision.' else 'A newer catalog revision closed this request.' end,
    new.version_id,new.decided_by,coalesce(new.decided_at,cast(strftime('%s','now') as integer)*1000));
end;

create trigger if not exists co_activity_issue_created after insert on co_issues
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('issue-created:'||new.id,new.agency_id,new.client_id,'issue','issue.created','Issue added: '||new.title,
    case when new.assignee_id is null then 'Unassigned' else 'An agency teammate was assigned.' end,new.id,cast(strftime('%s','now') as integer)*1000);
end;

create trigger if not exists co_activity_issue_updated after update of status,assignee_id on co_issues
when old.status<>new.status or old.assignee_id is not new.assignee_id
begin
  insert into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
  values('issue-updated:'||new.id||':'||lower(hex(randomblob(12))),new.agency_id,new.client_id,'issue',
    case when old.status<>new.status then 'issue.status' else 'issue.assignment' end,
    'Issue updated: '||new.title,
    case when old.status<>new.status then 'Status · '||replace(new.status,'_',' ') else case when new.assignee_id is null then 'Unassigned' else 'Assignee changed.' end end,
    new.id,cast(strftime('%s','now') as integer)*1000);
end;

create trigger if not exists co_activity_report_saved after insert on co_reports
begin
  insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
  values('report:'||new.id,new.agency_id,new.client_id,'report','report.saved',
    case new.kind when 'audit' then 'Feed audit saved' else 'Revision review saved' end,
    new.source,new.id,new.created_by,cast(strftime('%s',new.created_at) as integer)*1000);
end;

create trigger if not exists co_activity_agency_report after insert on co_agency_report_runs
begin
  insert or ignore into co_activity_events(id,agency_id,category,event_type,title,detail,reference_id,created_at)
  values('agency-report:'||new.id,new.agency_id,'report','report.generated','Agency report generated',
    'A scheduled or manually requested workspace snapshot is ready.',new.id,new.completed_at);
end;

-- Seed an initial view of currently retained records for workspaces that already
-- have monitor history, revisions, review decisions, saved reports or issues.
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
select 'monitor-run:'||r.id,m.agency_id,m.client_id,'feed',case r.status when 'failed' then 'feed.failed' else 'feed.checked' end,
  m.name||case r.status when 'failed' then ' check failed' else ' check completed' end,
  case when r.status='failed' then coalesce(json_extract(r.summary,'$.error'),'The feed could not be checked.') else 'Historical feed check.' end,
  r.id,r.completed_at from co_monitor_runs r join co_monitors m on m.id=r.monitor_id;

insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
select 'provider-connected:'||id,agency_id,client_id,'store','store.connected',
  case provider when 'merchant' then 'Google Merchant Center connected' else 'Shopify connected' end,
  'Existing store connection.',id,created_at from co_provider_connections;
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
select 'provider-sync:'||id||':'||last_sync,agency_id,client_id,'store','store.synced',
  case provider when 'merchant' then 'Google Merchant Center sync completed' else 'Shopify sync completed' end,
  'Latest available catalog snapshot.',id,last_sync from co_provider_connections where last_sync is not null;
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
select 'provider-failed:'||id||':'||coalesce(last_attempt,created_at),agency_id,client_id,'store','store.failed',
  case provider when 'merchant' then 'Google Merchant Center sync failed' else 'Shopify sync failed' end,
  last_error,id,coalesce(last_attempt,created_at) from co_provider_connections where last_error is not null;

insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
select 'catalog-revision:'||id,agency_id,client_id,'catalog','catalog.revision','Catalog revision '||revision||' saved',
  operation||' · '||row_count||' rows',id,created_by,created_at from co_catalog_versions;
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
select 'review:'||version_id||':submitted',agency_id,client_id,'review','review.submitted',
  'Catalog revision '||revision||' submitted for review','A teammate needs to approve this revision or request changes.',
  version_id,requested_by,requested_at from co_catalog_reviews;
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
select 'review:'||version_id||':'||status,agency_id,client_id,'review',
  case status when 'approved' then 'review.approved' when 'changes' then 'review.changes' else 'review.superseded' end,
  'Catalog revision '||revision||case status when 'approved' then ' approved' when 'changes' then ' needs changes' else ' replaced by a newer revision' end,
  case status when 'approved' then 'The reviewed revision was approved.' when 'changes' then 'The reviewer left feedback on this revision.' else 'A newer catalog revision closed this request.' end,
  version_id,decided_by,coalesce(decided_at,requested_at) from co_catalog_reviews where status<>'pending';

insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,created_at)
select 'issue-created:'||id,agency_id,client_id,'issue','issue.created','Issue added: '||title,
  case when assignee_id is null then 'Unassigned' else 'An agency teammate was assigned.' end,
  id,cast(strftime('%s',created_at) as integer)*1000 from co_issues;
insert or ignore into co_activity_events(id,agency_id,client_id,category,event_type,title,detail,reference_id,actor_id,created_at)
select 'report:'||id,agency_id,client_id,'report','report.saved',case kind when 'audit' then 'Feed audit saved' else 'Revision review saved' end,
  source,id,created_by,cast(strftime('%s',created_at) as integer)*1000 from co_reports;
insert or ignore into co_activity_events(id,agency_id,category,event_type,title,detail,reference_id,created_at)
select 'agency-report:'||id,agency_id,'report','report.generated','Agency report generated',
  'A scheduled or manually requested workspace snapshot is ready.',id,completed_at from co_agency_report_runs;
