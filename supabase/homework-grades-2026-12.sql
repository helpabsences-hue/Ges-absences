-- supabase/homework-grades-2026-12.sql
-- Adds HOMEWORK (all plans) and TEST GRADES (Growth / Premium plans, and during the free trial).
-- Run once in Supabase → SQL Editor. Safe to run again. Runs in one transaction.
--
-- Who can do what:
--   homework     teacher: create / edit / delete for the groups + subjects in their timetable
--                director/admin: read all, delete      parent: read their children's groups
--   evaluations  teacher: create / edit / publish for their groups + subjects (plan permitting)
--   + grades     director/admin: read all, edit        parent: read ONLY their own child's grades,
--                                                      ONLY once the test is published
--   attachments  storage bucket "homework" (private, 10 MB, PDF / images / Word)

begin;

-- ════════════════════════════════════════════════════════════════
-- Helper functions (security definer = can look at other tables without RLS loops)
-- ════════════════════════════════════════════════════════════════

-- Grades are part of Growth / Premium, and open to schools on their free trial
create or replace function public.school_has_grades(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from schools s
    where s.id = p_school
      and (coalesce(s.plan, 'starter') in ('growth', 'premium') or s.status = 'trial')
  )
$$;

-- Does the logged-in teacher teach this subject to this group (per the timetable)?
create or replace function public.teaches(p_group uuid, p_course uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from teacher_planning tp
    where tp.teacher_id = auth.uid() and tp.group_id = p_group and tp.course_id = p_course
  )
$$;

create or replace function public.is_school_staff(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.school_id = p_school
      and p.role in ('super_admin', 'admin', 'teacher')
  )
$$;

create or replace function public.is_school_admin(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.school_id = p_school and p.role in ('super_admin', 'admin')
  )
$$;


-- ════════════════════════════════════════════════════════════════
-- 1. HOMEWORK
-- ════════════════════════════════════════════════════════════════

create table if not exists public.homework (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id)  on delete cascade,
  group_id        uuid not null references public.groups(id)   on delete cascade,
  course_id       uuid not null references public.courses(id)  on delete cascade,
  teacher_id      uuid          references public.profiles(id) on delete set null,
  title           text not null check (char_length(title) between 1 and 200),
  description     text          check (description is null or char_length(description) <= 4000),
  due_date        date not null,
  attachment_path text,
  attachment_name text          check (attachment_name is null or char_length(attachment_name) <= 200),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists homework_group_due_idx  on public.homework (group_id, due_date);
create index if not exists homework_school_due_idx on public.homework (school_id, due_date);

alter table public.homework enable row level security;

drop policy if exists "homework: read"          on public.homework;
drop policy if exists "homework: teacher add"   on public.homework;
drop policy if exists "homework: teacher edit"  on public.homework;
drop policy if exists "homework: delete"        on public.homework;

create policy "homework: read" on public.homework for select using (
  is_school_staff(school_id)
  or is_parent_of_group(group_id)
  or get_my_role() = 'platform_admin'
);
create policy "homework: teacher add" on public.homework for insert with check (
  teacher_id = auth.uid() and school_id = get_my_school_id() and teaches(group_id, course_id)
);
create policy "homework: teacher edit" on public.homework for update
  using      (teacher_id = auth.uid())
  with check (teacher_id = auth.uid() and school_id = get_my_school_id() and teaches(group_id, course_id));
create policy "homework: delete" on public.homework for delete using (
  teacher_id = auth.uid() or is_school_admin(school_id)
);


-- ════════════════════════════════════════════════════════════════
-- 2. TESTS (evaluations) + GRADES
-- ════════════════════════════════════════════════════════════════

create table if not exists public.evaluations (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id)  on delete cascade,
  group_id     uuid not null references public.groups(id)   on delete cascade,
  course_id    uuid not null references public.courses(id)  on delete cascade,
  teacher_id   uuid          references public.profiles(id) on delete set null,
  title        text not null check (char_length(title) between 1 and 120),
  eval_date    date not null,
  school_year  text not null check (school_year ~ '^\d{4}-\d{4}$'),
  semester     smallint not null default 1 check (semester in (1, 2)),
  coefficient  numeric(4,2) not null default 1  check (coefficient > 0 and coefficient <= 20),
  max_score    numeric(5,2) not null default 20 check (max_score > 0 and max_score <= 100),
  published    boolean not null default false,
  published_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists evaluations_group_idx  on public.evaluations (group_id, school_year, semester);
create index if not exists evaluations_school_idx on public.evaluations (school_id, school_year);

create table if not exists public.grades (
  evaluation_id uuid not null references public.evaluations(id) on delete cascade,
  student_id    uuid not null references public.students(id)    on delete cascade,
  score         numeric(5,2) check (score is null or score >= 0),
  absent        boolean not null default false,
  comment       text check (comment is null or char_length(comment) <= 500),
  updated_at    timestamptz not null default now(),
  primary key (evaluation_id, student_id)
);
create index if not exists grades_student_idx on public.grades (student_id);

-- Helpers that read evaluations / grades without RLS (avoids policy loops)
create or replace function public.can_edit_evaluation(p_eval uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from evaluations e
    where e.id = p_eval
      and school_has_grades(e.school_id)
      and ((e.teacher_id = auth.uid() and teaches(e.group_id, e.course_id))
           or is_school_admin(e.school_id))
  )
$$;

create or replace function public.grade_is_valid(p_eval uuid, p_student uuid, p_score numeric)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from evaluations e join students s on s.id = p_student
    where e.id = p_eval and s.school_id = e.school_id
      and (p_score is null or p_score <= e.max_score)
  )
$$;

create or replace function public.is_parent_of_evaluation(p_eval uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from grades g where g.evaluation_id = p_eval and is_my_child(g.student_id)
  )
$$;

create or replace function public.evaluation_visible_to_parent(p_eval uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from evaluations e
    where e.id = p_eval and e.published and school_has_grades(e.school_id)
  )
$$;

create or replace function public.evaluation_school(p_eval uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select school_id from evaluations where id = p_eval
$$;

alter table public.evaluations enable row level security;
alter table public.grades      enable row level security;

drop policy if exists "evaluations: read"   on public.evaluations;
drop policy if exists "evaluations: add"    on public.evaluations;
drop policy if exists "evaluations: edit"   on public.evaluations;
drop policy if exists "evaluations: delete" on public.evaluations;

create policy "evaluations: read" on public.evaluations for select using (
  is_school_staff(school_id)
  or get_my_role() = 'platform_admin'
  or (published and school_has_grades(school_id) and is_parent_of_evaluation(id))
);
create policy "evaluations: add" on public.evaluations for insert with check (
  school_id = get_my_school_id() and school_has_grades(school_id)
  and ((teacher_id = auth.uid() and teaches(group_id, course_id)) or is_school_admin(school_id))
);
create policy "evaluations: edit" on public.evaluations for update
  using      (school_has_grades(school_id) and (teacher_id = auth.uid() or is_school_admin(school_id)))
  with check (school_id = get_my_school_id() and school_has_grades(school_id)
              and ((teacher_id = auth.uid() and teaches(group_id, course_id)) or is_school_admin(school_id)));
create policy "evaluations: delete" on public.evaluations for delete using (
  teacher_id = auth.uid() or is_school_admin(school_id)
);

drop policy if exists "grades: read"   on public.grades;
drop policy if exists "grades: add"    on public.grades;
drop policy if exists "grades: edit"   on public.grades;
drop policy if exists "grades: delete" on public.grades;

create policy "grades: read" on public.grades for select using (
  is_school_staff(evaluation_school(evaluation_id))
  or get_my_role() = 'platform_admin'
  or (is_my_child(student_id) and evaluation_visible_to_parent(evaluation_id))
);
create policy "grades: add" on public.grades for insert with check (
  can_edit_evaluation(evaluation_id) and grade_is_valid(evaluation_id, student_id, score)
);
create policy "grades: edit" on public.grades for update
  using      (can_edit_evaluation(evaluation_id))
  with check (can_edit_evaluation(evaluation_id) and grade_is_valid(evaluation_id, student_id, score));
create policy "grades: delete" on public.grades for delete using (
  can_edit_evaluation(evaluation_id)
);


-- ════════════════════════════════════════════════════════════════
-- 3. ATTACHMENTS — private storage bucket "homework"
--    Files are stored as  <school_id>/<random>-<file name>
-- ════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework', 'homework', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "homework files: upload" on storage.objects;
drop policy if exists "homework files: read"   on storage.objects;
drop policy if exists "homework files: delete" on storage.objects;

create policy "homework files: upload" on storage.objects for insert with check (
  bucket_id = 'homework'
  and (storage.foldername(name))[1] = get_my_school_id()::text
  and get_my_role() = any (array['teacher', 'admin', 'super_admin'])
);
-- Readable by whoever can read the homework it belongs to (homework's own rules apply),
-- and by the school's staff.
create policy "homework files: read" on storage.objects for select using (
  bucket_id = 'homework'
  and (
    exists (select 1 from public.homework h where h.attachment_path = storage.objects.name)
    or ((storage.foldername(name))[1] = get_my_school_id()::text
        and get_my_role() = any (array['teacher', 'admin', 'super_admin']))
  )
);
-- Admins: any file of their school. Teachers: files of their own homework, or files not
-- attached to any homework yet (an upload whose homework was never saved).
create policy "homework files: delete" on storage.objects for delete using (
  bucket_id = 'homework'
  and (storage.foldername(name))[1] = get_my_school_id()::text
  and (
    get_my_role() = any (array['admin', 'super_admin'])
    or (get_my_role() = 'teacher' and (
          exists (select 1 from public.homework h
                  where h.attachment_path = storage.objects.name and h.teacher_id = auth.uid())
          or not exists (select 1 from public.homework h where h.attachment_path = storage.objects.name)))
  )
);

commit;
