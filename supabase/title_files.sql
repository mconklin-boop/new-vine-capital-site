-- Cornerstone Settlement Group title workspace: title files (NVC deals and outside files),
-- parties, activity, documents and settings. Stewart Title is the underwriter/agent behind
-- Cornerstone; only Cornerstone communicates with buyers, sellers and lenders.
-- Run once in the Supabase SQL editor, after investor_notes.sql. Safe to run more than once.

create table if not exists public.title_files (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  file_number text not null unique,                 -- CSG-2026-0001
  deal_id uuid references public.deal_submissions(id) on delete set null,
  source text not null default 'NVC',              -- NVC | Outside
  transaction_type text not null default 'Purchase',-- Purchase | Refinance | Double Close | Cash Purchase
  status text not null default 'Opened',
  property_address text, property_city text, property_state text, property_zip text, property_county text,
  purchase_price numeric, loan_amount numeric,
  closing_date date,
  stewart_file_number text, stewart_ordered_at timestamptz, commitment_received_at timestamptz,
  emd_amount numeric, emd_due_date date, emd_requested_at timestamptz, emd_received_at timestamptz, emd_received_amount numeric,
  signing_at timestamptz, signing_location text, signing_notes text,
  lender_name text, lender_contact text, lender_email text, lender_phone text, lender_loan_number text,
  checklist jsonb not null default '{}'::jsonb,
  notes text
);
create index if not exists title_files_deal_idx on public.title_files(deal_id);
create index if not exists title_files_status_idx on public.title_files(status);

create table if not exists public.title_parties (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_id uuid not null references public.title_files(id) on delete cascade,
  role text not null,          -- Buyer / Borrower | Seller | Lender | Buyer Agent | Seller Agent | Wholesaler | Attorney | Other
  name text not null, email text, phone text, company text
);
create index if not exists title_parties_file_idx on public.title_parties(file_id);

create table if not exists public.title_activity (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_id uuid not null references public.title_files(id) on delete cascade,
  type text not null,          -- note | email | status | stewart | emd | document
  summary text not null,
  body text,
  created_by text
);
create index if not exists title_activity_file_idx on public.title_activity(file_id, created_at desc);

create table if not exists public.title_documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_id uuid not null references public.title_files(id) on delete cascade,
  label text not null,         -- Purchase Contract | Title Commitment | Payoff | Settlement Statement | ...
  file_name text not null,
  storage_path text not null,
  uploaded_by text
);

-- Single-row settings: Stewart order email(s), Cornerstone phone, escrow wire instructions.
create table if not exists public.title_settings (
  id int primary key default 1 check (id = 1),
  updated_at timestamptz not null default now(),
  stewart_order_emails text,   -- comma-separated
  stewart_contact_name text,
  cornerstone_phone text,
  escrow_instructions text     -- shown only to logged-in borrowers and admins, never emailed
);
insert into public.title_settings (id) values (1) on conflict (id) do nothing;

alter table public.deal_submissions add column if not exists title_file_id uuid;

insert into storage.buckets (id, name, public) values ('title-documents', 'title-documents', false) on conflict (id) do nothing;

alter table public.title_files enable row level security;
alter table public.title_parties enable row level security;
alter table public.title_activity enable row level security;
alter table public.title_documents enable row level security;
alter table public.title_settings enable row level security;
