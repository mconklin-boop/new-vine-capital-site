-- Lending partners: lenders NVC brokers deals to, their lending criteria, and every deal sent.
-- Run once in the Supabase SQL editor, after borrower_portal.sql. Safe to run more than once.

create table if not exists public.lending_partners (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  company text not null,
  contact_name text,
  email text not null,
  phone text,
  products text[] not null default '{}',          -- dscr, fix-and-flip, bridge, gap, transactional, emd, first-position
  states text[] not null default '{}',            -- empty = all states
  property_types text[] not null default '{}',    -- empty = all property types
  min_loan numeric,
  max_loan numeric,
  max_ltv numeric,                                -- 0.80 = 80% of the lower of price or value
  min_credit integer,
  min_dscr numeric,
  compensation text,                              -- broker fee / YSP terms
  notes text,
  agreement_on_file boolean not null default false, -- broker/fee agreement signed; required for auto-send
  auto_send boolean not null default true,
  active boolean not null default true
);

create table if not exists public.partner_deal_matches (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  partner_id uuid not null references public.lending_partners(id) on delete cascade,
  deal_id uuid not null references public.deal_submissions(id) on delete cascade,
  token text not null unique,
  status text not null default 'Sent',   -- Sent | Interested | Passed | Package Sent | Funded | Email Failed
  sent_by text,
  sent_at timestamptz,
  responded_at timestamptz,
  response_note text,
  package_sent_at timestamptz,
  unique (partner_id, deal_id)
);
create index if not exists partner_deal_matches_deal_idx on public.partner_deal_matches(deal_id);

alter table public.lending_partners enable row level security;
alter table public.partner_deal_matches enable row level security;
