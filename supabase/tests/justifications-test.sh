#!/bin/bash
# Access tests for supabase/justifications-2026-12.sql on a LOCAL Postgres 16 (never on production).
# Setup: same as homework-grades-test.sh (base.sql + migrations + grants), then run this script.
P="psql -q -X -h /home/pgtest/pg -p 5499 -U postgres -d t -At"
A=a0000000-0000-0000-0000-000000000000; B=b0000000-0000-0000-0000-000000000000
DIR=11000000-0000-0000-0000-000000000000; TM=13000000-0000-0000-0000-000000000000
PAR=14000000-0000-0000-0000-000000000000; OTH=17000000-0000-0000-0000-000000000000; TB=1b000000-0000-0000-0000-000000000000
K1=51000000-0000-0000-0000-000000000000; K2=52000000-0000-0000-0000-000000000000; KB=5b000000-0000-0000-0000-000000000000
J=c1aa0000-0000-0000-0000-000000000000
pass=0; fail=0
t() { out=$($P 2>&1 <<SQL
begin; set local role authenticated; select set_config('test.uid','$2',true);
$3
commit;
SQL
); if echo "$out" | grep -q ERROR; then r=error; else r=$(echo "$out" | tail -1); fi
  if [ "$r" = "$4" ]; then st=OK; pass=$((pass+1)); else st=FAIL; fail=$((fail+1)); fi
  printf '%-4s %-60s got=%-6s want=%s\n' "$st" "$1" "$r" "$4"; }
ins() { echo "with i as (insert into $1 returning 1) select count(*) from i;"; }
COLS="absence_justifications(id,school_id,student_id,date_from,date_to,reason_type,reason,status,submitted_by,attachment_path)"
echo "── PARENT SENDS"
t "parent justifies own child (pending)"               $PAR "$(ins "$COLS values ('$J','$A','$K1','2026-12-01','2026-12-02','sick','Grippe','pending','$PAR','$A/$K1/x-cert.jpg')")" 1
t "parent justifies someone else's child"              $PAR "$(ins "$COLS values (gen_random_uuid(),'$A','$K2','2026-12-01','2026-12-01','sick',null,'pending','$PAR',null)")" error
t "parent sends it already 'approved'"                 $PAR "$(ins "$COLS values (gen_random_uuid(),'$A','$K1','2026-12-03','2026-12-03','sick',null,'approved','$PAR',null)")" error
t "parent sends it in another school's name"           $PAR "$(ins "$COLS values (gen_random_uuid(),'$B','$K1','2026-12-03','2026-12-03','sick',null,'pending','$PAR',null)")" error
t "parent signs it as someone else"                    $PAR "$(ins "$COLS values (gen_random_uuid(),'$A','$K1','2026-12-03','2026-12-03','sick',null,'pending','$DIR',null)")" error
t "period longer than 31 days"                         $PAR "$(ins "$COLS values (gen_random_uuid(),'$A','$K1','2026-10-01','2026-12-03','sick',null,'pending','$PAR',null)")" error
t "end date before start date"                         $PAR "$(ins "$COLS values (gen_random_uuid(),'$A','$K1','2026-12-05','2026-12-03','sick',null,'pending','$PAR',null)")" error
echo "── WHO CAN SEE"
t "parent sees own child's request"                    $PAR "select count(*) from absence_justifications;" 1
t "other parent sees it"                               $OTH "select count(*) from absence_justifications;" 0
t "teacher sees it (health data → no)"                 $TM  "select count(*) from absence_justifications;" 0
t "director sees it"                                   $DIR "select count(*) from absence_justifications;" 1
t "teacher of school B sees it"                        $TB  "select count(*) from absence_justifications;" 0
echo "── REVIEW"
t "parent approves own request"                        $PAR "with u as (update absence_justifications set status='approved' returning 1) select count(*) from u;" 0
t "teacher approves it"                                $TM  "with u as (update absence_justifications set status='approved' returning 1) select count(*) from u;" 0
t "director approves it"                               $DIR "with u as (update absence_justifications set status='approved', reviewed_by='$DIR', reviewed_at=now(), review_note='OK' returning 1) select count(*) from u;" 1
t "director moves it to another school's student"      $DIR "with u as (update absence_justifications set student_id='$KB' returning 1) select count(*) from u;" error
t "parent deletes it once approved"                    $PAR "with d as (delete from absence_justifications returning 1) select count(*) from d;" 0
t "director records a paper justification (approved)"  $DIR "$(ins "$COLS values (gen_random_uuid(),'$A','$K2','2026-12-04','2026-12-04','family','Papier','approved','$DIR',null)")" 1
t "director records one for another school's student"  $DIR "$(ins "$COLS values (gen_random_uuid(),'$A','$KB','2026-12-04','2026-12-04','family',null,'approved','$DIR',null)")" error
t "parent deletes own PENDING request"                 $PAR "$(ins "$COLS values ('c2aa0000-0000-0000-0000-000000000000','$A','$K1','2026-12-07','2026-12-07','other',null,'pending','$PAR',null)") " 1
t "  …then deletes it"                                 $PAR "with d as (delete from absence_justifications where id='c2aa0000-0000-0000-0000-000000000000' returning 1) select count(*) from d;" 1
echo "── CERTIFICATE FILES"
t "parent uploads into own child's folder"             $PAR "$(ins "storage.objects(bucket_id,name) values ('justifications','$A/$K1/x-cert.jpg')")" 1
t "parent uploads into another child's folder"         $PAR "$(ins "storage.objects(bucket_id,name) values ('justifications','$A/$K2/y.jpg')")" error
t "parent uploads with a wrong school folder"          $PAR "$(ins "storage.objects(bucket_id,name) values ('justifications','$B/$K1/y.jpg')")" error
t "parent uploads with a non-uuid folder"              $PAR "$(ins "storage.objects(bucket_id,name) values ('justifications','$A/abc/y.jpg')")" error
t "teacher uploads a certificate"                      $TM  "$(ins "storage.objects(bucket_id,name) values ('justifications','$A/$K1/t.jpg')")" error
t "parent opens own child's certificate"               $PAR "select count(*) from storage.objects where bucket_id='justifications';" 1
t "other parent opens it"                              $OTH "select count(*) from storage.objects where bucket_id='justifications';" 0
t "teacher opens it"                                   $TM  "select count(*) from storage.objects where bucket_id='justifications';" 0
t "director opens it"                                  $DIR "select count(*) from storage.objects where bucket_id='justifications';" 1
t "parent deletes certificate of an approved request"  $PAR "with d as (delete from storage.objects where bucket_id='justifications' returning 1) select count(*) from d;" 0
echo "passed=$pass failed=$fail"
