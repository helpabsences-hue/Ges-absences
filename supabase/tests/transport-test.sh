#!/bin/bash
# Access tests for supabase/transport-2026-12.sql on a LOCAL Postgres 16 (never on production).
# Setup: homework-grades-base.sql, school-ops-prod-policies.sql, homework-grades, justifications,
# school-ops, transport-prod-stubs.sql, then the transport migration (twice: it must be re-runnable),
# then grant usage/all to authenticated. Then: bash supabase/tests/transport-test.sh
P="psql -q -X -h /home/pgtest/pg -p 5499 -U postgres -d t -At"
A=a0000000-0000-0000-0000-000000000000; B=b0000000-0000-0000-0000-000000000000
DIR=11000000-0000-0000-0000-000000000000; TM=13000000-0000-0000-0000-000000000000
PAR=14000000-0000-0000-0000-000000000000; OTH=17000000-0000-0000-0000-000000000000; TB=1b000000-0000-0000-0000-000000000000
K1=51000000-0000-0000-0000-000000000000; K2=52000000-0000-0000-0000-000000000000; K3=53000000-0000-0000-0000-000000000000; KB=5b000000-0000-0000-0000-000000000000
DRV=21000000-0000-0000-0000-000000000000; ACC=22000000-0000-0000-0000-000000000000; DRV2=23000000-0000-0000-0000-000000000000; DRVB=2b000000-0000-0000-0000-000000000000
V1=31000000-0000-0000-0000-000000000000; C1=41000000-0000-0000-0000-000000000000; C2=42000000-0000-0000-0000-000000000000; CB=4b000000-0000-0000-0000-000000000000
S1=61000000-0000-0000-0000-000000000000; S2=62000000-0000-0000-0000-000000000000; SX=69000000-0000-0000-0000-000000000000
pass=0; fail=0
t() { out=$($P 2>&1 <<SQL
begin; set local role authenticated; select set_config('test.uid','$2',true);
$3
commit;
SQL
); if echo "$out" | grep -q ERROR; then r=error; else r=$(echo "$out" | tail -1); fi
  if [ "$r" = "$4" ]; then st=OK; pass=$((pass+1)); else st=FAIL; fail=$((fail+1)); echo "$out" | grep ERROR | head -1; fi
  printf '%-4s %-62s got=%-6s want=%s\n' "$st" "$1" "$r" "$4"; }

# transport staff: driver + accompagnatrice of school A, a second driver of A, a driver of B
$P -c "insert into profiles values ('$DRV','Driver','drv@a','transport','$A'),('$ACC','Accomp','acc@a','transport','$A'),('$DRV2','Driver2','drv2@a','transport','$A'),('$DRVB','DriverB','drv@b','transport','$B')" >/dev/null
$P -c "insert into staff_details(profile_id,school_id,phone,cin) values ('$DRV','$A','0622222222','JK123456')" >/dev/null
$P -c "insert into transport_vehicles(id,school_id,name,plate,seats) values ('31000000-0000-0000-0000-00000000000b','$B','Bus B','B-1',20)" >/dev/null
$P -c "insert into transport_circuits(id,school_id,name) values ('$CB','$B','Circuit B')" >/dev/null

echo "── 0. ROLE + PAYMENT TYPE"
t "profile with role transport is allowed"            $DIR "select count(*) from pg_constraint where conname='profiles_role_check' and pg_get_constraintdef(oid) like '%transport%';" 1
t "invitation with role transport is allowed"         $DIR "select count(*) from pg_constraint where conrelid='public.invitations'::regclass and pg_get_constraintdef(oid) like '%transport%';" 1
t "unknown role still refused"                        $DIR "select count(*) from pg_constraint where conname='profiles_role_check' and pg_get_constraintdef(oid) like '%hacker%';" 0
t "director records a transport payment"              $DIR "with i as (insert into payments(school_id,student_id,school_year,type,month,amount) values ('$A','$K1','2026-2027','transport',10,300) returning 1) select count(*) from i;" 1
t "same transport month twice"                        $DIR "with i as (insert into payments(school_id,student_id,school_year,type,month,amount) values ('$A','$K1','2026-2027','transport',10,300) returning 1) select count(*) from i;" error

echo "── 1. ORGANISATION (director only)"
t "director adds a vehicle"                           $DIR "with i as (insert into transport_vehicles(id,school_id,name,plate,seats,insurance_until) values ('$V1','$A','Bus 1','12345-A-6',25,'2027-01-10') returning 1) select count(*) from i;" 1
t "teacher adds a vehicle"                            $TM  "with i as (insert into transport_vehicles(school_id,name) values ('$A','X') returning 1) select count(*) from i;" error
t "driver adds a vehicle"                             $DRV "with i as (insert into transport_vehicles(school_id,name) values ('$A','X') returning 1) select count(*) from i;" error
t "director adds a vehicle in school B"               $DIR "with i as (insert into transport_vehicles(school_id,name) values ('$B','X') returning 1) select count(*) from i;" error
t "director deletes a vehicle (nothing deleted)"       $DIR "with d as (delete from transport_vehicles returning 1) select count(*) from d;" 0
t "director creates circuit with driver + accomp"     $DIR "with i as (insert into transport_circuits(id,school_id,name,vehicle_id,driver_id,attendant_id,monthly_fee) values ('$C1','$A','Hay Riad','$V1','$DRV','$ACC',300) returning 1) select count(*) from i;" 1
t "circuit name twice"                                $DIR "with i as (insert into transport_circuits(school_id,name) values ('$A','hay riad') returning 1) select count(*) from i;" error
t "a teacher as driver"                               $DIR "with i as (insert into transport_circuits(school_id,name,driver_id) values ('$A','C-x','$TM') returning 1) select count(*) from i;" error
t "a driver of school B as driver"                    $DIR "with i as (insert into transport_circuits(school_id,name,driver_id) values ('$A','C-y','$DRVB') returning 1) select count(*) from i;" error
t "vehicle of school B on a circuit"                  $DIR "with i as (insert into transport_circuits(school_id,name,vehicle_id) values ('$A','C-z','31000000-0000-0000-0000-00000000000b') returning 1) select count(*) from i;" error
t "second circuit (driver 2)"                         $DIR "with i as (insert into transport_circuits(id,school_id,name,driver_id) values ('$C2','$A','Agdal','$DRV2') returning 1) select count(*) from i;" 1
t "director adds 2 stops"                             $DIR "with i as (insert into transport_stops(id,school_id,circuit_id,name,position,morning_time,evening_time) values ('$S1','$A','$C1','Mosquée',1,'07:30','17:40'),('$S2','$A','$C1','Pharmacie',2,'07:40','17:30') returning 1) select count(*) from i;" 2
t "stop in A pointing to circuit of B"                $DIR "with i as (insert into transport_stops(school_id,circuit_id,name) values ('$A','$CB','x') returning 1) select count(*) from i;" error
$P -c "insert into transport_stops(id,school_id,circuit_id,name,position) values ('$SX','$A','$C2','Agdal centre',1)" >/dev/null
t "assign Kid1 (stops 1 / 2)"                         $DIR "with i as (insert into transport_assignments(student_id,school_id,circuit_id,morning_stop_id,evening_stop_id) values ('$K1','$A','$C1','$S1','$S2') returning 1) select count(*) from i;" 1
t "assign Kid2"                                       $DIR "with i as (insert into transport_assignments(student_id,school_id,circuit_id,morning_stop_id) values ('$K2','$A','$C1','$S2') returning 1) select count(*) from i;" 1
t "assign with a stop of another circuit"             $DIR "with i as (insert into transport_assignments(student_id,school_id,circuit_id,morning_stop_id) values ('$K3','$A','$C1','$SX') returning 1) select count(*) from i;" error
t "assign a student of school B"                      $DIR "with i as (insert into transport_assignments(student_id,school_id,circuit_id) values ('$KB','$A','$C1') returning 1) select count(*) from i;" error
t "teacher assigns a student"                         $TM  "with i as (insert into transport_assignments(student_id,school_id,circuit_id) values ('$K3','$A','$C1') returning 1) select count(*) from i;" error

echo "── 2. WHO SEES WHAT"
t "driver sees his circuit only"                      $DRV "select string_agg(name, ',') from transport_circuits;" "Hay Riad"
t "accompagnatrice sees the circuit"                  $ACC "select count(*) from transport_circuits;" 1
t "driver 2 doesn't see Hay Riad"                     $DRV2 "select string_agg(name, ',') from transport_circuits;" Agdal
t "driver sees his vehicle"                           $DRV "select count(*) from transport_vehicles;" 1
t "driver 2 sees no vehicle"                          $DRV2 "select count(*) from transport_vehicles;" 0
t "driver reads assignments table directly"           $DRV "select count(*) from transport_assignments;" 0
t "driver reads students table"                       $DRV "select count(*) from students;" 0
t "driver reads staff CIN"                            $DRV "select count(*) from staff_details where cin is not null and profile_id<>'$DRV';" 0
t "driver is not school staff (grades etc.)"          $DRV "select is_school_staff('$A');" f
t "teacher sees circuits"                             $TM  "select count(*) from transport_circuits;" 0
t "parent sees circuits table"                        $PAR "select count(*) from transport_circuits;" 0
t "driver of B sees circuits of A"                    $DRVB "select count(*) from transport_circuits where school_id='$A';" 0

echo "── 3. ROSTER + BOARDING CHECK"
t "driver gets morning roster (stop order)"           $DRV "select string_agg(student_name||'@'||stop_name, ',') from transport_roster('$C1','morning');" "Kid1@Mosquée,Kid2@Pharmacie"
t "  … with the parent phone"                         $DRV "select parent_phone from transport_roster('$C1','morning') where student_id='$K1';" 0611111111
t "driver 2 gets Hay Riad roster"                     $DRV2 "select count(*) from transport_roster('$C1','morning');" error
t "parent gets the roster"                            $PAR "select count(*) from transport_roster('$C1','morning');" error
t "director gets the roster"                          $DIR "select count(*) from transport_roster('$C1','evening');" 2
t "driver writes a trip directly"                     $DRV "with i as (insert into transport_trips(school_id,circuit_id,direction) values ('$A','$C1','morning') returning 1) select count(*) from i;" error
t "accompagnatrice starts the morning trip"           $ACC "select count(*) from (select transport_start_trip('$C1','morning')) x;" 1
TRIP=$($P -c "select id from transport_trips where circuit_id='$C1' and direction='morning'")
t "starting again returns the same trip"              $DRV "select transport_start_trip('$C1','morning') = '$TRIP';" t
t "driver 2 starts Hay Riad trip"                     $DRV2 "select transport_start_trip('$C1','morning');" error
t "accompagnatrice: Kid1 monté"                       $ACC "select transport_mark('$TRIP','$K1','boarded'); select status from transport_checks where student_id='$K1';" boarded
t "accompagnatrice: Kid2 absent"                      $ACC "select transport_mark('$TRIP','$K2','absent'); select status from transport_checks where student_id='$K2';" absent
t "mark a student not on the circuit"                 $ACC "select transport_mark('$TRIP','$K3','boarded');" error
t "driver 2 marks Kid1"                               $DRV2 "select transport_mark('$TRIP','$K1','dropped');" error
t "parent marks his own child"                        $PAR "select transport_mark('$TRIP','$K1','dropped');" error
t "Kid1 déposé keeps the boarding time"               $ACC "select transport_mark('$TRIP','$K1','dropped'); select (boarded_at is not null and dropped_at is not null) from transport_checks where student_id='$K1';" t
t "undo Kid2"                                         $ACC "select transport_mark('$TRIP','$K2','pending'); select count(*) from transport_checks where student_id='$K2';" 0
t "roster shows Kid1 dropped"                         $DRV "select status from transport_roster('$C1','morning') where student_id='$K1';" dropped
$P -c "update transport_trips set trip_date = trip_date - 1 where id='$TRIP'" >/dev/null
t "  (yesterday's trip) → refused"                    $ACC "select transport_mark('$TRIP','$K1','absent');" error
$P -c "update transport_trips set trip_date = trip_date + 1 where id='$TRIP'" >/dev/null
t "finish the trip"                                   $ACC "select transport_finish_trip('$TRIP'); select status from transport_trips where id='$TRIP';" done
$P -c "update profiles set archived_at=now() where id='$ACC'" >/dev/null
t "archived accompagnatrice can't mark"               $ACC "select transport_mark('$TRIP','$K1','absent');" error
$P -c "update profiles set archived_at=null where id='$ACC'" >/dev/null

echo "── 4. PARENT"
t "parent reads own child's transport"                $PAR "select transport_child_info('$K1')->'circuit'->>'name';" "Hay Riad"
t "  … today's status"                                $PAR "select transport_child_info('$K1')->'today'->0->>'status';" dropped
t "  … driver phone (no CIN)"                         $PAR "select (transport_child_info('$K1')->'driver'->>'phone') || ':' || coalesce(transport_child_info('$K1')::text like '%JK123456%', false)::text;" "0622222222:false"
t "  … the morning stop + time"                       $PAR "select transport_child_info('$K1')->'morning_stop'->>'time';" "07:30:00"
t "parent reads another child's transport"            $PAR "select transport_child_info('$K2');" error
t "parent of a child without transport"               $OTH "select coalesce(transport_child_info('$K3')::text, 'none');" none
t "parent: Kid1 won't take the bus tomorrow"          $PAR "with i as (insert into transport_notices(school_id,student_id,notice_date,direction,note,created_by) values ('$A','$K1',school_today()+1,'morning','RDV médecin','$PAR') returning 1) select count(*) from i;" 1
t "parent notice for yesterday"                       $PAR "with i as (insert into transport_notices(school_id,student_id,notice_date,created_by) values ('$A','$K1',school_today()-1,'$PAR') returning 1) select count(*) from i;" error
t "parent notice for another child"                   $PAR "with i as (insert into transport_notices(school_id,student_id,notice_date,created_by) values ('$A','$K2',school_today(),'$PAR') returning 1) select count(*) from i;" error
t "parent notice for a child without transport"       $OTH "with i as (insert into transport_notices(school_id,student_id,notice_date,created_by) values ('$A','$K3',school_today(),'$OTH') returning 1) select count(*) from i;" error
t "notice for today shows in the roster"              $PAR "with i as (insert into transport_notices(school_id,student_id,notice_date,direction,created_by) values ('$A','$K1',school_today(),'evening','$PAR') returning 1) select count(*) from i;" 1
t "  → evening roster has it"                         $DRV "select notice is not null from transport_roster('$C1','evening') where student_id='$K1';" t
t "  → morning roster doesn't"                        $DRV "select notice is null from transport_roster('$C1','morning') where student_id='$K1';" t
t "other parent reads the notice"                     $OTH "select count(*) from transport_notices;" 0
t "parent cancels tomorrow's notice"                  $PAR "with d as (delete from transport_notices where notice_date=school_today()+1 returning 1) select count(*) from d;" 1

echo "── 5. INCIDENTS"
t "driver reports a delay"                            $DRV "with i as (insert into transport_incidents(school_id,circuit_id,trip_id,kind,delay_minutes,message,created_by) values ('$A','$C1','$TRIP','delay',15,'Embouteillage','$DRV') returning 1) select count(*) from i;" 1
t "driver reports behaviour of Kid2"                  $DRV "with i as (insert into transport_incidents(school_id,circuit_id,kind,message,student_id,created_by) values ('$A','$C1','behaviour','Bagarre','$K2','$DRV') returning 1) select count(*) from i;" 1
t "driver 2 reports on Hay Riad"                      $DRV2 "with i as (insert into transport_incidents(school_id,circuit_id,kind,message,created_by) values ('$A','$C1','other','x','$DRV2') returning 1) select count(*) from i;" error
t "driver signs as someone else"                      $DRV "with i as (insert into transport_incidents(school_id,circuit_id,kind,message,created_by) values ('$A','$C1','other','x','$DIR') returning 1) select count(*) from i;" error
t "parent sees the delay, not the behaviour report"   $PAR "select string_agg(i->>'kind', ',') from jsonb_array_elements(transport_child_info('$K1')->'incidents') i;" delay
t "director sees both"                                $DIR "select count(*) from transport_incidents;" 2
t "teacher sees incidents"                            $TM  "select count(*) from transport_incidents;" 0
echo "passed=$pass failed=$fail"
