begin;

create schema if not exists catalogops_private;
revoke all on schema catalogops_private from public, anon, authenticated;
grant usage on schema catalogops_private to authenticated;

create table public.co_agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);

create table public.co_members (
  agency_id uuid not null references public.co_agencies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  primary key (agency_id, user_id)
);
create index co_members_user_id on public.co_members(user_id);

create table catalogops_private.invites (
  token uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.co_agencies(id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254),
  role text not null check (role in ('editor', 'viewer')),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (agency_id, email)
);

create table public.co_clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.co_agencies(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (agency_id, id)
);
create unique index co_client_names on public.co_clients (agency_id, lower(trim(name)));

create table public.co_reports (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  kind text not null check (kind in ('audit', 'revision')),
  source text not null check (char_length(source) between 1 and 512),
  metrics jsonb not null check (jsonb_typeof(metrics) = 'array' and jsonb_array_length(metrics) <= 5 and octet_length(metrics::text) <= 2048),
  csv text not null check (octet_length(csv) between 1 and 2097152),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (agency_id, client_id) references public.co_clients(agency_id, id) on delete cascade,
  unique (agency_id, client_id, id, kind)
);
create index co_reports_history on public.co_reports(agency_id, client_id, created_at desc);

create table public.co_issues (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  title text not null check (char_length(trim(title)) between 1 and 160),
  assignee_id uuid,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  resolution_report_id uuid,
  resolution_kind text generated always as ('revision'::text) stored,
  created_at timestamptz not null default now(),
  foreign key (agency_id, client_id) references public.co_clients(agency_id, id) on delete cascade,
  foreign key (agency_id, assignee_id) references public.co_members(agency_id, user_id) on delete set null (assignee_id),
  foreign key (agency_id, client_id, resolution_report_id, resolution_kind)
    references public.co_reports(agency_id, client_id, id, kind),
  check ((status = 'resolved') = (resolution_report_id is not null))
);
create index co_issues_by_client on public.co_issues(agency_id, client_id, created_at desc);

create function catalogops_private.agency_role(target_agency uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select role from public.co_members
  where agency_id = target_agency and user_id = (select auth.uid())
$$;
revoke all on function catalogops_private.agency_role(uuid) from public;
grant execute on function catalogops_private.agency_role(uuid) to authenticated;

alter table public.co_agencies enable row level security;
alter table public.co_members enable row level security;
alter table public.co_clients enable row level security;
alter table public.co_reports enable row level security;
alter table public.co_issues enable row level security;
alter table catalogops_private.invites enable row level security;

revoke all on public.co_agencies, public.co_members, public.co_clients, public.co_reports, public.co_issues from anon, authenticated, public;
grant select on public.co_agencies, public.co_members, public.co_clients, public.co_reports, public.co_issues to authenticated;
grant insert (agency_id, name) on public.co_clients to authenticated;
grant insert (id, agency_id, client_id, kind, source, metrics, csv) on public.co_reports to authenticated;
grant insert (agency_id, client_id, title, assignee_id) on public.co_issues to authenticated;
grant update (title, assignee_id, status, resolution_report_id) on public.co_issues to authenticated;

create policy agencies_read on public.co_agencies for select to authenticated using (catalogops_private.agency_role(id) is not null);
create policy own_memberships_read on public.co_members for select to authenticated using (user_id = (select auth.uid()));
create policy clients_read on public.co_clients for select to authenticated using (catalogops_private.agency_role(agency_id) is not null);
create policy clients_add on public.co_clients for insert to authenticated with check (catalogops_private.agency_role(agency_id) in ('owner', 'editor'));
create policy reports_read on public.co_reports for select to authenticated using (catalogops_private.agency_role(agency_id) is not null);
create policy reports_add on public.co_reports for insert to authenticated with check (
  catalogops_private.agency_role(agency_id) in ('owner', 'editor') and created_by = (select auth.uid())
);
create policy issues_read on public.co_issues for select to authenticated using (catalogops_private.agency_role(agency_id) is not null);
create policy issues_add on public.co_issues for insert to authenticated with check (catalogops_private.agency_role(agency_id) in ('owner', 'editor'));
create policy issues_edit on public.co_issues for update to authenticated
  using (catalogops_private.agency_role(agency_id) in ('owner', 'editor'))
  with check (catalogops_private.agency_role(agency_id) in ('owner', 'editor'));

create function public.co_create_agency(agency_name text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
  member_id uuid := auth.uid();
begin
  if member_id is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  insert into public.co_agencies(name) values (trim(agency_name)) returning id into new_id;
  insert into public.co_members(agency_id, user_id, role) values (new_id, member_id, 'owner');
  return new_id;
end
$$;

create function public.co_create_invite(target_agency uuid, invite_email text, invite_role text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare new_token uuid;
begin
  if catalogops_private.agency_role(target_agency) is distinct from 'owner' then
    raise exception 'Only the owner can invite teammates' using errcode = '42501';
  end if;
  insert into catalogops_private.invites(agency_id, email, role)
    values (target_agency, lower(trim(invite_email)), invite_role)
    on conflict (agency_id, email) do update set token = gen_random_uuid(), role = excluded.role, expires_at = now() + interval '7 days'
    returning token into new_token;
  return new_token;
end
$$;

create function public.co_accept_invite(invite_token uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  accepted_agency uuid;
  accepted_role text;
  member_id uuid := auth.uid();
begin
  delete from catalogops_private.invites i where token = invite_token and expires_at > now()
    and exists (select 1 from auth.users u where u.id = member_id and u.email_confirmed_at is not null and lower(u.email) = i.email)
    returning agency_id, role into accepted_agency, accepted_role;
  if not found then raise exception 'Invitation is invalid, expired, or for a different email' using errcode = '42501'; end if;
  insert into public.co_members(agency_id, user_id, role) values (accepted_agency, member_id, accepted_role) on conflict do nothing;
  return accepted_agency;
end
$$;

create function public.co_team(target_agency uuid)
returns table (user_id uuid, email text, role text)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, u.email::text, m.role from public.co_members m join auth.users u on u.id = m.user_id
  where m.agency_id = target_agency and catalogops_private.agency_role(target_agency) is not null
  order by u.email
$$;

create function public.co_change_member(target_agency uuid, target_user uuid, next_role text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if catalogops_private.agency_role(target_agency) is distinct from 'owner' then
    raise exception 'Only the owner can manage access' using errcode = '42501';
  end if;
  if next_role = 'remove' then
    delete from public.co_members where agency_id = target_agency and user_id = target_user and role <> 'owner';
    if not found then return false; end if;
    delete from catalogops_private.invites where agency_id = target_agency
      and email = (select lower(email) from auth.users where id = target_user);
    return true;
  end if;
  if next_role not in ('editor', 'viewer') or next_role is null then return false; end if;
  update public.co_members set role = next_role where agency_id = target_agency and user_id = target_user and role <> 'owner';
  return found;
end
$$;

revoke all on function public.co_create_agency(text), public.co_create_invite(uuid,text,text), public.co_accept_invite(uuid), public.co_team(uuid), public.co_change_member(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.co_create_agency(text), public.co_create_invite(uuid,text,text), public.co_accept_invite(uuid), public.co_team(uuid), public.co_change_member(uuid,uuid,text) to authenticated;

commit;
