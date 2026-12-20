'use client'
// components/timetable/SlotDialog.tsx — add / edit one session of the timetable

import { useEffect, useState } from 'react'
import type { AddPlanningPayload, Day, TeacherPlanningFull } from '@/types'
import { usePlanningStore, findConflicts } from '@/stores/usePlanningStore'
import { type Lang, DAYS, DAY_LABEL, hhmm, fromMin, toMin } from '@/lib/timetable'

export const SLOT_T: Record<Lang, Record<string, string>> = {
  fr: { newSlot: 'Nouvelle séance', editSlot: 'Modifier la séance', klass: 'Classe', subject: 'Matière', teacher: 'Enseignant',
        room: 'Salle', noRoom: 'Sans salle', day: 'Jour', start: 'Début', end: 'Fin', date: 'Date précise (facultatif)',
        dateHint: 'Vide = chaque semaine', choose: 'Choisir…', save: 'Enregistrer', cancel: 'Annuler', remove: 'Retirer du planning',
        removeHint: 'La séance est archivée : les absences déjà prises restent dans l’historique.', saving: 'Enregistrement…',
        errFields: 'Classe, matière, enseignant et horaires sont obligatoires.', errTime: 'L’heure de fin doit être après le début.',
        cTeacher: 'Enseignant déjà occupé', cRoom: 'Salle déjà occupée', cGroup: 'Classe déjà en cours', confirmRemove: 'Retirer',
        historyNote: 'Si des absences ont déjà été prises sur cette séance, la modification crée une nouvelle version et garde l’ancienne dans l’historique.' },
  en: { newSlot: 'New session', editSlot: 'Edit session', klass: 'Class', subject: 'Subject', teacher: 'Teacher',
        room: 'Room', noRoom: 'No room', day: 'Day', start: 'Start', end: 'End', date: 'Specific date (optional)',
        dateHint: 'Empty = every week', choose: 'Choose…', save: 'Save', cancel: 'Cancel', remove: 'Remove from timetable',
        removeHint: 'The session is archived: attendance already taken stays in the history.', saving: 'Saving…',
        errFields: 'Class, subject, teacher and times are required.', errTime: 'End time must be after start time.',
        cTeacher: 'Teacher already busy', cRoom: 'Room already taken', cGroup: 'Class already has a session', confirmRemove: 'Remove',
        historyNote: 'If attendance was already taken in this session, editing creates a new version and keeps the old one in the history.' },
  ar: { newSlot: 'حصة جديدة', editSlot: 'تعديل الحصة', klass: 'القسم', subject: 'المادة', teacher: 'الأستاذ',
        room: 'القاعة', noRoom: 'بدون قاعة', day: 'اليوم', start: 'البداية', end: 'النهاية', date: 'تاريخ محدد (اختياري)',
        dateHint: 'فارغ = كل أسبوع', choose: 'اختر…', save: 'حفظ', cancel: 'إلغاء', remove: 'إزالة من الجدول',
        removeHint: 'تتم أرشفة الحصة: الغيابات المسجلة تبقى في السجل.', saving: 'جارٍ الحفظ…',
        errFields: 'القسم والمادة والأستاذ والتوقيت إلزامية.', errTime: 'يجب أن تكون النهاية بعد البداية.',
        cTeacher: 'الأستاذ مشغول', cRoom: 'القاعة محجوزة', cGroup: 'القسم لديه حصة', confirmRemove: 'إزالة',
        historyNote: 'إذا سُجّل الغياب في هذه الحصة من قبل، فإن التعديل ينشئ نسخة جديدة ويحتفظ بالقديمة في السجل.' },
}

export interface SlotDraft extends AddPlanningPayload { id?: string }

export default function SlotDialog({ draft, lang, onClose }: { draft: SlotDraft; lang: Lang; onClose: () => void }) {
  const t = SLOT_T[lang]
  const { slots, teachers, groups, courses, rooms, addSlot, updateSlot, deleteSlot } = usePlanningStore()
  const [f, setF]       = useState<SlotDraft>(draft)
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  useEffect(() => { setF(draft); setErr(''); setConfirmRemove(false) }, [draft])

  const valid = f.group_id && f.course_id && f.teacher_id && f.start_time && f.end_time
  const conflicts = valid && toMin(f.end_time) > toMin(f.start_time) ? findConflicts(slots, f, f.id) : []
  const label = (s: TeacherPlanningFull) =>
    `${s.groups?.name ?? '—'} · ${s.courses?.name ?? '—'} · ${s.profiles?.name ?? '—'}${s.rooms?.name ? ' · ' + s.rooms.name : ''} (${hhmm(s.start_time)}–${hhmm(s.end_time)})`

  const save = async () => {
    if (!valid) { setErr(t.errFields); return }
    if (toMin(f.end_time) <= toMin(f.start_time)) { setErr(t.errTime); return }
    if (conflicts.length) return
    setBusy(true); setErr('')
    const payload: AddPlanningPayload = {
      group_id: f.group_id, course_id: f.course_id, teacher_id: f.teacher_id, room_id: f.room_id || null,
      day: f.day, start_time: f.start_time, end_time: f.end_time, session_date: f.session_date || undefined,
    }
    const ok = f.id ? await updateSlot(f.id, payload) : !!(await addSlot(payload))
    setBusy(false)
    if (ok) onClose(); else setErr(usePlanningStore.getState().error === 'conflict' ? '' : (usePlanningStore.getState().error ?? ''))
  }

  const remove = async () => {
    if (!f.id) return
    setBusy(true); await deleteSlot(f.id); setBusy(false); onClose()
  }

  const sel = 'mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'
  const timeSet = new Set<string>(); for (let m = 7 * 60; m <= 20 * 60; m += 15) timeSet.add(fromMin(m))
  if (f.start_time) timeSet.add(hhmm(f.start_time)); if (f.end_time) timeSet.add(hhmm(f.end_time))
  const times = Array.from(timeSet).sort()

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="relative w-full sm:max-w-lg bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto">
        <h3 className="text-base font-bold text-white">{f.id ? t.editSlot : t.newSlot}</h3>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs text-slate-400 col-span-2 sm:col-span-1">{t.klass}
            <select value={f.group_id} onChange={e => setF({ ...f, group_id: e.target.value })} className={sel}>
              <option value="">{t.choose}</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400 col-span-2 sm:col-span-1">{t.subject}
            <select value={f.course_id} onChange={e => setF({ ...f, course_id: e.target.value })} className={sel}>
              <option value="">{t.choose}</option>
              {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400 col-span-2 sm:col-span-1">{t.teacher}
            <select value={f.teacher_id} onChange={e => setF({ ...f, teacher_id: e.target.value })} className={sel}>
              <option value="">{t.choose}</option>
              {teachers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400 col-span-2 sm:col-span-1">{t.room}
            <select value={f.room_id ?? ''} onChange={e => setF({ ...f, room_id: e.target.value || null })} className={sel}>
              <option value="">{t.noRoom}</option>
              {rooms.map(r => <option key={r.id} value={r.id}>{r.name}{r.capacity ? ` (${r.capacity})` : ''}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400 col-span-2">{t.day}
            <div className="mt-1 grid grid-cols-6 gap-1">
              {DAYS.map((d: Day) => (
                <button key={d} type="button" onClick={() => setF({ ...f, day: d })}
                  className={`text-xs py-2 rounded-lg border ${f.day === d ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
                  {DAY_LABEL[d][lang].slice(0, 3)}
                </button>
              ))}
            </div></label>
          <label className="block text-xs text-slate-400">{t.start}
            <select value={hhmm(f.start_time)} onChange={e => setF({ ...f, start_time: e.target.value })} className={sel} dir="ltr">
              {times.map(x => <option key={x} value={x}>{x}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400">{t.end}
            <select value={hhmm(f.end_time)} onChange={e => setF({ ...f, end_time: e.target.value })} className={sel} dir="ltr">
              {times.map(x => <option key={x} value={x}>{x}</option>)}
            </select></label>
          <label className="block text-xs text-slate-400 col-span-2">{t.date}
            <input type="date" value={f.session_date ?? ''} onChange={e => setF({ ...f, session_date: e.target.value || undefined })} className={sel} />
            <span className="text-[11px] text-slate-500">{t.dateHint}</span></label>
        </div>

        {conflicts.length > 0 && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 space-y-1">
            {conflicts.map((c, i) => (
              <p key={i} className="text-xs text-amber-300">
                ⚠ <b>{c.kind === 'teacher' ? t.cTeacher : c.kind === 'room' ? t.cRoom : t.cGroup}</b> — <bdi>{label(c.slot)}</bdi>
              </p>
            ))}
          </div>
        )}
        {f.id && <p className="text-[11px] text-slate-500">{t.historyNote}</p>}
        {err && <p className="text-xs text-red-400">{err}</p>}

        <div className="flex gap-2 pt-1">
          <button onClick={save} disabled={busy || conflicts.length > 0}
            className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
            {busy ? t.saving : t.save}
          </button>
          <button onClick={onClose} disabled={busy} className="px-4 text-sm text-slate-400 hover:text-white">{t.cancel}</button>
        </div>

        {f.id && (
          confirmRemove ? (
            <div className="border-t border-slate-800 pt-3 space-y-2">
              <p className="text-xs text-slate-400">{t.removeHint}</p>
              <div className="flex gap-2">
                <button onClick={remove} disabled={busy} className="text-sm font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg px-4 py-1.5">{t.confirmRemove}</button>
                <button onClick={() => setConfirmRemove(false)} className="text-sm text-slate-400 px-3">{t.cancel}</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmRemove(true)} className="text-xs text-amber-400/90 hover:text-amber-300">{t.remove}</button>
          )
        )}
      </div>
    </div>
  )
}
