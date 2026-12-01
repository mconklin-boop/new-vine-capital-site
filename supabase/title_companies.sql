-- Multiple title companies (Stewart Title and others). Each title file picks one; the title
-- order goes to that company. Also adds the lender assignment on deals. Run once in the Supabase SQL editor, after title_files.sql.

create table if not exists public.title_companies (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,                 -- e.g. Stewart Title
  order_emails text not null,         -- comma-separated
  contact_name text,
  phone text,
  notes text,
  is_default boolean not null default false,
  active boolean not null default true
);

alter table public.title_files add column if not exists title_company_id uuid references public.title_companies(id) on delete set null;
alter table public.title_files add column if not exists lender_partner_id uuid;

-- Lender chosen on the deal when it comes in: New Vine Capital (null + funding_source 'NVC')
-- or a lending partner. The title file takes its lender from here.
alter table public.deal_submissions add column if not exists assigned_partner_id uuid references public.lending_partners(id) on delete set null;
alter table public.deal_submissions add column if not exists funding_source text;

alter table public.title_companies enable row level security;
