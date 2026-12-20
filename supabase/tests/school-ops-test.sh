#!/bin/bash
# Access tests for supabase/school-ops-2026-12.sql on a LOCAL Postgres 16 (never on production).
# Setup: base.sql + homework-grades + school-ops-prod-policies.sql + school-ops migration + grants.
P="psql -q -X -h /home/pgtest/pg -p 5499 -U postgres -d t -At"
A=a0000000-0000-0000-0000-000000000000; B=b0000000-0000-0000-0000-000000000000
G1=a1000000-0000-0000-0000-000000000000; MATH=ac000000-0000-0000-0000-000000000000
DIR=11000000-0000-0000-0000-000000000000; TM=13000000-0000-0000-0000-000000000000; TP=16000000-0000-0000-0000-000000000000
PAR=14000000-0000-0000-0000-000000000000; TB=1b000000-0000-0000-0000-000000000000
K1=51000000-0000-0000-0000-000000000000; K2=52000000-0000-0000-0000-000000000000
pass=0; fail=0
t() { out=$($P 2>&1 <<SQL
begin; set local role authenticated; select set_config('test.uid','$2',true);
$3
commit;
SQL
); if echo "$out" | grep -q ERROR; then r=error; else r=$(echo "$out" | tail -1); fi
  if [ "$r" = "$4" ]; then st=OK; pass=$((pass+1)); else st=FAIL; fail=$((fail+1)); fi
  printf '%-4s %-60s got=%-6s want=%s\n' "$st" "$1" "$r" "$4"; }
echo "── HISTORY: nothing can be deleted, only archived"
t "director deletes a student"                       $DIR "with d as (delete from students where id='$K2' returning 1) select count(*) from d;" 0
t "director archives a student"                      $DIR "with u as (update students set archived_at=now() where id='$K2' returning 1) select count(*) from u;" 1
t "director restores the student"                    $DIR "with u as (update students set archived_at=null where id='$K2' returning 1) select count(*) from u;" 1
t "director deletes a timetable slot"                $DIR "with d as (delete from teacher_planning returning 1) select count(*) from d;" 0
t "director archives a timetable slot"               $DIR "with u as (update teacher_planning set archived_at=now() where teacher_id='$TP' returning 1) select count(*) from u;" 1
t "director adds a slot"                             $DIR "with i as (insert into teacher_planning(school_id,teacher_id,group_id,course_id) values ('$A','$TP','$G1','$MATH') returning 1) select count(*) from i;" 1
t "teacher adds a slot"                              $TM  "with i as (insert into teacher_planning(school_id,teacher_id,group_id,course_id) values ('$A','$TM','$G1','$MATH') returning 1) select count(*) from i;" error
t "teacher archives himself"                         $TM  "with u as (update profiles set archived_at=now() where id='$TM' returning 1) select count(*) from u;" error
t "teacher still renames himself"                    $TM  "with u as (update profiles set name='Prof Math' where id='$TM' returning 1) select count(*) from u;" 1
$P -c "update teacher_planning set archived_at=now() where teacher_id='$TM'" >/dev/null
t "archived slot no longer lets the teacher post"    $TM  "select teaches('$G1','$MATH');" f
$P -c "update teacher_planning set archived_at=null where teacher_id='$TM'" >/dev/null
$P -c "update profiles set archived_at=now() where id='$TM'" >/dev/null
t "archived teacher is no longer staff"              $TM  "select is_school_staff('$A');" f
$P -c "update profiles set archived_at=null where id='$TM'" >/dev/null
echo "── STAFF DETAILS (phone, CIN)"
t "teacher saves own phone + CIN"                    $TM  "with i as (insert into staff_details(profile_id,school_id,phone,cin) values ('$TM','$A','0612345678','AB123456') returning 1) select count(*) from i;" 1
t "invalid CIN (lowercase / format)"                 $TP  "with i as (insert into staff_details(profile_id,school_id,cin) values ('$TP','$A','12ab') returning 1) select count(*) from i;" error
t "teacher writes another teacher's details"         $TP  "with i as (insert into staff_details(profile_id,school_id,cin) values ('$DIR','$A','X1234') returning 1) select count(*) from i;" error
t "other teacher reads colleague's CIN"              $TP  "select count(*) from staff_details;" 0
t "parent reads staff CIN"                           $PAR "select count(*) from staff_details;" 0
t "director reads staff phone + CIN"                 $DIR "select cin from staff_details where profile_id='$TM';" AB123456
t "teacher of school B reads them"                   $TB  "select count(*) from staff_details;" 0
t "director of A writes details for school B staff"  $DIR "with i as (insert into staff_details(profile_id,school_id,cin) values ('$TB','$A','B1234') returning 1) select count(*) from i;" error
echo "── ROOMS + TIMETABLE FILES"
t "director adds a room"                             $DIR "with i as (insert into rooms(id,school_id,name,capacity) values ('ab000000-0000-0000-0000-000000000001','$A','Salle 12',30) returning 1) select count(*) from i;" 1
t "same room name twice"                             $DIR "with i as (insert into rooms(school_id,name) values ('$A','salle 12') returning 1) select count(*) from i;" error
t "teacher adds a room"                              $TM  "with i as (insert into rooms(school_id,name) values ('$A','Labo') returning 1) select count(*) from i;" error
t "teacher sees the school's rooms"                  $TM  "select count(*) from rooms;" 1
t "parent sees the school's rooms"                   $PAR "select count(*) from rooms;" 1
t "teacher of school B sees them"                    $TB  "select count(*) from rooms;" 0
t "director uploads a class timetable PDF"           $DIR "with i as (insert into timetable_files(school_id,group_id,file_path,file_name,uploaded_by) values ('$A','$G1','$A/x-edt.pdf','edt-1bac.pdf','$DIR') returning 1) select count(*) from i;" 1
t "  + its file in storage"                          $DIR "with i as (insert into storage.objects(bucket_id,name) values ('timetables','$A/x-edt.pdf') returning 1) select count(*) from i;" 1
t "parent of that class opens it"                    $PAR "select count(*) from storage.objects where bucket_id='timetables';" 1
t "parent of another class opens it"                 17000000-0000-0000-0000-000000000000 "select count(*) from storage.objects where bucket_id='timetables';" 0
t "teacher uploads a timetable"                      $TM  "with i as (insert into storage.objects(bucket_id,name) values ('timetables','$A/t.pdf') returning 1) select count(*) from i;" error
t "teacher of school B opens it"                     $TB  "select count(*) from storage.objects where bucket_id='timetables';" 0
echo "passed=$pass failed=$fail"
