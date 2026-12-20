'use client'
// components/schoolwork/TeacherGrades.tsx — teacher: create tests, enter grades, publish to parents

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { localDate } from '@/lib/utils'
import type { TeacherPlanningFull } from '@/types'
import {
  type Lang, type Evaluation, T, EVALUATION_COLUMNS,
  fmtDate, fmt20, gradeColor, on20, schoolYearOf, semesterOf,
} from '@/lib/schoolwork'

interface Props { slots: TeacherPlanningFull[]; teacherId: string; schoolId: string; lang: Lang }
interface ClassOption { key: string; group_id: string; course_id: string; label: string }
interface Row { student_id: string; name: string; score: string; absent: boolean; comment: string }

export default function TeacherGrades({ slots, teacherId, schoolId, lang }: Props) {
  const t = T[lang]
  const today = localDate()
  const year  = schoolYearOf(today)

  const classes: ClassOption[] = useMemo(() => {
    const m = new Map<string, ClassOption>()
    for (const s of slots) {
      const key = `${s.group_id}|${s.course_id}`
      if (!m.has(key)) m.set(key, { key, group_id: s.group_id, course_id: s.course_id,
        label: `\u2068${s.groups?.name ?? '—'}\u2069 · \u2068${s.courses?.name ?? '—'}\u2069` })
    }
    return Array.from(m.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [slots])

  const [tests, setTests]     = useState<(Evaluation & { filled: number })[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ classKey: '', title: '', eval_date: today, coefficient: '1', max_score: '20' })
  const [open, setOpen]   = useState<Evaluation | null>(null)
  const [rows, setRows]   = useState<Row[]>([])
  const [busy, setBusy]   = useState(false)
  const [msg, setMsg]     = useState<{ ok: boolean; text: string } | null>(null)
  const [ask, setAsk]     = useState<'publish' | 'delete' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await createClient().from('evaluations')
      .select(`${EVALUATION_COLUMNS}, groups(name), courses(name), grades(score)`)
      .eq('teacher_id', teacherId).eq('school_year', year)
      .order('eval_date', { ascending: false })
    setTests(((data ?? []) as any[]).map(e => ({
      ...e, coefficient: Number(e.coefficient), max_score: Number(e.max_score),
      filled: (e.grades ?? []).filter((g: any) => g.score !== null).length,
    })))
    setLoading(false)
  }, [teacherId, year])

  useEffect(() => { load() }, [load])

  // ── Create a test ──
  const create = async () => {
    const cls = classes.find(c => c.key === form.classKey)
    const coef = Number(form.coefficient.replace(',', '.')), max = Number(form.max_score.replace(',', '.'))
    if (!cls || !form.title.trim() || !form.eval_date || !(coef > 0 && coef <= 20) || !(max > 0 && max <= 100)) return
    setBusy(true)
    const { data, error } = await createClient().from('evaluations').insert({
      school_id: schoolId, group_id: cls.group_id, course_id: cls.course_id, teacher_id: teacherId,
      title: form.title.trim().slice(0, 120), eval_date: form.eval_date,
      school_year: schoolYearOf(form.eval_date), semester: semesterOf(form.eval_date),
      coefficient: coef, max_score: max,
    }).select(`${EVALUATION_COLUMNS}, groups(name), courses(name)`).single()
    setBusy(false)
    if (error || !data) { setMsg({ ok: false, text: t.error }); return }
    setCreating(false)
    await load()
    openTest({ ...(data as any), coefficient: coef, max_score: max })
  }

  // ── Grade grid ──
  const openTest = async (e: Evaluation) => {
    setOpen(e); setMsg(null); setRows([])
    const supabase = createClient()
    const [{ data: studs }, { data: grades }] = await Promise.all([
      supabase.from('students').select('id, name').eq('group_id', e.group_id).is('archived_at', null).order('name'),
      supabase.from('grades').select('student_id, score, absent, comment').eq('evaluation_id', e.id),
    ])
    const byId = new Map((grades ?? []).map((g: any) => [g.student_id, g]))
    setRows((studs ?? []).map((s: any) => {
      const g: any = byId.get(s.id)
      return { student_id: s.id, name: s.name,
        score: g?.score !== null && g?.score !== undefined ? String(Number(g.score)) : '',
        absent: !!g?.absent, comment: g?.comment ?? '' }
    }))
  }

  const parse = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))
  const invalid = (r: Row) => {
    const n = parse(r.score)
    return n !== null && (Number.isNaN(n) || n < 0 || n > (open?.max_score ?? 20))
  }
  const hasInvalid = rows.some(invalid)

  const stats = useMemo(() => {
    const vals = rows.filter(r => !r.absent).map(r => parse(r.score)).filter((n): n is number => n !== null && !Number.isNaN(n))
      .map(n => on20(n, open?.max_score ?? 20))
    if (vals.length === 0) return null
    return { avg: vals.reduce((a, b) => a + b, 0) / vals.length, min: Math.min(...vals), max: Math.max(...vals), n: vals.length }
  }, [rows, open])

  const saveGrades = async (publish?: boolean) => {
    if (!open || hasInvalid) return
    setBusy(true); setMsg(null)
    const supabase = createClient()
    const payload = rows.map(r => ({
      evaluation_id: open.id, student_id: r.student_id,
      score: r.absent ? null : parse(r.score), absent: r.absent,
      comment: r.comment.trim().slice(0, 500) || null, updated_at: new Date().toISOString(),
    }))
    const { error } = payload.length
      ? await supabase.from('grades').upsert(payload, { onConflict: 'evaluation_id,student_id' })
      : { error: null }
    let pubError = null
    if (!error && publish !== undefined) {
      const res = await supabase.from('evaluations')
        .update({ published: publish, published_at: publish ? new Date().toISOString() : null }).eq('id', open.id)
      pubError = res.error
      if (!pubError) setOpen({ ...open, published: publish })
    }
    setBusy(false)
    setMsg(error || pubError ? { ok: false, text: t.error } : { ok: true, text: t.savedOk })
    load()
  }

  const removeTest = async (e: Evaluation) => {
    setAsk(null)
    const { error } = await createClient().from('evaluations').delete().eq('id', e.id)
    if (!error) { setOpen(null); load() }
  }

  if (classes.length === 0) return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl py-14 text-center text-slate-400">{t.noClasses}</div>
  )

  const inputCls = 'mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'

  // ── Grade entry view ──
  if (open) return (
    <div className="space-y-3" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <button onClick={() => { setOpen(null); load() }} className="text-sm text-slate-400 hover:text-white">← {t.back}</button>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-blue-300"><bdi>{open.groups?.name}</bdi> · <bdi>{open.courses?.name}</bdi></p>
            <h3 className="text-lg font-bold text-white">{open.title}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {fmtDate(open.eval_date, lang)} · {open.semester === 1 ? t.s1 : t.s2} · {t.coefShort} {open.coefficient} · /{open.max_score}
            </p>
          </div>
          <span className={`text-xs font-semibold px-2 py-1 rounded-lg ${open.published ? 'bg-green-500/15 text-green-400' : 'bg-slate-800 text-slate-400'}`}>
            {open.published ? t.published : t.draft}
          </span>
        </div>
        {stats && (
          <div className="grid grid-cols-3 gap-2 mt-3 text-center">
            {[[t.classAvg, stats.avg], [t.min, stats.min], [t.max, stats.max]].map(([l, v]) => (
              <div key={l as string} className="bg-slate-800/60 rounded-lg py-2">
                <p className={`text-base font-bold ${gradeColor(v as number)}`}>{fmt20(v as number)}<span className="text-xs text-slate-500">/20</span></p>
                <p className="text-[11px] text-slate-500">{l}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl divide-y divide-slate-800 overflow-hidden">
        {rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">…</p>}
        {rows.map((r, i) => (
          <div key={r.student_id} className="px-4 py-2.5">
            <div className="flex items-center gap-3">
              <p className="flex-1 text-sm text-white truncate">{r.name}</p>
              <input inputMode="decimal" value={r.absent ? '' : r.score} disabled={r.absent} placeholder="—"
                onChange={e => setRows(prev => prev.map((x, j) => j === i ? { ...x, score: e.target.value } : x))}
                className={`w-20 text-center bg-slate-800 border rounded-lg px-2 py-1.5 text-sm text-white disabled:opacity-40
                  ${invalid(r) ? 'border-red-500' : 'border-slate-700'}`} />
              <label className="flex items-center gap-1 text-xs text-slate-400 shrink-0">
                <input type="checkbox" checked={r.absent}
                  onChange={e => setRows(prev => prev.map((x, j) => j === i ? { ...x, absent: e.target.checked } : x))} />
                {t.absent}
              </label>
            </div>
            <input value={r.comment} maxLength={500} placeholder={t.comment}
              onChange={e => setRows(prev => prev.map((x, j) => j === i ? { ...x, comment: e.target.value } : x))}
              className="mt-1.5 w-full bg-transparent border-b border-slate-800 focus:border-slate-600 text-xs text-slate-300 placeholder:text-slate-600 outline-none py-1" />
          </div>
        ))}
      </div>

      {hasInvalid && <p className="text-xs text-red-400">{t.invalidScore} (0 – {open.max_score})</p>}
      {msg && <p className={`text-xs ${msg.ok ? 'text-green-400' : 'text-red-400'}`}>{msg.text}</p>}
      <div className="flex flex-col sm:flex-row gap-2">
        <button onClick={() => saveGrades()} disabled={busy || hasInvalid}
          className="flex-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
          {busy ? t.saving : t.save}
        </button>
        {open.published ? (
          <button onClick={() => saveGrades(false)} disabled={busy}
            className="flex-1 bg-slate-800 hover:bg-slate-700 text-amber-400 text-sm font-semibold py-2.5 rounded-xl">{t.unpublish}</button>
        ) : (
          <button onClick={() => setAsk('publish')} disabled={busy || hasInvalid}
            className="flex-1 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">{t.publish}</button>
        )}
      </div>
      <button onClick={() => setAsk('delete')} className="text-xs text-red-400/80 hover:text-red-400">{t.delete}</button>

      <ConfirmDialog open={ask === 'publish'} tone="success" title={t.publish} message={t.confirmPublish}
        confirmLabel={t.publish} cancelLabel={t.cancel} loading={busy}
        onConfirm={() => { setAsk(null); saveGrades(true) }} onCancel={() => setAsk(null)} />
      <ConfirmDialog open={ask === 'delete'} title={t.delete} message={t.confirmDeleteTest}
        confirmLabel={t.delete} cancelLabel={t.cancel}
        onConfirm={() => removeTest(open)} onCancel={() => setAsk(null)} />
    </div>
  )

  // ── List of tests ──
  return (
    <div className="space-y-3" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <button onClick={() => { setForm({ classKey: classes[0].key, title: '', eval_date: today, coefficient: '1', max_score: '20' }); setCreating(true) }}
        className="w-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold py-3 rounded-xl transition">
        + {t.newTest}
      </button>
      <p className="text-xs text-slate-500">{t.schoolYear} <span dir="ltr">{year}</span></p>

      {loading ? <div className="animate-pulse bg-slate-900 rounded-xl h-24" />
      : tests.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 text-center">
          <p className="text-slate-400 font-medium">{t.noTests}</p>
          <p className="text-slate-600 text-sm mt-1">{t.noTestsHint}</p>
        </div>
      ) : tests.map(e => (
        <button key={e.id} onClick={() => openTest(e)}
          className="w-full text-start bg-slate-900 border border-slate-800 hover:border-slate-600 rounded-xl px-4 py-3 transition">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-blue-300"><bdi>{e.groups?.name}</bdi> · <bdi>{e.courses?.name}</bdi></p>
              <p className="text-sm font-semibold text-white truncate">{e.title}</p>
              <p className="text-xs text-slate-500">{fmtDate(e.eval_date, lang)} · {e.semester === 1 ? 'S1' : 'S2'} · {e.filled} {t.entered}</p>
            </div>
            <span className={`shrink-0 text-xs font-semibold px-2 py-1 rounded-lg ${e.published ? 'bg-green-500/15 text-green-400' : 'bg-slate-800 text-slate-400'}`}>
              {e.published ? t.published : t.draft}
            </span>
          </div>
        </button>
      ))}

      {creating && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !busy && setCreating(false)}>
          <div className="w-full sm:max-w-lg bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-3"
            onClick={ev => ev.stopPropagation()} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <h3 className="text-base font-bold text-white">{t.newTest}</h3>
            <label className="block text-xs text-slate-400">{t.klass}
              <select value={form.classKey} onChange={e => setForm(f => ({ ...f, classKey: e.target.value }))} className={inputCls}>
                {classes.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-xs text-slate-400">{t.testTitle}
              <input value={form.title} maxLength={120} placeholder={t.testTitlePh}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className={inputCls} />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="block text-xs text-slate-400 col-span-3 sm:col-span-1">{t.date}
                <input type="date" value={form.eval_date} onChange={e => setForm(f => ({ ...f, eval_date: e.target.value }))} className={inputCls} />
              </label>
              <label className="block text-xs text-slate-400">{t.coefficient}
                <input inputMode="decimal" value={form.coefficient} onChange={e => setForm(f => ({ ...f, coefficient: e.target.value }))} className={inputCls} />
              </label>
              <label className="block text-xs text-slate-400">{t.outOf}
                <input inputMode="decimal" value={form.max_score} onChange={e => setForm(f => ({ ...f, max_score: e.target.value }))} className={inputCls} />
              </label>
            </div>
            {form.eval_date && <p className="text-[11px] text-slate-500">{semesterOf(form.eval_date) === 1 ? t.s1 : t.s2} · {schoolYearOf(form.eval_date)}</p>}
            {msg && !msg.ok && <p className="text-xs text-red-400">{msg.text}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={create} disabled={busy || !form.title.trim() || !form.eval_date}
                className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
                {busy ? t.saving : t.save}
              </button>
              <button onClick={() => setCreating(false)} disabled={busy} className="px-4 text-sm text-slate-400 hover:text-white">{t.cancel}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
