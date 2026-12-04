#!/bin/bash
# Access tests for supabase/homework-grades-2026-12.sql on a LOCAL Postgres 16 (never on production).
# Setup: create roles anon/authenticated/service_role, a database "t", run homework-grades-base.sql
# (stand-ins for Supabase auth/storage + sample data), then the migration, then grant
# usage/all to authenticated. Then: bash supabase/tests/homework-grades-test.sh
P="psql -q -X -h /home/pgtest/pg -p 5499 -U postgres -d t -At"
A=a0000000-0000-0000-0000-000000000000; SS=c0000000-0000-0000-0000-000000000000; B=b0000000-0000-0000-0000-000000000000
G1=a1000000-0000-0000-0000-000000000000; G2=a2000000-0000-0000-0000-000000000000; GS=c1000000-0000-0000-0000-000000000000; GB=b1000000-0000-0000-0000-000000000000
MATH=ac000000-0000-0000-0000-000000000000; PHYS=ad000000-0000-0000-0000-000000000000; MATHS=cc000000-0000-0000-0000-000000000000
DIR=11000000-0000-0000-0000-000000000000; TM=13000000-0000-0000-0000-000000000000; TP=16000000-0000-0000-0000-000000000000
PAR=14000000-0000-0000-0000-000000000000; OTH=17000000-0000-0000-0000-000000000000; TB=1b000000-0000-0000-0000-000000000000; TS=1c000000-0000-0000-0000-000000000000
K1=51000000-0000-0000-0000-000000000000; K2=52000000-0000-0000-0000-000000000000; KB=5b000000-0000-0000-0000-000000000000
# t "label" uid "sql" expected   (commits; prints OK/FAIL)
pass=0; fail=0
t() { out=$($P 2>&1 <<SQL
begin; set local role authenticated; select set_config('test.uid','$2',true);
$3
commit;
SQL
); if echo "$out" | grep -q ERROR; then r=error; else r=$(echo "$out" | tail -1); fi
  if [ "$r" = "$4" ]; then st=OK; pass=$((pass+1)); else st=FAIL; fail=$((fail+1)); fi
  printf '%-4s %-58s got=%-6s want=%s\n' "$st" "$1" "$r" "$4"; }
ins() { echo "with i as (insert into $1 returning 1) select count(*) from i;"; }
echo "── HOMEWORK"
t "math teacher adds homework (1BAC, Math)"            $TM "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date,attachment_path) values ('$A','$G1','$MATH','$TM','Ex 1 p.12','2026-12-10','$A/x-ex1.pdf')")" 1
t "math teacher adds for a subject not his (Physique)" $TM "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$A','$G1','$PHYS','$TM','x','2026-12-10')")" error
t "math teacher adds for a group not his (2BAC)"       $TM "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$A','$G2','$MATH','$TM','x','2026-12-10')")" error
t "math teacher posts as another teacher"              $TM "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$A','$G1','$MATH','$TP','x','2026-12-10')")" error
t "teacher of school B adds into school A"             $TB "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$A','$G1','$MATH','$TB','x','2026-12-10')")" error
t "parent adds homework"                               $PAR "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$A','$G1','$MATH','$PAR','x','2026-12-10')")" error
t "parent (child in 1BAC) reads homework"              $PAR "select count(*) from homework;" 1
t "parent (child in 2BAC) reads homework"              $OTH "select count(*) from homework;" 0
t "teacher of school B reads school A homework"        $TB "select count(*) from homework;" 0
t "physics teacher edits math homework"                $TP "with u as (update homework set title='hacked' returning 1) select count(*) from u;" 0
t "physics teacher deletes math homework"              $TP "with d as (delete from homework returning 1) select count(*) from d;" 0
t "parent edits homework"                              $PAR "with u as (update homework set title='x' returning 1) select count(*) from u;" 0
t "math teacher edits own homework"                    $TM "with u as (update homework set description='Faire 1 à 5' returning 1) select count(*) from u;" 1
t "math teacher moves it to a group he doesn't teach"  $TM "with u as (update homework set group_id='$G2' returning 1) select count(*) from u;" error
echo "── FILES"
t "math teacher uploads into his school folder"        $TM "$(ins "storage.objects(bucket_id,name) values ('homework','$A/x-ex1.pdf')")" 1
t "math teacher uploads into school B folder"          $TM "$(ins "storage.objects(bucket_id,name) values ('homework','$B/y.pdf')")" error
t "parent uploads a file"                              $PAR "$(ins "storage.objects(bucket_id,name) values ('homework','$A/p.pdf')")" error
t "parent (1BAC) opens the attachment"                 $PAR "select count(*) from storage.objects where bucket_id='homework';" 1
t "parent (2BAC) opens the attachment"                 $OTH "select count(*) from storage.objects where bucket_id='homework';" 0
t "teacher of school B opens the attachment"           $TB "select count(*) from storage.objects;" 0
t "physics teacher deletes math teacher's file"        $TP "with d as (delete from storage.objects returning 1) select count(*) from d;" 0
echo "── TESTS & GRADES (school A = Growth)"
t "math teacher creates a test"                        $TM "$(ins "evaluations(id,school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('e1000000-0000-0000-0000-000000000000','$A','$G1','$MATH','$TM','Contrôle 1','2026-12-01','2026-2027')")" 1
t "math teacher creates a Physique test"               $TM "$(ins "evaluations(school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('$A','$G1','$PHYS','$TM','x','2026-12-01','2026-2027')")" error
t "math teacher enters grades (15 and 12)"             $TM "$(ins "grades(evaluation_id,student_id,score) values ('e1000000-0000-0000-0000-000000000000','$K1',15),('e1000000-0000-0000-0000-000000000000','$K2',12)")" 2
t "grade above the maximum (25/20)"                    $TM "with u as (update grades set score=25 where student_id='$K1' returning 1) select count(*) from u;" error
t "grade for a student of another school"              $TM "$(ins "grades(evaluation_id,student_id,score) values ('e1000000-0000-0000-0000-000000000000','$KB',10)")" error
t "physics teacher changes math grades"                $TP "with u as (update grades set score=20 returning 1) select count(*) from u;" 0
t "parent sees the test BEFORE publishing"             $PAR "select count(*) from evaluations;" 0
t "parent sees grades BEFORE publishing"               $PAR "select count(*) from grades;" 0
t "math teacher publishes"                             $TM "with u as (update evaluations set published=true, published_at=now() returning 1) select count(*) from u;" 1
t "parent sees the test after publishing"              $PAR "select count(*) from evaluations;" 1
t "parent sees ONLY own child's grade"                 $PAR "select string_agg(score::text, ',') from grades;" 15.00
t "parent of another class sees grades"                $OTH "select count(*) from grades;" 0
t "parent changes the grade"                           $PAR "with u as (update grades set score=20 returning 1) select count(*) from u;" 0
t "parent creates a test"                              $PAR "$(ins "evaluations(school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('$A','$G1','$MATH','$PAR','x','2026-12-01','2026-2027')")" error
t "teacher of school B reads school A grades"          $TB "select count(*) from grades;" 0
t "director corrects a grade"                          $DIR "with u as (update grades set score=16 where student_id='$K1' returning 1) select count(*) from u;" 1
echo "── PLANS"
t "Starter school: teacher creates a test"             $TS "$(ins "evaluations(school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('$SS','$GS','$MATHS','$TS','x','2026-12-01','2026-2027')")" error
$P -c "update schools set status='trial' where id='$SS'" >/dev/null
t "Starter school ON TRIAL: teacher creates a test"    $TS "$(ins "evaluations(school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('$SS','$GS','$MATHS','$TS','x','2026-12-01','2026-2027')")" 1
t "Starter school: teacher adds homework"              $TS "$(ins "homework(school_id,group_id,course_id,teacher_id,title,due_date) values ('$SS','$GS','$MATHS','$TS','x','2026-12-10')")" 1
$P -c "update schools set plan='starter' where id='$A'" >/dev/null
t "school A downgraded: parent still sees grades"      $PAR "select count(*) from grades;" 0
t "school A downgraded: teacher creates a test"        $TM "$(ins "evaluations(school_id,group_id,course_id,teacher_id,title,eval_date,school_year) values ('$A','$G1','$MATH','$TM','x','2026-12-01','2026-2027')")" error
t "school A downgraded: director still reads grades"   $DIR "select count(*) from grades;" 2
$P -c "update schools set plan='growth' where id='$A'" >/dev/null
echo "── CLEAN-UP"
t "director deletes the homework"                      $DIR "with d as (delete from homework returning 1) select count(*) from d;" 1
t "math teacher deletes his orphaned file"             $TM "with d as (delete from storage.objects returning 1) select count(*) from d;" 1
echo "passed=$pass failed=$fail"
