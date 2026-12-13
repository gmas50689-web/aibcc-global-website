-- Rate limit public paid-order download lookups without storing raw IP addresses.
create table if not exists public.digital_delivery_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists digital_delivery_attempts_ip_created_idx
  on public.digital_delivery_attempts (ip_hash, created_at desc);

alter table public.digital_delivery_attempts enable row level security;
revoke all on table public.digital_delivery_attempts from anon, authenticated;
grant all on table public.digital_delivery_attempts to service_role;
