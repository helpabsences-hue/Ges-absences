-- supabase/school-ops-2026-12.sql
-- 1. HISTORY: students, staff and timetable slots are ARCHIVED, never deleted, so their
--    attendance, grades, payments, sessions and justifications stay in the school's history.
-- 2. STAFF DETAILS: phone + CIN given by teachers/admins when they accept their invitation
--    (private: only the person and the school's admins can read them).
-- 3. TIMETABLE: rooms (salles), a room on each timetable slot, uploaded timetable files (PDF/image).
-- Run once in Supabase → SQL Editor. Safe to run again. Runs in one transaction.
-- Requires homework-grades-2026-12.sql to have been run before (helper functions).

begin;

-- ════════════════════════════════════════════════════════════════
-- 1. ARCHIVE INSTEAD OF DELETE
-- ════════════════════════════════════════════════════════════════

alter table public.students         add column if not exists archived_at timestamptz;
alter table public.profiles         add column if not exists archived_at timestamptz;
alter table public.teacher_planning add column if not exists archived_at timestamptz;
create index if not exists students_active_idx on public.students (school_id) where archived_at is null;
create index if not exists planning_active_idx on public.teacher_planning (school_id) where archived_at is null;

-- Students: admins may add and edit, but NOT delete (deleting erased attendance, grades, payments…)
drop policy if exists "admin manage students" on public.students;
drop policy if exists "admin add students"    on public.students;
drop policy if exists "admin edit students"   on public.students;
create policy "admin add students" on public.students for insert with check (
  school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin'])
);
create policy "admin edit students" on public.students for update
  using      (school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin']))
  with check (school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin']));

-- Timetable slots: same rule (deleting a slot erased its sessions and their attendance)
drop policy if exists "admin manage planning" on public.teacher_planning;
drop policy if exists "admin add planning"    on public.teacher_planning;
drop policy if exists "admin edit planning"   on public.teacher_planning;
create policy "admin add planning" on public.teacher_planning for insert with check (
  school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin'])
);
create policy "admin edit planning" on public.teacher_planning for update
  using      (school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin']))
  with check (school_id = get_my_school_id() and get_my_role() = any (array['super_admin', 'admin']));

-- Profiles: browser users still can't change role / school / email / student, nor archive themselves
create or replace function public.protect_profile_columns()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Profiles can only be created by the server';
  end if;
  if new.id          is distinct from old.id
  or new.role        is distinct from old.role
  or new.school_id   is distinct from old.school_id
  or new.email       is distinct from old.email
  or new.student_id  is distinct from old.student_id
  or new.archived_at is distinct from old.archived_at then
    raise exception 'Only the name of a profile can be changed here';
  end if;
  return new;
end $$;

-- An archived teacher no longer counts as staff, and an archived slot no longer gives rights
create or replace function public.teaches(p_group uuid, p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from teacher_planning tp join profiles p on p.id = tp.teacher_id
    where tp.teacher_id = auth.uid() and tp.group_id = p_group and tp.course_id = p_course
      and tp.archived_at is null and p.archived_at is null
  )
$$;

create or replace function public.is_school_staff(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.school_id = p_school and p.archived_at is null
      and p.role in ('super_admin', 'admin', 'teacher')
  )
$$;

create or replace function public.is_school_admin(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.school_id = p_school and p.archived_at is null
      and p.role in ('super_admin', 'admin')
  )
$$;


-- ════════════════════════════════════════════════════════════════
-- 2. STAFF DETAILS (phone, CIN) — private table
-- ════════════════════════════════════════════════════════════════

create or replace function public.profile_school(p_profile uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select school_id from profiles where id = p_profile
$$;

create table if not exists public.staff_details (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  school_id  uuid not null references public.schools(id) on delete cascade,
  phone      text check (phone is null or phone ~ '^[+0-9][0-9 .-]{7,19}$'),
  cin        text check (cin is null or cin ~ '^[A-Z]{1,2}[0-9]{3,8}$'),
  updated_at timestamptz not null default now()
);
alter table public.staff_details enable row level security;

drop policy if exists "staff details: read"  on public.staff_details;
drop policy if exists "staff details: write" on public.staff_details;
drop policy if exists "staff details: edit"  on public.staff_details;

create policy "staff details: read" on public.staff_details for select using (
  profile_id = auth.uid() or is_school_admin(school_id) or get_my_role() = 'platform_admin'
);
create policy "staff details: write" on public.staff_details for insert with check (
  school_id = profile_school(profile_id)
  and ((profile_id = auth.uid() and school_id = get_my_school_id()) or is_school_admin(school_id))
);
create policy "staff details: edit" on public.staff_details for update
  using      (profile_id = auth.uid() or is_school_admin(school_id))
  with check (school_id = profile_school(profile_id)
              and ((profile_id = auth.uid() and school_id = get_my_school_id()) or is_school_admin(school_id)));


-- ════════════════════════════════════════════════════════════════
-- 3. TIMETABLE — rooms, room per slot, uploaded timetable files
-- ════════════════════════════════════════════════════════════════

create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  capacity    int check (capacity is null or capacity between 1 and 1000),
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists rooms_school_name_uq on public.rooms (school_id, lower(name)) where archived_at is null;
alter table public.rooms enable row level security;

drop policy if exists "rooms: read"  on public.rooms;
drop policy if exists "rooms: add"   on public.rooms;
drop policy if exists "rooms: edit"  on public.rooms;
create policy "rooms: read" on public.rooms for select using (
  school_id = get_my_school_id() or get_my_role() = 'platform_admin'
);
create policy "rooms: add"  on public.rooms for insert with check (is_school_admin(school_id));
create policy "rooms: edit" on public.rooms for update using (is_school_admin(school_id)) with check (is_school_admin(school_id));

alter table public.teacher_planning add column if not exists room_id uuid references public.rooms(id) on delete set null;

create table if not exists public.timetable_files (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  group_id    uuid references public.groups(id) on delete cascade,   -- null = whole school
  file_path   text not null,
  file_name   text not null check (char_length(file_name) <= 200),
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.timetable_files enable row level security;

drop policy if exists "timetable files: read"   on public.timetable_files;
drop policy if exists "timetable files: add"    on public.timetable_files;
drop policy if exists "timetable files: delete" on public.timetable_files;
create policy "timetable files: read" on public.timetable_files for select using (
  is_school_staff(school_id)
  or (group_id is not null and is_parent_of_group(group_id))
  or (group_id is null and school_id = get_my_school_id())
  or get_my_role() = 'platform_admin'
);
create policy "timetable files: add" on public.timetable_files for insert with check (
  is_school_admin(school_id) and uploaded_by = auth.uid()
);
create policy "timetable files: delete" on public.timetable_files for delete using (is_school_admin(school_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('timetables', 'timetables', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "timetable files: upload"      on storage.objects;
drop policy if exists "timetable files: open"        on storage.objects;
drop policy if exists "timetable files: remove file" on storage.objects;
create policy "timetable files: upload" on storage.objects for insert with check (
  bucket_id = 'timetables' and (storage.foldername(name))[1] = get_my_school_id()::text
  and get_my_role() = any (array['admin', 'super_admin'])
);
create policy "timetable files: open" on storage.objects for select using (
  bucket_id = 'timetables' and (
    exists (select 1 from public.timetable_files f where f.file_path = storage.objects.name)
    or ((storage.foldername(name))[1] = get_my_school_id()::text and get_my_role() = any (array['admin', 'super_admin']))
  )
);
create policy "timetable files: remove file" on storage.objects for delete using (
  bucket_id = 'timetables' and (storage.foldername(name))[1] = get_my_school_id()::text
  and get_my_role() = any (array['admin', 'super_admin'])
);

commit;
