create table if not exists co_billing_accounts (
  agency_id text primary key not null references co_agencies(id) on delete cascade,
  customer_id text unique,
  subscription_id text unique,
  subscription_status text,
  checkout_id text,
  checkout_plan text,
  lease_token text,
  lease_until integer not null default 0,
  last_event_at integer not null default 0
);
create table if not exists co_billing_events (
  id text primary key not null,
  received_at integer not null
);
