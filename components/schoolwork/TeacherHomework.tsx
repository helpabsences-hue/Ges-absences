'use client'
// components/schoolwork/TeacherHomework.tsx — teacher: post / edit / delete homework for their classes

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { localDate } from '@/lib/utils'
import type { TeacherPlanningFull } from '@/types'
import {
  type Lang, type Homework, T, HOMEWORK_COLUMNS, ACCEPTED_FILES,
  addDays, fmtDate, uploadAttachment, removeAttachment, openAttachment,
} from '@/lib/schoolwork'

interface Props { slots: TeacherPlanningFull[]; teacherId: string; schoolId: string; lang: Lang }

interface ClassOption { key: string; group_id: string; course_id: string; label: string }

const EMPTY = { classKey: '', title: '', description: '', due_date: '', file: null as File | null }

export default function TeacherHomework({ slots, teacherId, schoolId, lang }: Props) {
  const t = T[lang]
  const today = localDate()

  // The teacher's classes = distinct (group, subject) pairs of the timetable
  const classes: ClassOption[] = useMemo(() => {
    const m = new Map<string, ClassOption>()
    for (const s of slots) {
      const key = `${s.group_id}|${s.course_id}`
      if (!m.has(key)) m.set(key, { key, group_id: s.group_id, course_id: s.course_id,
        label: `\u2068${s.groups?.name ?? '—'}\u2069 · \u2068${s.courses?.name ?? '—'}\u2069` })
    }
    return Array.from(m.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [slots])

  const [items, setItems]     = useState<Homework[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Homework | 'new' | null>(null)
  const [form, setForm]       = useState(EMPTY)
  const [busy, setBusy]       = useState(false)
  const [err, setErr]         = useState('')
  const [showPast, setShowPast] = useState(false)
  const [toDelete, setToDelete] = useState<Homework | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data } = await createClient().from('homework')
      .select(`${HOMEWORK_COLUMNS}, groups(name), courses(name)`)
      .eq('teacher_id', teacherId)
      .gte('due_date', addDays(today, -60))
      .order('due_date', { ascending: true })
    setItems((data ?? []) as unknown as Homework[])
    setLoading(false)
  }, [teacherId, today])

  useEffect(() => { load() }, [load])

  const openNew = () => {
    setForm({ ...EMPTY, classKey: classes[0]?.key ?? '', due_date: addDays(today, 1) })
    setErr(''); setEditing('new')
  }
  const openEdit = (h: Homework) => {
    setForm({ classKey: `${h.group_id}|${h.course_id}`, title: h.title, description: h.description ?? '',
      due_date: h.due_date, file: null })
    setErr(''); setEditing(h)
  }

  const save = async () => {
    const cls = classes.find(c => c.key === form.classKey)
    if (!cls || !form.title.trim() || !form.due_date) return
    setBusy(true); setErr('')
    const supabase = createClient()
    let uploaded: { path: string; name: string } | null = null
    try {
      if (form.file) uploaded = await uploadAttachment(schoolId, form.file)
      const row: Record<string, unknown> = {
        group_id: cls.group_id, course_id: cls.course_id,
        title: form.title.trim().slice(0, 200),
        description: form.description.trim().slice(0, 4000) || null,
        due_date: form.due_date,
      }
      if (uploaded) { row.attachment_path = uploaded.path; row.attachment_name = uploaded.name }

      if (editing === 'new') {
        const { error } = await supabase.from('homework')
          .insert({ ...row, school_id: schoolId, teacher_id: teacherId })
        if (error) throw error
      } else if (editing) {
        const { error } = await supabase.from('homework')
          .update({ ...row, updated_at: new Date().toISOString() }).eq('id', editing.id)
        if (error) throw error
        if (uploaded && editing.attachment_path) await removeAttachment(editing.attachment_path)
      }
      setEditing(null)
      await load()
    } catch (e: any) {
      if (uploaded) await removeAttachment(uploaded.path)   // don't leave an orphan file
      setErr(e?.message === 'size' ? t.fileTooBig : t.error)
    }
    setBusy(false)
  }

  const remove = async (h: Homework) => {
    const { error } = await createClient().from('homework').delete().eq('id', h.id)
    if (!error) { await removeAttachment(h.attachment_path); setItems(prev => prev.filter(x => x.id !== h.id)) }
    setToDelete(null)
  }

  const upcoming = items.filter(h => h.due_date >= today)
  const past     = items.filter(h => h.due_date < today).reverse()
  const dueLabel = (d: string) => d === today ? t.today : d === addDays(today, 1) ? t.tomorrow : fmtDate(d, lang)

  if (classes.length === 0) return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl py-14 text-center text-slate-400">{t.noClasses}</div>
  )

  const card = (h: Homework) => (
    <div key={h.id} className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-blue-300 font-medium"><bdi>{h.groups?.name}</bdi> · <bdi>{h.courses?.name}</bdi></p>
          <p className="text-sm font-semibold text-white mt-0.5 break-words">{h.title}</p>
          {h.description && <p className="text-xs text-slate-400 mt-1 whitespace-pre-line break-words">{h.description}</p>}
          {h.attachment_path && (
            <button onClick={() => openAttachment(h.attachment_path!)}
              className="mt-2 inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300">
              📎 <span className="underline break-all">{h.attachment_name ?? t.open}</span>
            </button>
          )}
        </div>
        <span className={`shrink-0 text-xs font-semibold px-2 py-1 rounded-lg ${
          h.due_date === today ? 'bg-amber-500/15 text-amber-400'
          : h.due_date < today ? 'bg-slate-800 text-slate-500' : 'bg-blue-500/15 text-blue-300'}`}>
          {dueLabel(h.due_date)}
        </span>
      </div>
      <div className="flex gap-3 mt-2 text-xs">
        <button onClick={() => openEdit(h)} className="text-slate-400 hover:text-white">{t.edit}</button>
        <button onClick={() => setToDelete(h)} className="text-red-400/80 hover:text-red-400">{t.delete}</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-3" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <button onClick={openNew}
        className="w-full bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold py-3 rounded-xl transition">
        + {t.newHomework}
      </button>

      {loading ? (
        <div className="animate-pulse bg-slate-900 rounded-xl h-24" />
      ) : upcoming.length === 0 && past.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl py-12 text-center">
          <p className="text-slate-400 font-medium">{t.noHomework}</p>
        </div>
      ) : (
        <>
          {upcoming.length > 0 && <p className="text-xs uppercase tracking-wide text-slate-500 pt-1">{t.upcoming}</p>}
          {upcoming.map(card)}
          {past.length > 0 && (
            <button onClick={() => setShowPast(v => !v)} className="text-xs uppercase tracking-wide text-slate-500 hover:text-slate-300 pt-2">
              {t.past} ({past.length}) {showPast ? '▲' : '▼'}
            </button>
          )}
          {showPast && past.map(card)}
        </>
      )}

      <ConfirmDialog open={!!toDelete} title={t.confirmDelete} message={toDelete?.title ?? ''}
        confirmLabel={t.delete} cancelLabel={t.cancel}
        onConfirm={() => toDelete && remove(toDelete)} onCancel={() => setToDelete(null)} />

      {/* ── Form ── */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !busy && setEditing(null)}>
          <div className="w-full sm:max-w-lg bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto"
            onClick={e => e.stopPropagation()} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <h3 className="text-base font-bold text-white">{editing === 'new' ? t.newHomework : t.editHomework}</h3>

            <label className="block text-xs text-slate-400">{t.klass}
              <select value={form.classKey} onChange={e => setForm(f => ({ ...f, classKey: e.target.value }))}
                className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white">
                {classes.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-xs text-slate-400">{t.title}
              <input value={form.title} maxLength={200} placeholder={t.titlePh}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-500" />
            </label>
            <label className="block text-xs text-slate-400">{t.instructions}
              <textarea value={form.description} maxLength={4000} rows={4}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white" />
            </label>
            <label className="block text-xs text-slate-400">{t.dueDate}
              <input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))}
                className="mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white" />
            </label>
            <label className="block text-xs text-slate-400">{t.attachment}
              <input type="file" accept={ACCEPTED_FILES}
                onChange={e => setForm(f => ({ ...f, file: e.target.files?.[0] ?? null }))}
                className="mt-1 w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white" />
              <span className="text-[11px] text-slate-500">
                {editing !== 'new' && editing.attachment_name && !form.file ? `📎 ${editing.attachment_name} · ` : ''}{t.attachHint}
              </span>
            </label>

            {err && <p className="text-xs text-red-400">{err}</p>}
            <div className="flex gap-2 pt-1">
              <button onClick={save} disabled={busy || !form.title.trim() || !form.due_date}
                className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
                {busy ? t.saving : t.save}
              </button>
              <button onClick={() => setEditing(null)} disabled={busy}
                className="px-4 text-sm text-slate-400 hover:text-white">{t.cancel}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
