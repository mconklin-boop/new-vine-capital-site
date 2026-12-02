-- Social leads pulled from the "Social Leads Log" Google Sheet (Leads tab).
-- New table only; no existing tables change. Run once in the Supabase SQL editor.

create table if not exists public.social_leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source text not null default 'Facebook',
  source_detail text,              -- C Source, e.g. "Facebook Group"
  brand text,                      -- B Brand
  date_found date,                 -- A
  name text not null,              -- D
  post_link text not null unique,  -- E (duplicate check)
  group_name text,                 -- F
  need text,                       -- G What They Need
  contact_info text,               -- H
  email text,
  phone text,
  lead_status text,                -- I (sheet status, e.g. Comment Posted)
  date_commented date,             -- J
  no_recomment_until date,         -- K
  next_follow_up date,             -- L
  logged_by text,                  -- O
  sheet_notes text,                -- P
  status text not null default 'New', -- portal working status: New, Contacted, Qualified, Converted, Dead
  admin_notes text,
  contact_id uuid,                 -- optional link to crm_contacts after conversion
  sheet_row int
);
create index if not exists social_leads_status_idx on public.social_leads(status, created_at desc);

alter table public.social_leads enable row level security;
-- No RLS policies on purpose: only the server (service role key) reads and writes this table.
