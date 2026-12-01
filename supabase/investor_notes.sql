-- Investor notes: each investor's promissory notes / loan participations, payments, and the
-- link from a borrower deal to its investor opportunity.
-- Run once in the Supabase SQL editor, after lending_partners.sql. Safe to run more than once.

create table if not exists public.investor_notes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  investor_id uuid not null references public.portal_profiles(id) on delete cascade,
  deal_id text references public.investor_deals(id) on delete set null,
  name text not null,                                   -- e.g. "Gap Note: Aurora, CO"
  principal numeric not null,
  rate numeric not null,                                -- annual %, 12 = 12%
  payment_frequency text not null default 'Monthly',    -- Monthly | Quarterly | At Maturity
  start_date date not null,
  maturity_date date,
  status text not null default 'Active',                -- Active | Extended | Paid Off | Default | Cancelled
  notes text
);
create index if not exists investor_notes_investor_idx on public.investor_notes(investor_id, start_date desc);

create table if not exists public.investor_note_payments (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  note_id uuid not null references public.investor_notes(id) on delete cascade,
  payment_date date not null,
  interest numeric not null default 0,
  principal numeric not null default 0,
  status text not null default 'Paid',                  -- Paid | Scheduled
  memo text
);
create index if not exists investor_note_payments_note_idx on public.investor_note_payments(note_id, payment_date);

-- Borrower deal -> investor opportunity created from it.
alter table public.deal_submissions add column if not exists investor_deal_id text;

alter table public.investor_notes enable row level security;
alter table public.investor_note_payments enable row level security;
