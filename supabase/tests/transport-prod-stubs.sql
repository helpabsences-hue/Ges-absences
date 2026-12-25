-- Stand-ins for production columns / constraints that supabase/transport-2026-12.sql relies on
-- (LOCAL Postgres only). Loaded after school-ops, before the transport migration.
alter table public.students add column if not exists parent_name text;
alter table public.students add column if not exists parent_phone text;
alter table public.profiles add constraint profiles_role_check
  check (role = any (array['super_admin','admin','teacher','parent','platform_admin']));
create table if not exists public.invitations(id uuid primary key default gen_random_uuid(), email text, school_id uuid,
  role text check (role in ('admin','teacher')), status text default 'pending', token text, created_at timestamptz default now());
create table if not exists public.payments(id uuid primary key default gen_random_uuid(), school_id uuid, student_id uuid,
  school_year text, type text not null check (type in ('inscription','monthly','annual')), month int, amount numeric,
  method text, paid_at date, note text, recorded_by uuid, created_at timestamptz default now());
update public.students set parent_name = 'Papa Kid1', parent_phone = '0611111111' where name = 'Kid1';
