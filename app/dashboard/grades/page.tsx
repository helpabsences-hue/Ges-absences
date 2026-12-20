'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/grades/page.tsx — director: averages per class / student / subject (Growth & Premium)

import { useCallback, useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { localDate } from '@/lib/utils'
import {
  type Lang, T, EVALUATION_COLUMNS, UPGRADE_WHATSAPP,
  canUseGrades, fmtDate, fmt20, gradeColor, schoolYearOf, semesterOf, weightedAverage,
} from '@/lib/schoolwork'

interface Ev {
  id: string; title: string; eval_date: string; semester: 1 | 2; coefficient: number; max_score: number
  published: boolean; course: string
  grades: { student_id: string; score: number | null; absent: boolean }[]
}

export default function GradesAdminPage() {
  const { profile }  = useAuthStore()
  const { language } = useSettingsStore()
  const lang  = (language || 'fr') as Lang
  const t     = T[lang]
  const isRtl = lang === 'ar'
  const today = localDate()
  const year  = schoolYearOf(today)
  const schoolId = profile?.school_id
  const allowed  = canUseGrades(profile?.schools as any)

  const [groups, setGroups]     = useState<{ id: string; name: string }[]>([])
  const [group, setGroup]       = useState('')
  const [semester, setSemester] = useState<1 | 2>(semesterOf(today))
  const [students, setStudents] = useState<{ id: string; name: string }[]>([])
  const [evs, setEvs]           = useState<Ev[]>([])
  const [loading, setLoading]   = useState(false)

  useEffect(() => {
    if (!schoolId || !allowed) return
    createClient().from('groups').select('id, name').eq('school_id', schoolId).order('name')
      .then(({ data }) => { setGroups(data ?? []); if (data?.[0]) setGroup(g => g || data[0].id) })
  }, [schoolId, allowed])

  const load = useCallback(async () => {
    if (!group) return
    setLoading(true)
    const supabase = createClient()
    const [{ data: s }, { data: e }] = await Promise.all([
      supabase.from('students').select('id, name').eq('group_id', group).is('archived_at', null).order('name'),
      supabase.from('evaluations')
        .select(`${EVALUATION_COLUMNS}, courses(name), grades(student_id, score, absent)`)
        .eq('group_id', group).eq('school_year', year).eq('semester', semester)
        .order('eval_date', { ascending: false }),
    ])
    setStudents(s ?? [])
    setEvs(((e ?? []) as any[]).map(x => ({
      id: x.id, title: x.title, eval_date: x.eval_date, semester: x.semester,
      coefficient: Number(x.coefficient), max_score: Number(x.max_score), published: x.published,
      course: x.courses?.name ?? '—',
      grades: (x.grades ?? []).map((g: any) => ({ student_id: g.student_id, score: g.score === null ? null : Number(g.score), absent: g.absent })),
    })))
    setLoading(false)
  }, [group, year, semester])

  useEffect(() => { load() }, [load])

  const courses = useMemo(() => Array.from(new Set(evs.map(e => e.course))).sort(), [evs])

  // matrix[studentId][course] = weighted average /20
  const matrix = useMemo(() => {
    const m: Record<string, Record<string, number | null>> = {}
    for (const st of students) {
      m[st.id] = {}
      for (const c of courses) {
        const items = evs.filter(e => e.course === c).map(e => {
          const g = e.grades.find(x => x.student_id === st.id)
          return { score: g?.score ?? null, absent: g?.absent, max: e.max_score, coef: e.coefficient }
        })
        m[st.id][c] = weightedAverage(items)
      }
    }
    return m
  }, [students, courses, evs])

  const general = (sid: string) => {
    const v = courses.map(c => matrix[sid]?.[c]).filter((x): x is number => x !== null && x !== undefined)
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  const courseAvg = (c: string) => {
    const v = students.map(s => matrix[s.id]?.[c]).filter((x): x is number => x !== null && x !== undefined)
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  const evAvg = (e: Ev) => weightedAverage(e.grades.map(g => ({ ...g, max: e.max_score, coef: 1 })))

  const exportExcel = () => {
    const gName = groups.find(g => g.id === group)?.name ?? ''
    const r2 = (n: number | null | undefined) => (n === null || n === undefined ? '' : Math.round(n * 100) / 100)
    const rows = [
      [`${profile?.schools?.name ?? ''} — ${gName} — S${semester} — ${year}`], [],
      [t.student, ...courses, t.generalAvg],
      ...students.map(s => [s.name, ...courses.map(c => r2(matrix[s.id]?.[c])), r2(general(s.id))]),
      [t.classAvg, ...courses.map(c => r2(courseAvg(c)))],
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), `${gName}-S${semester}`.slice(0, 31))
    XLSX.writeFile(wb, `Notes_${gName}_S${semester}_${year}.xlsx`.replace(/[^\w.\-]+/g, '_'))
  }

  if (!profile) return null

  if (!allowed) return (
    <div className="max-w-2xl mx-auto mt-6" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="bg-gradient-to-br from-purple-600/20 to-blue-600/10 border border-purple-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <p className="text-4xl">📝</p>
        <h2 className="text-xl font-bold text-white">{t.lockedTitle}</h2>
        <p className="text-slate-300 text-sm leading-relaxed">{t.lockedText}</p>
        <a href={UPGRADE_WHATSAPP} target="_blank" rel="noopener"
          className="inline-block bg-purple-600 hover:bg-purple-500 text-white font-semibold text-sm px-6 py-3 rounded-xl">{t.lockedCta}</a>
      </div>
    </div>
  )

  const sel = 'bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500'
  const stickySide = isRtl ? 'right-0' : 'left-0'

  return (
    <div className="max-w-6xl mx-auto space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-white">{t.grades}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.schoolYear} <span dir="ltr">{year}</span></p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={group} onChange={e => setGroup(e.target.value)} className={sel}>
            {groups.length === 0 && <option value="">{t.chooseGroup}</option>}
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select value={semester} onChange={e => setSemester(Number(e.target.value) as 1 | 2)} className={sel}>
            <option value={1}>{t.s1}</option><option value={2}>{t.s2}</option>
          </select>
          <button onClick={exportExcel} disabled={loading || students.length === 0 || courses.length === 0}
            className="bg-green-700/20 hover:bg-green-700/30 border border-green-600/30 text-green-400 text-sm font-medium px-3 py-2 rounded-xl disabled:opacity-50">
            {t.exportExcel}
          </button>
        </div>
      </div>

      {loading ? <div className="animate-pulse bg-slate-900 rounded-2xl h-40" />
      : evs.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl py-14 text-center">
          <p className="text-slate-400">{t.noTests}</p>
        </div>
      ) : (
        <>
          {/* Averages: students × subjects */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">{t.subjectsAvg}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className={`sticky ${stickySide} bg-slate-900 px-4 py-2 text-start font-medium`}>{t.student}</th>
                    {courses.map(c => <th key={c} className="px-3 py-2 font-medium whitespace-nowrap">{c}</th>)}
                    <th className="px-3 py-2 font-semibold text-white whitespace-nowrap">{t.generalAvg}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {students.map(s => {
                    const g = general(s.id)
                    return (
                      <tr key={s.id}>
                        <td className={`sticky ${stickySide} bg-slate-900 px-4 py-2 text-white whitespace-nowrap`}>{s.name}</td>
                        {courses.map(c => {
                          const v = matrix[s.id]?.[c] ?? null
                          return <td key={c} className={`px-3 py-2 text-center ${gradeColor(v)}`}>{fmt20(v)}</td>
                        })}
                        <td className={`px-3 py-2 text-center font-bold ${gradeColor(g)}`}>{fmt20(g)}</td>
                      </tr>
                    )
                  })}
                  <tr className="bg-slate-800/40">
                    <td className={`sticky ${stickySide} bg-slate-800 px-4 py-2 text-slate-300 font-medium`}>{t.classAvg}</td>
                    {courses.map(c => <td key={c} className={`px-3 py-2 text-center font-semibold ${gradeColor(courseAvg(c))}`}>{fmt20(courseAvg(c))}</td>)}
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Tests of the semester */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 text-sm font-semibold text-white">{t.tests} ({evs.length})</div>
            <div className="divide-y divide-slate-800">
              {evs.map(e => {
                const a = evAvg(e)
                return (
                  <div key={e.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-white truncate"><bdi className="text-blue-300">{e.course}</bdi> · <bdi>{e.title}</bdi></p>
                      <p className="text-xs text-slate-500">{fmtDate(e.eval_date, lang)} · {t.coefShort} {e.coefficient} · /{e.max_score} · {e.grades.filter(g => g.score !== null).length} {t.entered}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-sm font-bold ${gradeColor(a)}`}>{fmt20(a)}</span>
                      <span className={`text-xs font-semibold px-2 py-1 rounded-lg ${e.published ? 'bg-green-500/15 text-green-400' : 'bg-slate-800 text-slate-400'}`}>
                        {e.published ? t.published : t.draft}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
