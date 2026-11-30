-- Borrower portal: borrower accounts, deal documents and messages.
-- Run once in the Supabase SQL editor, after uw_fees.sql. Safe to run more than once.

-- 1. Allow the Borrower role on portal profiles.
alter table public.portal_profiles drop constraint if exists portal_profiles_role_check;
alter table public.portal_profiles add constraint portal_profiles_role_check
  check (role in ('Admin', 'Approved Investor', 'Pending Investor', 'Advisor / Referral Partner', 'Borrower'));

-- 2. Link each deal to the borrower's portal account.
alter table public.deal_submissions add column if not exists borrower_user_id uuid references auth.users(id) on delete set null;
alter table public.deal_submissions add column if not exists portal_invited_at timestamptz;
create index if not exists deal_submissions_borrower_idx on public.deal_submissions(borrower_user_id, created_at desc);

-- 3. Documents the borrower uploads for a deal.
create table if not exists public.borrower_documents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deal_id uuid not null references public.deal_submissions(id) on delete cascade,
  requirement_key text not null,
  label text not null,
  file_name text not null,
  file_size bigint,
  storage_path text not null,
  status text not null default 'Uploaded',   -- Uploaded | Accepted | Needs Revision
  review_note text,
  uploaded_by uuid,
  reviewed_by text,
  reviewed_at timestamptz
);
create index if not exists borrower_documents_deal_idx on public.borrower_documents(deal_id, created_at desc);

-- 4. Messages between the borrower and New Vine Capital about a deal.
create table if not exists public.borrower_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  deal_id uuid not null references public.deal_submissions(id) on delete cascade,
  sender text not null,          -- borrower | nvc
  sender_name text,
  body text not null
);
create index if not exists borrower_messages_deal_idx on public.borrower_messages(deal_id, created_at);

alter table public.borrower_documents enable row level security;
alter table public.borrower_messages enable row level security;
-- No RLS policies on purpose: only the server (service role key) reads and writes these tables.

-- 5. Private storage bucket for borrower uploads (files are only reachable through short-lived signed links).
insert into storage.buckets (id, name, public, file_size_limit)
values ('borrower-documents', 'borrower-documents', false, 26214400)
on conflict (id) do nothing;
