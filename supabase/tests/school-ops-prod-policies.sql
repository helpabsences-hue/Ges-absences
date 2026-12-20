-- Stand-ins for policies/triggers that already exist in production (from earlier scripts),
-- so supabase/tests/school-ops-test.sh checks the migration against the real starting point.
create policy "admin manage students" on public.students for all
  using ((school_id = get_my_school_id()) and (get_my_role() = any (array['super_admin','admin'])));
create policy "read students" on public.students for select using (
  (school_id = get_my_school_id() and get_my_role() = any (array['super_admin','admin','teacher']))
  or parent_email = auth.email());
alter table public.students enable row level security;
alter table public.teacher_planning enable row level security;
create policy "admin manage planning" on public.teacher_planning for all
  using ((school_id = get_my_school_id()) and (get_my_role() = any (array['super_admin','admin'])))
  with check ((school_id = get_my_school_id()) and (get_my_role() = any (array['super_admin','admin'])));
create policy "teacher own planning" on public.teacher_planning for select using (teacher_id = auth.uid());
alter table public.profiles enable row level security;
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "users can read own profile" on public.profiles for select using (auth.uid() = id);
create or replace function public.protect_profile_columns() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger protect_profile_columns before insert or update on public.profiles for each row execute function public.protect_profile_columns();
alter table public.profiles add column if not exists student_id uuid;
create policy "admin see all planning" on public.teacher_planning for select
  using ((school_id = get_my_school_id()) and (get_my_role() = any (array['super_admin','admin'])));
