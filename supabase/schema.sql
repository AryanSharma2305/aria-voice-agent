-- Run this once in the Supabase SQL editor.
-- Then press "Reset demo data" in the app to load the six sample orders.

create table orders (
  order_id text primary key,
  customer text not null,
  phone_last4 text not null,
  item text not null,
  value integer not null,
  payment text not null,
  status text not null check (status in ('Processing', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled')),
  notes text not null,
  delivered_days_ago integer
);

create table calls (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,   -- shown as CALL-0007
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  turn integer not null default 0,
  language text,
  settings jsonb not null,
  verified_orders text[] not null default '{}',
  failed_verifications integer not null default 0,
  pending_cancel jsonb,
  tools_used text[] not null default '{}',
  handoff jsonb,
  latencies jsonb not null default '{}',
  record jsonb,
  follow_up_done boolean not null default false
);

create table messages (
  id bigint generated always as identity primary key,
  call_id uuid not null references calls (id) on delete cascade,
  turn integer not null,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null,
  tool_calls jsonb,
  tool_call_id text,
  tool_name text,
  created_at timestamptz not null default now()
);

create index messages_call_id on messages (call_id, id);
create index calls_started_at on calls (started_at);

-- Lock the tables. With row level security on and no policies, the public key can
-- read nothing. Only our server, using the secret key, can reach the data.
alter table orders enable row level security;
alter table calls enable row level security;
alter table messages enable row level security;

-- Newer Supabase projects do not give the server key table access by default.
grant usage on schema public to service_role;
grant select, insert, update, delete on orders, calls, messages to service_role;
