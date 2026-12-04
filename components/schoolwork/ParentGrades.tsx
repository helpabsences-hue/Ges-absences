'use client'
// components/schoolwork/ParentGrades.tsx — parent: published grades of one child, averages per subject

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { localDate } from '@/lib/utils'
import {
  type Lang, T, fmtDate, fmt20, gradeColor, on20, schoolYearOf, semesterOf, weightedAverage,
} from '@/lib/schoolwork'

interface Line {
  score: number | null; absent: boolean; comment: string | null
  title: string; date: string; semester: 1 | 2; coef: number; max: number; course: string
}

export default function ParentGrades({ studentId, lang = 'fr' }: { studentId: string; lang?: Lang }) {
  const t = T[lang]
  const today = localDate()
  const year  = schoolYearOf(today)
  const [lines, setLines]       = useState<Line[]>([])
  const [loading, setLoading]   = useState(true)
  const [semester, setSemester] = useState<1 | 2>(semesterOf(today))
  const [openCourse, setOpenCourse] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      // Only published tests are returned (database rule)
      const { data } = await createClient().from('grades')
        .select('score, absent, comment, evaluations!inner(title, eval_date, semester, coefficient, max_score, school_year, published, courses(name))')
        .eq('student_id', studentId)
        .eq('evaluations.school_year', year)
        .eq('evaluations.published', true)
      if (cancelled) return
      setLines(((data ?? []) as any[]).map(g => ({
        score: g.score === null ? null : Number(g.score), absent: g.absent, comment: g.comment,
        title: g.evaluations.title, date: g.evaluations.eval_date, semester: g.evaluations.semester,
        coef: Number(g.evaluations.coefficient), max: Number(g.evaluations.max_score),
        course: g.evaluations.courses?.name ?? '—',
      })))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [studentId, year])

  const bySubject = useMemo(() => {
    const m = new Map<string, Line[]>()
    for (const l of lines.filter(l => l.semester === semester)) {
      if (!m.has(l.course)) m.set(l.course, [])
      m.get(l.course)!.push(l)
    }
    return Array.from(m.entries())
      .map(([course, ls]) => ({
        course, lines: ls.sort((a, b) => b.date.localeCompare(a.date)),
        avg: weightedAverage(ls.map(l => ({ score: l.score, absent: l.absent, max: l.max, coef: l.coef }))),
      }))
      .sort((a, b) => a.course.localeCompare(b.course))
  }, [lines, semester])

  // Overall = plain mean of the subject averages (subject coefficients are not set in the app)
  const general = useMemo(() => {
    const avgs = bySubject.map(s => s.avg).filter((a): a is number => a !== null)
    return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null
  }, [bySubject])

  if (!loading && lines.length === 0) return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-6 text-center" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <p className="font-semibold text-white text-sm mb-1">📝 {t.yourChildGrades}</p>
      <p className="text-slate-400 text-sm">{t.noGrades}</p>
      <p className="text-slate-600 text-xs mt-1">{t.noGradesHint}</p>
    </div>
  )

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white text-sm">📝 {t.yourChildGrades}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{t.schoolYear} <span dir="ltr">{year}</span></p>
        </div>
        <div className="flex bg-slate-800 rounded-lg p-0.5 text-xs">
          {([1, 2] as const).map(s => (
            <button key={s} onClick={() => setSemester(s)}
              className={`px-3 py-1 rounded-md ${semester === s ? 'bg-blue-600 text-white' : 'text-slate-400'}`}>S{s}</button>
          ))}
        </div>
      </div>

      {loading ? <div className="p-5"><div className="animate-pulse bg-slate-800 rounded-xl h-20" /></div> : (
        <>
          <div className="px-5 py-4 flex items-center justify-between bg-gradient-to-r from-blue-600/15 to-transparent">
            <p className="text-sm text-slate-300">{t.generalAvg}</p>
            <p className={`text-2xl font-bold ${gradeColor(general)}`}>{fmt20(general)}<span className="text-sm text-slate-500">/20</span></p>
          </div>
          {bySubject.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-slate-500">{t.noGrades}</p>
          ) : (
            <div className="divide-y divide-slate-800">
              {bySubject.map(s => (
                <div key={s.course}>
                  <button onClick={() => setOpenCourse(c => c === s.course ? null : s.course)}
                    className="w-full px-5 py-3 flex items-center justify-between text-start hover:bg-slate-800/40">
                    <div>
                      <p className="text-sm font-medium text-white">{s.course}</p>
                      <p className="text-xs text-slate-500">{s.lines.length} {t.evaluations}</p>
                    </div>
                    <p className={`text-base font-bold ${gradeColor(s.avg)}`}>{fmt20(s.avg)}</p>
                  </button>
                  {openCourse === s.course && (
                    <div className="px-5 pb-3 space-y-2">
                      {s.lines.map((l, i) => (
                        <div key={i} className="bg-slate-800/50 rounded-lg px-3 py-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm text-white truncate">{l.title}</p>
                              <p className="text-[11px] text-slate-500">{fmtDate(l.date, lang)} · {t.coefShort} {l.coef}</p>
                            </div>
                            {l.absent
                              ? <span className="text-xs font-semibold px-2 py-0.5 rounded bg-red-500/15 text-red-400">{t.absent}</span>
                              : <p className={`text-sm font-bold ${gradeColor(l.score === null ? null : on20(l.score, l.max))}`}>
                                  {l.score === null ? '—' : `${l.score}/${l.max}`}
                                </p>}
                          </div>
                          {l.comment && <p className="text-xs text-slate-400 mt-1 italic">« {l.comment} »</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
