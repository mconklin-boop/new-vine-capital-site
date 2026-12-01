-- Secure wire-instruction links for title file parties without a portal login.
-- The email carries only a link; the instructions open after the party enters a one-time
-- code that Cornerstone reads to them by phone. Run once in the Supabase SQL editor.

create table if not exists public.title_wire_access (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_id uuid not null references public.title_files(id) on delete cascade,
  party_id uuid references public.title_parties(id) on delete set null,
  email text not null,
  name text,
  token_hash text not null unique,
  code_hash text not null,
  expires_at timestamptz not null,
  failed_attempts int not null default 0,
  views int not null default 0,
  last_viewed_at timestamptz,
  revoked_at timestamptz,
  created_by text
);
create index if not exists title_wire_access_file_idx on public.title_wire_access(file_id);

alter table public.title_wire_access enable row level security;
