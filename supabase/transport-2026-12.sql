-- supabase/transport-2026-12.sql
-- SCHOOL TRANSPORT
--   Phase 1: vehicles (with document expiry dates), drivers / accompagnatrices (new role 'transport'),
--            circuits with ordered stops (morning + evening times), students assigned to a circuit,
--            transport fees (payments of type 'transport', one per month).
--   Phase 2: daily trips, boarding check on the accompagnatrice's phone (monté / déposé / absent),
--            parent notices ("won't take the bus"), incidents, live status for parents.
-- Run once in Supabase → SQL Editor. Safe to run again. Runs in one transaction.
-- Requires homework-grades-2026-12.sql, justifications-2026-12.sql and school-ops-2026-12.sql.

begin;

-- ════════════════════════════════════════════════════════════════
-- 0. NEW ROLE 'transport' + NEW PAYMENT TYPE 'transport'
--    Existing CHECK constraints are extended (whatever their name), never weakened.
-- ════════════════════════════════════════════════════════════════
do $$
declare
  r record;
  def text;
begin
  -- profiles.role / invitations.role: add 'transport' next to 'teacher'
  for r in
    select c.conname, c.conrelid::regclass as tbl, pg_get_constraintdef(c.oid) as d
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.profiles'::regclass, 'public.invitations'::regclass)
      and pg_get_constraintdef(c.oid) like '%''teacher''%'
      and pg_get_constraintdef(c.oid) not like '%''transport''%'
  loop
    def := replace(r.d, '''teacher''::text', '''teacher''::text, ''transport''::text');
    if def = r.d then
      def := replace(r.d, '''teacher''', '''teacher'', ''transport''');
    end if;
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I %s', r.tbl, r.conname, def);
  end loop;

  -- payments.type: add 'transport'
  for r in
    select c.conname, pg_get_constraintdef(c.oid) as d
    from pg_constraint c
    where c.contype = 'c' and c.conrelid = 'public.payments'::regclass
      and pg_get_constraintdef(c.oid) like '%''inscription''%'
      and pg_get_constraintdef(c.oid) not like '%''transport''%'
  loop
    def := replace(r.d, '''inscription''::text', '''inscription''::text, ''transport''::text');
    if def = r.d then
      def := replace(r.d, '''inscription''', '''inscription'', ''transport''');
    end if;
    execute format('alter table public.payments drop constraint %I', r.conname);
    execute format('alter table public.payments add constraint %I %s', r.conname, def);
  end loop;
end $$;

-- If role is a Postgres enum instead of text, add the value there too
do $$
declare t regtype;
begin
  select a.atttypid::regtype into t from pg_attribute a
   where a.attrelid = 'public.profiles'::regclass and a.attname = 'role';
  if exists (select 1 from pg_type where oid = t and typtype = 'e') then
    execute format('alter type %s add value if not exists %L', t, 'transport');
  end if;
end $$;

-- One transport payment per student, school year and month
create unique index if not exists payments_transport_month_uniq
  on public.payments (student_id, school_year, month) where type = 'transport';

-- Morocco's school day
create or replace function public.school_today()
returns date language sql stable as $$ select (now() at time zone 'Africa/Casablanca')::date $$;

-- ════════════════════════════════════════════════════════════════
-- 1. TABLES
-- ════════════════════════════════════════════════════════════════
create table if not exists public.transport_vehicles (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete cascade,
  name                text not null check (length(trim(name)) between 1 and 60),
  plate               text check (plate is null or length(plate) <= 20),
  seats               int  not null default 20 check (seats between 1 and 100),
  insurance_until     date,
  technical_until     date,   -- visite technique
  authorization_until date,   -- autorisation de transport
  notes               text check (notes is null or length(notes) <= 500),
  archived_at         timestamptz,
  created_at          timestamptz not null default now()
);

create table if not exists public.transport_circuits (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 60),
  vehicle_id   uuid references public.transport_vehicles(id) on delete set null,
  driver_id    uuid references public.profiles(id) on delete set null,
  attendant_id uuid references public.profiles(id) on delete set null,   -- accompagnatrice
  monthly_fee  numeric(10,2) not null default 0 check (monthly_fee >= 0 and monthly_fee < 100000),
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists transport_circuits_name_uniq
  on public.transport_circuits (school_id, lower(name)) where archived_at is null;

create table if not exists public.transport_stops (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  circuit_id   uuid not null references public.transport_circuits(id) on delete cascade,
  name         text not null check (length(trim(name)) between 1 and 80),
  position     int  not null default 0,
  morning_time time,
  evening_time time,
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists transport_stops_circuit_idx on public.transport_stops (circuit_id);

-- A student uses at most one circuit. Removing a student from transport deletes this row only:
-- the trips and boarding checks of the past stay.
create table if not exists public.transport_assignments (
  student_id      uuid primary key references public.students(id) on delete cascade,
  school_id       uuid not null references public.schools(id) on delete cascade,
  circuit_id      uuid not null references public.transport_circuits(id) on delete cascade,
  morning_stop_id uuid references public.transport_stops(id) on delete set null,
  evening_stop_id uuid references public.transport_stops(id) on delete set null,
  monthly_fee     numeric(10,2) check (monthly_fee is null or (monthly_fee >= 0 and monthly_fee < 100000)),  -- null = circuit fee
  created_at      timestamptz not null default now()
);
create index if not exists transport_assignments_circuit_idx on public.transport_assignments (circuit_id);

create table if not exists public.transport_trips (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  circuit_id  uuid not null references public.transport_circuits(id) on delete cascade,
  trip_date   date not null default public.school_today(),
  direction   text not null check (direction in ('morning', 'evening')),
  status      text not null default 'in_progress' check (status in ('in_progress', 'done')),
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  started_by  uuid references public.profiles(id) on delete set null,
  unique (circuit_id, trip_date, direction)
);
create index if not exists transport_trips_school_date_idx on public.transport_trips (school_id, trip_date);

create table if not exists public.transport_checks (
  trip_id     uuid not null references public.transport_trips(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  school_id   uuid not null references public.schools(id) on delete cascade,
  status      text not null check (status in ('boarded', 'dropped', 'absent')),
  boarded_at  timestamptz,
  dropped_at  timestamptz,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (trip_id, student_id)
);
create index if not exists transport_checks_student_idx on public.transport_checks (student_id);

-- Parent: "my child won't take the bus"
create table if not exists public.transport_notices (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  notice_date date not null,
  direction   text not null default 'both' check (direction in ('morning', 'evening', 'both')),
  note        text check (note is null or length(note) <= 300),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (student_id, notice_date, direction)
);

create table if not exists public.transport_incidents (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references public.schools(id) on delete cascade,
  circuit_id    uuid not null references public.transport_circuits(id) on delete cascade,
  trip_id       uuid references public.transport_trips(id) on delete set null,
  kind          text not null check (kind in ('delay', 'breakdown', 'accident', 'behaviour', 'other')),
  delay_minutes int check (delay_minutes is null or delay_minutes between 1 and 600),
  message       text not null check (length(trim(message)) between 1 and 500),
  student_id    uuid references public.students(id) on delete set null,   -- behaviour only; never shown to other parents
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists transport_incidents_circuit_idx on public.transport_incidents (circuit_id, created_at desc);

-- ════════════════════════════════════════════════════════════════
-- 2. HELPERS
-- ════════════════════════════════════════════════════════════════

-- Is the caller the driver or accompagnatrice of this circuit (and still active)?
create or replace function public.is_circuit_staff(p_circuit uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from transport_circuits c join profiles p on p.id = auth.uid()
    where c.id = p_circuit and c.archived_at is null
      and p.archived_at is null and p.role::text = 'transport' and p.school_id = c.school_id
      and auth.uid() in (c.driver_id, c.attendant_id)
  )
$$;

create or replace function public.circuit_school(p_circuit uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select school_id from transport_circuits where id = p_circuit
$$;

-- Circuit a student rides (null = no transport). Used inside policies, where the caller can't read assignments.
create or replace function public.student_circuit(p_student uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select circuit_id from transport_assignments where student_id = p_student
$$;

-- is_school_admin(school) comes from homework-grades-2026-12.sql (ignores archived admins since school-ops)

-- ════════════════════════════════════════════════════════════════
-- 3. ROW LEVEL SECURITY
-- ════════════════════════════════════════════════════════════════
alter table public.transport_vehicles    enable row level security;
alter table public.transport_circuits    enable row level security;
alter table public.transport_stops       enable row level security;
alter table public.transport_assignments enable row level security;
alter table public.transport_trips       enable row level security;
alter table public.transport_checks      enable row level security;
alter table public.transport_notices     enable row level security;
alter table public.transport_incidents   enable row level security;

-- Vehicles: admins manage (archive, no delete); circuit staff see their own vehicle
drop policy if exists "transport vehicles read"   on public.transport_vehicles;
drop policy if exists "transport vehicles add"    on public.transport_vehicles;
drop policy if exists "transport vehicles edit"   on public.transport_vehicles;
create policy "transport vehicles read" on public.transport_vehicles for select using (
  is_school_admin(school_id)
  or exists (select 1 from transport_circuits c where c.vehicle_id = transport_vehicles.id and is_circuit_staff(c.id))
);
create policy "transport vehicles add" on public.transport_vehicles for insert with check (is_school_admin(school_id));
create policy "transport vehicles edit" on public.transport_vehicles for update
  using (is_school_admin(school_id)) with check (is_school_admin(school_id));

-- Circuits
drop policy if exists "transport circuits read" on public.transport_circuits;
drop policy if exists "transport circuits add"  on public.transport_circuits;
drop policy if exists "transport circuits edit" on public.transport_circuits;
create policy "transport circuits read" on public.transport_circuits for select using (
  is_school_admin(school_id) or is_circuit_staff(id)
);
create policy "transport circuits add" on public.transport_circuits for insert with check (is_school_admin(school_id));
create policy "transport circuits edit" on public.transport_circuits for update
  using (is_school_admin(school_id)) with check (is_school_admin(school_id));

-- Driver / accompagnatrice must be transport staff of the same school
create or replace function public.check_circuit_staff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.driver_id is not null and not exists (
    select 1 from profiles where id = new.driver_id and school_id = new.school_id and role::text = 'transport') then
    raise exception 'Driver must be transport staff of this school';
  end if;
  if new.attendant_id is not null and not exists (
    select 1 from profiles where id = new.attendant_id and school_id = new.school_id and role::text = 'transport') then
    raise exception 'Accompagnatrice must be transport staff of this school';
  end if;
  if new.vehicle_id is not null and not exists (
    select 1 from transport_vehicles where id = new.vehicle_id and school_id = new.school_id) then
    raise exception 'Vehicle must belong to this school';
  end if;
  return new;
end $$;
drop trigger if exists check_circuit_staff on public.transport_circuits;
create trigger check_circuit_staff before insert or update on public.transport_circuits
  for each row execute function public.check_circuit_staff();

-- Stops
drop policy if exists "transport stops read"  on public.transport_stops;
drop policy if exists "transport stops add"   on public.transport_stops;
drop policy if exists "transport stops edit"  on public.transport_stops;
create policy "transport stops read" on public.transport_stops for select using (
  is_school_admin(school_id) or is_circuit_staff(circuit_id)
);
create policy "transport stops add" on public.transport_stops for insert with check (
  is_school_admin(school_id) and circuit_school(circuit_id) = school_id
);
create policy "transport stops edit" on public.transport_stops for update
  using (is_school_admin(school_id))
  with check (is_school_admin(school_id) and circuit_school(circuit_id) = school_id);

-- Assignments: admins only (parents read through transport_child_info, staff through transport_roster)
drop policy if exists "transport assignments read"   on public.transport_assignments;
drop policy if exists "transport assignments add"    on public.transport_assignments;
drop policy if exists "transport assignments edit"   on public.transport_assignments;
drop policy if exists "transport assignments remove" on public.transport_assignments;
create policy "transport assignments read" on public.transport_assignments for select using (is_school_admin(school_id));
create policy "transport assignments add" on public.transport_assignments for insert with check (
  is_school_admin(school_id) and student_school_id(student_id) = school_id and circuit_school(circuit_id) = school_id
);
create policy "transport assignments edit" on public.transport_assignments for update
  using (is_school_admin(school_id))
  with check (is_school_admin(school_id) and student_school_id(student_id) = school_id and circuit_school(circuit_id) = school_id);
create policy "transport assignments remove" on public.transport_assignments for delete using (is_school_admin(school_id));

-- Stops of an assignment must be stops of its circuit
create or replace function public.check_assignment_stops()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.morning_stop_id is not null and not exists (
    select 1 from transport_stops where id = new.morning_stop_id and circuit_id = new.circuit_id) then
    raise exception 'Morning stop is not on this circuit';
  end if;
  if new.evening_stop_id is not null and not exists (
    select 1 from transport_stops where id = new.evening_stop_id and circuit_id = new.circuit_id) then
    raise exception 'Evening stop is not on this circuit';
  end if;
  return new;
end $$;
drop trigger if exists check_assignment_stops on public.transport_assignments;
create trigger check_assignment_stops before insert or update on public.transport_assignments
  for each row execute function public.check_assignment_stops();

-- Trips and checks: read by admins and circuit staff; written only through the functions below
drop policy if exists "transport trips read"  on public.transport_trips;
create policy "transport trips read" on public.transport_trips for select using (
  is_school_admin(school_id) or is_circuit_staff(circuit_id)
);
drop policy if exists "transport checks read" on public.transport_checks;
create policy "transport checks read" on public.transport_checks for select using (
  is_school_admin(school_id)
  or exists (select 1 from transport_trips t where t.id = trip_id and is_circuit_staff(t.circuit_id))
);

-- Notices: parents create / read / cancel for their own child, today or later
drop policy if exists "transport notices read"   on public.transport_notices;
drop policy if exists "transport notices add"    on public.transport_notices;
drop policy if exists "transport notices cancel" on public.transport_notices;
create policy "transport notices read" on public.transport_notices for select using (
  is_school_admin(school_id) or is_my_child(student_id)
);
create policy "transport notices add" on public.transport_notices for insert with check (
  is_my_child(student_id) and school_id = student_school_id(student_id)
  and created_by = auth.uid()
  and notice_date between school_today() and school_today() + 60
  and student_circuit(student_id) is not null
);
create policy "transport notices cancel" on public.transport_notices for delete using (
  is_my_child(student_id) and notice_date >= school_today()
);

-- Incidents: circuit staff and admins report and read; parents read them through transport_child_info
-- (without behaviour reports, which concern one child)
drop policy if exists "transport incidents read" on public.transport_incidents;
drop policy if exists "transport incidents add"  on public.transport_incidents;
create policy "transport incidents read" on public.transport_incidents for select using (
  is_school_admin(school_id) or is_circuit_staff(circuit_id)
);
create policy "transport incidents add" on public.transport_incidents for insert with check (
  created_by = auth.uid()
  and school_id = circuit_school(circuit_id)
  and (is_school_admin(school_id) or is_circuit_staff(circuit_id))
  and (trip_id is null or exists (select 1 from transport_trips t where t.id = trip_id and t.circuit_id = transport_incidents.circuit_id))
  and (student_id is null or student_circuit(student_id) = circuit_id)
);

-- Transport staff are not teachers: they must not read profiles of the school, grades, etc.
-- (is_school_staff only counts super_admin / admin / teacher — unchanged.)

-- ════════════════════════════════════════════════════════════════
-- 4. FUNCTIONS (the phone screen of the accompagnatrice, and the parent view)
-- ════════════════════════════════════════════════════════════════

-- Students of a circuit for today's morning or evening trip, in stop order,
-- with their boarding status and the parents' notices. Staff of the circuit or admins only.
create or replace function public.transport_roster(p_circuit uuid, p_direction text)
returns table (
  student_id uuid, student_name text, group_name text,
  stop_id uuid, stop_name text, stop_position int, stop_time time,
  parent_name text, parent_phone text,
  status text, boarded_at timestamptz, dropped_at timestamptz,
  notice text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_direction not in ('morning', 'evening') then raise exception 'Invalid direction'; end if;
  if not (is_circuit_staff(p_circuit) or is_school_admin(circuit_school(p_circuit))) then
    raise exception 'Not allowed';
  end if;
  return query
    select s.id, s.name, g.name,
           st.id, st.name, st.position,
           case when p_direction = 'morning' then st.morning_time else st.evening_time end,
           s.parent_name, s.parent_phone,
           ck.status, ck.boarded_at, ck.dropped_at,
           (select coalesce(n.note, '') from transport_notices n
             where n.student_id = s.id and n.notice_date = school_today()
               and n.direction in (p_direction, 'both') limit 1)
    from transport_assignments a
    join students s on s.id = a.student_id and s.archived_at is null
    left join groups g on g.id = s.group_id
    left join transport_stops st
      on st.id = case when p_direction = 'morning' then a.morning_stop_id else a.evening_stop_id end
    left join transport_trips t
      on t.circuit_id = p_circuit and t.trip_date = school_today() and t.direction = p_direction
    left join transport_checks ck on ck.trip_id = t.id and ck.student_id = s.id
    where a.circuit_id = p_circuit
    order by st.position nulls last, s.name;
end $$;

-- Start (or reopen) today's trip. Returns the trip id.
create or replace function public.transport_start_trip(p_circuit uuid, p_direction text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_school uuid;
begin
  if p_direction not in ('morning', 'evening') then raise exception 'Invalid direction'; end if;
  v_school := circuit_school(p_circuit);
  if not (is_circuit_staff(p_circuit) or is_school_admin(v_school)) then raise exception 'Not allowed'; end if;
  insert into transport_trips (school_id, circuit_id, trip_date, direction, started_by)
  values (v_school, p_circuit, school_today(), p_direction, auth.uid())
  on conflict (circuit_id, trip_date, direction)
    do update set status = 'in_progress', ended_at = null
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.transport_finish_trip(p_trip uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_circuit uuid;
begin
  select circuit_id into v_circuit from transport_trips where id = p_trip and trip_date = school_today();
  if v_circuit is null or not (is_circuit_staff(v_circuit) or is_school_admin(circuit_school(v_circuit))) then
    raise exception 'Not allowed';
  end if;
  update transport_trips set status = 'done', ended_at = now() where id = p_trip;
end $$;

-- Mark one student: 'boarded' (monté), 'dropped' (déposé), 'absent', or 'pending' (undo)
create or replace function public.transport_mark(p_trip uuid, p_student uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare t transport_trips;
begin
  if p_status not in ('boarded', 'dropped', 'absent', 'pending') then raise exception 'Invalid status'; end if;
  select * into t from transport_trips where id = p_trip;
  if t.id is null or t.trip_date <> school_today() then raise exception 'Trip is not today'; end if;
  if not (is_circuit_staff(t.circuit_id) or is_school_admin(t.school_id)) then raise exception 'Not allowed'; end if;
  if not exists (select 1 from transport_assignments where student_id = p_student and circuit_id = t.circuit_id) then
    raise exception 'Student is not on this circuit';
  end if;

  if p_status = 'pending' then
    delete from transport_checks where trip_id = p_trip and student_id = p_student;
    return;
  end if;

  insert into transport_checks as c (trip_id, student_id, school_id, status, boarded_at, dropped_at, updated_by, updated_at)
  values (p_trip, p_student, t.school_id, p_status,
          case when p_status in ('boarded', 'dropped') then now() end,
          case when p_status = 'dropped' then now() end,
          auth.uid(), now())
  on conflict (trip_id, student_id) do update set
    status     = excluded.status,
    boarded_at = case when excluded.status = 'absent' then null
                      when excluded.status = 'boarded' then coalesce(c.boarded_at, now())
                      else coalesce(c.boarded_at, now()) end,
    dropped_at = case when excluded.status = 'dropped' then coalesce(c.dropped_at, now()) else null end,
    updated_by = auth.uid(),
    updated_at = now();
end $$;

-- Everything a parent sees about their child's transport: circuit, stops and times, vehicle,
-- driver / accompagnatrice name and phone (never the CIN), today's status, recent incidents.
create or replace function public.transport_child_info(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  a transport_assignments;
  c transport_circuits;
  res jsonb;
begin
  if not (is_my_child(p_student) or is_school_admin(student_school_id(p_student))) then
    raise exception 'Not allowed';
  end if;
  select * into a from transport_assignments where student_id = p_student;
  if a.student_id is null then return null; end if;
  select * into c from transport_circuits where id = a.circuit_id;
  if c.archived_at is not null then return null; end if;

  select jsonb_build_object(
    'circuit',      jsonb_build_object('id', c.id, 'name', c.name),
    'monthly_fee',  coalesce(a.monthly_fee, c.monthly_fee),
    'vehicle',      (select jsonb_build_object('name', v.name, 'plate', v.plate)
                       from transport_vehicles v where v.id = c.vehicle_id),
    'driver',       (select jsonb_build_object('name', p.name, 'phone', sd.phone)
                       from profiles p left join staff_details sd on sd.profile_id = p.id
                      where p.id = c.driver_id and p.archived_at is null),
    'attendant',    (select jsonb_build_object('name', p.name, 'phone', sd.phone)
                       from profiles p left join staff_details sd on sd.profile_id = p.id
                      where p.id = c.attendant_id and p.archived_at is null),
    'morning_stop', (select jsonb_build_object('name', s.name, 'time', s.morning_time)
                       from transport_stops s where s.id = a.morning_stop_id),
    'evening_stop', (select jsonb_build_object('name', s.name, 'time', s.evening_time)
                       from transport_stops s where s.id = a.evening_stop_id),
    'today',        (select coalesce(jsonb_agg(jsonb_build_object(
                         'direction', t.direction, 'trip_status', t.status,
                         'started_at', t.started_at, 'ended_at', t.ended_at,
                         'status', ck.status, 'boarded_at', ck.boarded_at, 'dropped_at', ck.dropped_at)
                       order by t.direction desc), '[]'::jsonb)
                       from transport_trips t
                       left join transport_checks ck on ck.trip_id = t.id and ck.student_id = p_student
                      where t.circuit_id = c.id and t.trip_date = school_today()),
    'incidents',    (select coalesce(jsonb_agg(jsonb_build_object(
                         'kind', i.kind, 'delay_minutes', i.delay_minutes,
                         'message', i.message, 'created_at', i.created_at)
                       order by i.created_at desc), '[]'::jsonb)
                       from (select * from transport_incidents i
                              where i.circuit_id = c.id and i.kind <> 'behaviour'
                                and i.created_at > now() - interval '3 days'
                              order by i.created_at desc limit 10) i),
    'notices',      (select coalesce(jsonb_agg(jsonb_build_object(
                         'id', n.id, 'date', n.notice_date, 'direction', n.direction, 'note', n.note)
                       order by n.notice_date), '[]'::jsonb)
                       from transport_notices n
                      where n.student_id = p_student and n.notice_date >= school_today())
  ) into res;
  return res;
end $$;

revoke all on function public.student_circuit(uuid)             from public, anon;
revoke all on function public.transport_roster(uuid, text)      from public, anon;
revoke all on function public.transport_start_trip(uuid, text)  from public, anon;
revoke all on function public.transport_finish_trip(uuid)       from public, anon;
revoke all on function public.transport_mark(uuid, uuid, text)  from public, anon;
revoke all on function public.transport_child_info(uuid)        from public, anon;
grant execute on function public.student_circuit(uuid)            to authenticated;
grant execute on function public.transport_roster(uuid, text)     to authenticated;
grant execute on function public.transport_start_trip(uuid, text) to authenticated;
grant execute on function public.transport_finish_trip(uuid)      to authenticated;
grant execute on function public.transport_mark(uuid, uuid, text) to authenticated;
grant execute on function public.transport_child_info(uuid)       to authenticated;

grant select, insert, update on public.transport_vehicles, public.transport_circuits, public.transport_stops to authenticated;
grant select, insert, update, delete on public.transport_assignments to authenticated;
grant select on public.transport_trips, public.transport_checks to authenticated;
grant select, insert, delete on public.transport_notices to authenticated;
grant select, insert on public.transport_incidents to authenticated;

commit;
