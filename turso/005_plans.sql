create table if not exists co_plan_limits (
  plan text primary key not null check(plan in ('free','lite','pro','ultra')),
  clients integer not null, seats integer not null, monitors integer not null, min_hours integer not null,
  connections integer not null, reports integer not null, scheduled integer not null check(scheduled in (0,1)), variants integer not null
);
insert into co_plan_limits values ('free',1,1,0,24,0,5,0,0),('lite',1,1,3,24,2,50,1,2000),('pro',5,5,15,6,10,250,1,2000),('ultra',15,15,45,1,30,1000,1,2000)
on conflict(plan) do update set clients=excluded.clients,seats=excluded.seats,monitors=excluded.monitors,min_hours=excluded.min_hours,connections=excluded.connections,reports=excluded.reports,scheduled=excluded.scheduled,variants=excluded.variants;
create table if not exists co_agency_plans (
  agency_id text primary key not null references co_agencies(id) on delete cascade,
  plan text not null references co_plan_limits(plan),
  source text not null check(source in ('free','preview','billing')),
  updated_at integer not null
);
-- Preserve existing development workspaces as complimentary previews. New agencies start free.
insert into co_agency_plans(agency_id,plan,source,updated_at) select id,'pro','preview',unixepoch()*1000 from co_agencies where not exists(select 1 from co_agency_plans p where p.agency_id=co_agencies.id);
create trigger if not exists co_default_agency_plan after insert on co_agencies begin
  insert into co_agency_plans values(new.id,'free','free',unixepoch()*1000);
end;
create view if not exists co_entitlements as select a.id agency_id,coalesce(p.plan,'free') plan,coalesce(p.source,'free') source,l.clients,l.seats,l.monitors,l.min_hours,l.connections,l.reports,l.scheduled,l.variants from co_agencies a left join co_agency_plans p on p.agency_id=a.id join co_plan_limits l on l.plan=coalesce(p.plan,'free');
create trigger if not exists co_limit_client before insert on co_clients when (select count(*) from co_clients where agency_id=new.agency_id)>=(select clients from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_CLIENT_LIMIT'); end;
create trigger if not exists co_limit_seat before insert on co_members when not exists(select 1 from co_members where agency_id=new.agency_id and user_id=new.user_id) and (select count(*) from co_members where agency_id=new.agency_id)>=(select seats from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_SEAT_LIMIT'); end;
create trigger if not exists co_limit_agency_owner before insert on co_members when new.role='owner' and exists(select 1 from co_members where user_id=new.user_id and role='owner' and agency_id<>new.agency_id) begin select raise(abort,'PLAN_AGENCY_LIMIT'); end;
create trigger if not exists co_limit_invite before insert on co_invites when (select count(*) from co_members where agency_id=new.agency_id)>=(select seats from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_SEAT_LIMIT'); end;
create trigger if not exists co_limit_monitor before insert on co_monitors when (select count(*) from co_monitors where agency_id=new.agency_id)>=(select monitors from co_entitlements where agency_id=new.agency_id) or new.interval_hours<(select min_hours from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_MONITOR_LIMIT'); end;
create trigger if not exists co_limit_monitor_resume before update of enabled,interval_hours on co_monitors when new.enabled=1 and ((select monitors from co_entitlements where agency_id=new.agency_id)=0 or new.interval_hours<(select min_hours from co_entitlements where agency_id=new.agency_id)) begin select raise(abort,'PLAN_MONITOR_LIMIT'); end;
create trigger if not exists co_limit_connection before insert on co_provider_connections when (select count(*) from co_provider_connections where agency_id=new.agency_id)>=(select connections from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_CONNECTION_LIMIT'); end;
create trigger if not exists co_limit_oauth before insert on co_provider_oauth when (select count(*) from co_provider_connections where agency_id=new.agency_id)>=(select connections from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_CONNECTION_LIMIT'); end;
create trigger if not exists co_limit_saved_report before insert on co_reports when not exists(select 1 from co_reports where id=new.id) and (select count(*) from co_reports where agency_id=new.agency_id and created_at>=strftime('%Y-%m-01','now'))>=(select reports from co_entitlements where agency_id=new.agency_id) begin select raise(abort,'PLAN_REPORT_LIMIT'); end;
create trigger if not exists co_limit_report_schedule before insert on co_report_schedules when (select scheduled from co_entitlements where agency_id=new.agency_id)=0 begin select raise(abort,'PLAN_SCHEDULE_LIMIT'); end;
create trigger if not exists co_limit_report_resume before update of enabled on co_report_schedules when new.enabled=1 and (select scheduled from co_entitlements where agency_id=new.agency_id)=0 begin select raise(abort,'PLAN_SCHEDULE_LIMIT'); end;
