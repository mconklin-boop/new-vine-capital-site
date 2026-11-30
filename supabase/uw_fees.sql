-- Underwriting fee tracking (valuation / appraisal + credit report) for deal submissions.
-- Fees are paid to each provider (True Point Valuations, Appraisal Links, NVC) and marked paid in the portal.
-- Run once in the Supabase SQL editor. Safe to run more than once.

alter table public.deal_submissions add column if not exists valuation_type text;          -- valuation-report | appraisal
alter table public.deal_submissions add column if not exists fee_status text not null default 'Not Requested'; -- Not Requested | Requested | Paid
alter table public.deal_submissions add column if not exists fee_items jsonb not null default '[]'::jsonb;  -- [{key,label,amount,payee,paid,paid_at}]
alter table public.deal_submissions add column if not exists fee_requested_at timestamptz;
alter table public.deal_submissions add column if not exists fee_paid_at timestamptz;

create index if not exists deal_submissions_fee_status_idx on public.deal_submissions(fee_status, created_at desc);
