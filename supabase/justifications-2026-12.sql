-- supabase/justifications-2026-12.sql
-- Absence JUSTIFICATIONS sent by parents and reviewed by the school (all plans).
-- Run once in Supabase → SQL Editor. Safe to run again. Runs in one transaction.
--
-- One justification covers a period (date_from → date_to, at most 31 days), so one medical
-- certificate covers every session of those days, and parents can also warn in advance.
--
-- Who can do what:
--   parent          send for their own child (status = pending), see their child's requests,
--                   delete a request that is still pending
--   director/admin  see all requests of the school, approve / refuse (with a note),
--                   record one received on paper
--   teacher         NO access (certificates are health data)
--   attachments     private bucket "justifications": only the school's admins and the child's parents

begin;

-- Helpers (also defined by homework-grades-2026-12.sql; repeated so this script runs on its own)
create or replace function public.is_school_admin(p_school uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.school_id = p_school and p.role in ('super_admin', 'admin')
  )
$$;

-- Is this text a uuid of one of my children? (used on storage folder names)
create or replace function public.is_my_child_text(p_student text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if p_student !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return is_my_child(p_student::uuid);
end $$;

create or replace function public.student_school_text(p_student text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if p_student !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return (select school_id::text from students where id = p_student::uuid);
end $$;


-- ════════════════════════════════════════════════════════════════
-- Table
-- ════════════════════════════════════════════════════════════════

create table if not exists public.absence_justifications (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id)  on delete cascade,
  student_id      uuid not null references public.students(id) on delete cascade,
  date_from       date not null,
  date_to         date not null,
  reason_type     text not null check (reason_type in ('sick', 'family', 'transport', 'other')),
  reason          text check (reason is null or char_length(reason) <= 1000),
  attachment_path text,
  attachment_name text check (attachment_name is null or char_length(attachment_name) <= 200),
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_by    uuid references public.profiles(id) on delete set null,
  reviewed_by     uuid references public.profiles(id) on delete set null,
  reviewed_at     timestamptz,
  review_note     text check (review_note is null or char_length(review_note) <= 500),
  created_at      timestamptz not null default now(),
  check (date_to >= date_from and date_to - date_from <= 31)
);
create index if not exists justif_school_status_idx on public.absence_justifications (school_id, status, created_at desc);
create index if not exists justif_student_dates_idx on public.absence_justifications (student_id, date_from, date_to);

alter table public.absence_justifications enable row level security;

drop policy if exists "justifications: read"          on public.absence_justifications;
drop policy if exists "justifications: parent send"   on public.absence_justifications;
drop policy if exists "justifications: admin add"     on public.absence_justifications;
drop policy if exists "justifications: admin review"  on public.absence_justifications;
drop policy if exists "justifications: delete"        on public.absence_justifications;

create policy "justifications: read" on public.absence_justifications for select using (
  is_school_admin(school_id)
  or is_my_child(student_id)
  or get_my_role() = 'platform_admin'
);

-- Parent: only for their child, in the child's school, as "pending", never pre-reviewed
create policy "justifications: parent send" on public.absence_justifications for insert with check (
  is_my_child(student_id)
  and school_id = student_school_id(student_id)
  and status = 'pending'
  and submitted_by = auth.uid()
  and reviewed_by is null and reviewed_at is null and review_note is null
);

-- Director/admin: record a justification received on paper (any status)
create policy "justifications: admin add" on public.absence_justifications for insert with check (
  is_school_admin(school_id) and school_id = student_school_id(student_id)
);

-- Only the school's admins review (parents cannot edit, even their own request)
create policy "justifications: admin review" on public.absence_justifications for update
  using      (is_school_admin(school_id))
  with check (is_school_admin(school_id) and school_id = student_school_id(student_id));

create policy "justifications: delete" on public.absence_justifications for delete using (
  is_school_admin(school_id)
  or (is_my_child(student_id) and status = 'pending' and submitted_by = auth.uid())
);


-- ════════════════════════════════════════════════════════════════
-- Attachments — private bucket "justifications"
-- Files are stored as  <school_id>/<student_id>/<random>-<file name>
-- ════════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('justifications', 'justifications', false, 10485760, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'
])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "justification files: upload" on storage.objects;
drop policy if exists "justification files: read"   on storage.objects;
drop policy if exists "justification files: delete" on storage.objects;

create policy "justification files: upload" on storage.objects for insert with check (
  bucket_id = 'justifications'
  and (
    -- parent: into their own child's folder, inside the child's school folder
    (is_my_child_text((storage.foldername(name))[2])
       and (storage.foldername(name))[1] = student_school_text((storage.foldername(name))[2]))
    -- admin: anywhere in their school's folder
    or ((storage.foldername(name))[1] = get_my_school_id()::text
        and get_my_role() = any (array['admin', 'super_admin']))
  )
);

create policy "justification files: read" on storage.objects for select using (
  bucket_id = 'justifications'
  and (
    ((storage.foldername(name))[1] = get_my_school_id()::text
       and get_my_role() = any (array['admin', 'super_admin']))
    or is_my_child_text((storage.foldername(name))[2])
  )
);

-- Parent: files of their child not attached to an already reviewed request
create policy "justification files: delete" on storage.objects for delete using (
  bucket_id = 'justifications'
  and (
    ((storage.foldername(name))[1] = get_my_school_id()::text
       and get_my_role() = any (array['admin', 'super_admin']))
    or (is_my_child_text((storage.foldername(name))[2])
        and not exists (select 1 from public.absence_justifications j
                        where j.attachment_path = storage.objects.name and j.status <> 'pending'))
  )
);

commit;
