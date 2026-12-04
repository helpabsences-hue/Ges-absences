-- Stand-in schema + sample data for supabase/tests/homework-grades-test.sh (LOCAL Postgres only).
set check_function_bodies = off;
create extension if not exists pgcrypto;
create schema auth; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create function auth.email() returns text language sql stable as $$ select email from public.profiles where id = auth.uid() $$;
create table public.schools(id uuid primary key, name text, status text, plan text);
create table public.groups(id uuid primary key, school_id uuid references schools, name text);
create table public.courses(id uuid primary key, school_id uuid references schools, name text);
create table public.students(id uuid primary key, school_id uuid references schools, group_id uuid references groups, name text, parent_email text);
create table public.profiles(id uuid primary key, name text, email text, role text, school_id uuid);
create table public.teacher_planning(id uuid primary key default gen_random_uuid(), school_id uuid, teacher_id uuid, group_id uuid, course_id uuid);
create function public.get_my_school_id() returns uuid language sql stable security definer as $$ select school_id from profiles where id = auth.uid() $$;
create function public.get_my_role() returns text language sql stable security definer as $$ select role from profiles where id = auth.uid() $$;
create function public.is_my_child(s uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from students where id = s and parent_email = auth.email()) $$;
create function public.student_school_id(s uuid) returns uuid language sql stable security definer as $$ select school_id from students where id = s $$;
create function public.is_parent_of_group(g uuid) returns boolean language sql stable security definer as $$ select exists(select 1 from students where group_id = g and parent_email = auth.email()) $$;
-- storage stand-in
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
alter table storage.objects enable row level security;
-- data: school A (growth), school S (starter, active), school B
insert into schools values ('a0000000-0000-0000-0000-000000000000','A','active','growth'),('c0000000-0000-0000-0000-000000000000','S','active','starter'),('b0000000-0000-0000-0000-000000000000','B','active','premium');
insert into groups values ('a1000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','1BAC'),('a2000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','2BAC'),('c1000000-0000-0000-0000-000000000000','c0000000-0000-0000-0000-000000000000','S-1'),('b1000000-0000-0000-0000-000000000000','b0000000-0000-0000-0000-000000000000','B-1');
insert into courses values ('ac000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','Math'),('ad000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','Physique'),('cc000000-0000-0000-0000-000000000000','c0000000-0000-0000-0000-000000000000','Math'),('bc000000-0000-0000-0000-000000000000','b0000000-0000-0000-0000-000000000000','Math');
insert into students values
 ('51000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','a1000000-0000-0000-0000-000000000000','Kid1','par@a'),
 ('52000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','a1000000-0000-0000-0000-000000000000','Kid2','other@a'),
 ('53000000-0000-0000-0000-000000000000','a0000000-0000-0000-0000-000000000000','a2000000-0000-0000-0000-000000000000','Kid3','other2@a'),
 ('5b000000-0000-0000-0000-000000000000','b0000000-0000-0000-0000-000000000000','b1000000-0000-0000-0000-000000000000','KidB',null),
 ('5c000000-0000-0000-0000-000000000000','c0000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-000000000000','KidS','pars@s');
insert into profiles values
 ('11000000-0000-0000-0000-000000000000','Dir','dir@a','super_admin','a0000000-0000-0000-0000-000000000000'),
 ('13000000-0000-0000-0000-000000000000','TeaMath','tea@a','teacher','a0000000-0000-0000-0000-000000000000'),
 ('16000000-0000-0000-0000-000000000000','TeaPhys','tea2@a','teacher','a0000000-0000-0000-0000-000000000000'),
 ('14000000-0000-0000-0000-000000000000','Par','par@a','parent','a0000000-0000-0000-0000-000000000000'),
 ('17000000-0000-0000-0000-000000000000','Other','other2@a','parent','a0000000-0000-0000-0000-000000000000'),
 ('1b000000-0000-0000-0000-000000000000','TeaB','teb@b','teacher','b0000000-0000-0000-0000-000000000000'),
 ('1c000000-0000-0000-0000-000000000000','TeaS','tes@s','teacher','c0000000-0000-0000-0000-000000000000');
-- TeaMath teaches Math to 1BAC; TeaPhys teaches Physique to 1BAC; TeaS teaches Math to S-1
insert into teacher_planning(school_id,teacher_id,group_id,course_id) values
 ('a0000000-0000-0000-0000-000000000000','13000000-0000-0000-0000-000000000000','a1000000-0000-0000-0000-000000000000','ac000000-0000-0000-0000-000000000000'),
 ('a0000000-0000-0000-0000-000000000000','16000000-0000-0000-0000-000000000000','a1000000-0000-0000-0000-000000000000','ad000000-0000-0000-0000-000000000000'),
 ('c0000000-0000-0000-0000-000000000000','1c000000-0000-0000-0000-000000000000','c1000000-0000-0000-0000-000000000000','cc000000-0000-0000-0000-000000000000');
