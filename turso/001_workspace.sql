create table if not exists co_agencies (
  id text primary key not null,
  name text not null check (length(trim(name)) between 1 and 100),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create table if not exists co_members (
  agency_id text not null references co_agencies(id) on delete cascade,
  user_id text not null references user(id) on delete cascade,
  role text not null check (role in ('owner','editor','viewer')),
  primary key (agency_id,user_id)
);
create index if not exists co_members_user on co_members(user_id);
create table if not exists co_invites (
  token text primary key not null,
  agency_id text not null references co_agencies(id) on delete cascade,
  email text not null check (length(email) between 3 and 254),
  role text not null check (role in ('editor','viewer')),
  expires_at integer not null,
  unique(agency_id,email)
);
create table if not exists co_clients (
  id text primary key not null,
  agency_id text not null references co_agencies(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  unique(agency_id,id)
);
create unique index if not exists co_client_names on co_clients(agency_id,lower(trim(name)));
create table if not exists co_reports (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  kind text not null check (kind in ('audit','revision')),
  source text not null check (length(source) between 1 and 512),
  metrics text not null check (json_valid(metrics) and length(metrics) <= 2048),
  csv text not null check (length(cast(csv as blob)) between 1 and 2097152),
  created_by text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  unique(agency_id,client_id,id,kind)
);
create index if not exists co_reports_client on co_reports(agency_id,client_id,created_at desc);
create table if not exists co_issues (
  id text primary key not null,
  agency_id text not null,
  client_id text not null,
  title text not null check (length(trim(title)) between 1 and 160),
  assignee_id text,
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  resolution_report_id text,
  resolution_kind text not null default 'revision' check (resolution_kind = 'revision'),
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  foreign key(agency_id,client_id) references co_clients(agency_id,id) on delete cascade,
  foreign key(agency_id,assignee_id) references co_members(agency_id,user_id),
  foreign key(agency_id,client_id,resolution_report_id,resolution_kind) references co_reports(agency_id,client_id,id,kind),
  check ((status = 'resolved') = (resolution_report_id is not null))
);
create index if not exists co_issues_client on co_issues(agency_id,client_id,created_at desc);
create trigger if not exists co_unassign_removed_member before delete on co_members begin
  update co_issues set assignee_id = null where agency_id = old.agency_id and assignee_id = old.user_id;
end;
