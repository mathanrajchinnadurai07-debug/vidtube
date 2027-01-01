-- ============================================================================
-- Migration 0010: Phase 7 Safety & Admin (Immutable Audit Logs)
-- ============================================================================

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id text references public.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 100),
  target_type text not null check (char_length(target_type) between 1 and 50),
  target_id text not null check (char_length(target_id) between 1 and 100),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_idx
  on public.audit_logs (created_at desc);

create index if not exists audit_logs_actor_idx
  on public.audit_logs (actor_id);

-- Strict RLS: NO anon/authenticated policies — strictly service_role via verified admin/mod APIs
alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;
