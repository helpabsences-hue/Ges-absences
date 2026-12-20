'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/planning/page.tsx — EMPLOI DU TEMPS: weekly grid by class / teacher / room,
// add & edit sessions (with conflict checks), Excel import, PDF/image documents, rooms.

import { useEffect, useMemo, useState } from 'react'
import { usePlanningStore } from '@/stores/usePlanningStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import type { Day, TeacherPlanningFull } from '@/types'
import { type Lang, fromMin } from '@/lib/timetable'
import WeeklyGrid, { type SlotText } from '@/components/timetable/WeeklyGrid'
import SlotDialog, { type SlotDraft } from '@/components/timetable/SlotDialog'
import ImportPanel from '@/components/timetable/ImportPanel'
import FilesPanel from '@/components/timetable/FilesPanel'
import RoomsPanel from '@/components/timetable/RoomsPanel'

type View = 'group' | 'teacher' | 'room'

const UI: Record<Lang, Record<string, string>> = {
  fr: { title: 'Emploi du temps', subtitle: 'séances par semaine', add: 'Séance', import: 'Importer Excel', files: 'Documents',
        rooms: 'Salles', byGroup: 'Par classe', byTeacher: 'Par enseignant', byRoom: 'Par salle', choose: 'Choisir…',
        noData: 'Ajoutez d’abord des classes, des matières et des enseignants.', empty: 'Aucune séance ce jour',
        hint: 'Cliquez sur une case vide pour ajouter une séance, ou sur une séance pour la modifier.',
        archivedTeacher: 'séance(s) d’un enseignant archivé : à réattribuer', noRooms: 'Aucune salle : ajoutez-les pour les afficher sur le planning.' },
  en: { title: 'Timetable', subtitle: 'sessions per week', add: 'Session', import: 'Import Excel', files: 'Documents',
        rooms: 'Rooms', byGroup: 'By class', byTeacher: 'By teacher', byRoom: 'By room', choose: 'Choose…',
        noData: 'First add classes, subjects and teachers.', empty: 'No sessions this day',
        hint: 'Click an empty space to add a session, or a session to edit it.',
        archivedTeacher: 'session(s) of an archived teacher: reassign them', noRooms: 'No rooms yet: add them to show them on the timetable.' },
  ar: { title: 'جدول الحصص', subtitle: 'حصة في الأسبوع', add: 'حصة', import: 'استيراد Excel', files: 'الوثائق',
        rooms: 'القاعات', byGroup: 'حسب القسم', byTeacher: 'حسب الأستاذ', byRoom: 'حسب القاعة', choose: 'اختر…',
        noData: 'أضف أولاً الأقسام والمواد والأساتذة.', empty: 'لا توجد حصص في هذا اليوم',
        hint: 'انقر على خانة فارغة لإضافة حصة، أو على حصة لتعديلها.',
        archivedTeacher: 'حصة لأستاذ مؤرشف: يجب إعادة إسنادها', noRooms: 'لا توجد قاعات: أضفها لتظهر في الجدول.' },
}

export default function PlanningPage() {
  const { language } = useSettingsStore()
  const lang  = (language || 'fr') as Lang
  const ui    = UI[lang]
  const isRtl = lang === 'ar'
  const { slots, teachers, groups, courses, rooms, loading, fetchSlots, fetchDropdowns } = usePlanningStore()

  const [view, setView]       = useState<View>('group')
  const [target, setTarget]   = useState('')
  const [draft, setDraft]     = useState<SlotDraft | null>(null)
  const [panel, setPanel]     = useState<'import' | 'files' | 'rooms' | null>(null)

  useEffect(() => { fetchDropdowns(); fetchSlots() }, [fetchDropdowns, fetchSlots])

  // Default selection for each view
  const options = view === 'group' ? groups.map(g => ({ id: g.id, name: g.name }))
    : view === 'teacher' ? teachers.map(t => ({ id: t.id, name: t.name }))
    : rooms.map(r => ({ id: r.id, name: r.name }))
  useEffect(() => {
    if (!options.some(o => o.id === target)) setTarget(options[0]?.id ?? '')
  }, [view, options.length])   // eslint-disable-line react-hooks/exhaustive-deps

  const activeTeacherIds = useMemo(() => new Set(teachers.map(t => t.id)), [teachers])
  const orphaned = slots.filter(s => !activeTeacherIds.has(s.teacher_id)).length

  const shown = slots.filter(s =>
    view === 'group' ? s.group_id === target : view === 'teacher' ? s.teacher_id === target : s.room_id === target)

  const text = (s: TeacherPlanningFull): SlotText => {
    const warn = !activeTeacherIds.has(s.teacher_id)
    if (view === 'group')   return { title: s.courses?.name ?? '—', line1: s.profiles?.name ?? '—', line2: s.rooms?.name ?? undefined, warn }
    if (view === 'teacher') return { title: s.courses?.name ?? '—', line1: s.groups?.name ?? '—', line2: s.rooms?.name ?? undefined, warn }
    return { title: `${s.groups?.name ?? '—'} · ${s.courses?.name ?? '—'}`, line1: s.profiles?.name ?? '—', warn }
  }

  const newDraft = (day: Day, startMin: number): SlotDraft => ({
    group_id:   view === 'group' ? target : '',
    teacher_id: view === 'teacher' ? target : '',
    room_id:    view === 'room' ? target : null,
    course_id: '', day, start_time: fromMin(startMin), end_time: fromMin(Math.min(startMin + 60, 20 * 60)),
  })
  const editDraft = (s: TeacherPlanningFull): SlotDraft => ({
    id: s.id, group_id: s.group_id, teacher_id: s.teacher_id, course_id: s.course_id, room_id: s.room_id ?? null,
    day: s.day, start_time: s.start_time.slice(0, 5), end_time: s.end_time.slice(0, 5), session_date: s.session_date ?? undefined,
  })

  const ready = groups.length > 0 && courses.length > 0 && teachers.length > 0
  const btn = 'text-sm font-medium px-3 py-2 rounded-xl border transition bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-slate-600'

  return (
    <div className="max-w-6xl mx-auto space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-white">{ui.title}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{slots.length} {ui.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setPanel('rooms')} className={btn}>🚪 {ui.rooms} ({rooms.length})</button>
          <button onClick={() => setPanel('files')} className={btn}>📎 {ui.files}</button>
          <button onClick={() => setPanel('import')} className={btn}>⬆ {ui.import}</button>
          <button onClick={() => ready && setDraft(newDraft('Monday', 8 * 60))} disabled={!ready}
            className="text-sm font-semibold px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white">+ {ui.add}</button>
        </div>
      </div>

      {!ready && !loading && <p className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3">{ui.noData}</p>}
      {orphaned > 0 && (
        <p className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2">⚠ {orphaned} {ui.archivedTeacher}</p>
      )}

      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit">
          {([['group', ui.byGroup], ['teacher', ui.byTeacher], ['room', ui.byRoom]] as [View, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium ${view === k ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}>{l}</button>
          ))}
        </div>
        <select value={target} onChange={e => setTarget(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white sm:min-w-[220px]">
          {options.length === 0 && <option value="">{ui.choose}</option>}
          {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <p className="text-xs text-slate-500 sm:ms-2">{ui.hint}</p>
      </div>
      {view === 'room' && rooms.length === 0 && <p className="text-sm text-slate-400">{ui.noRooms}</p>}

      {loading && slots.length === 0 ? (
        <div className="animate-pulse bg-slate-900 rounded-2xl h-96" />
      ) : (
        <WeeklyGrid slots={shown} lang={lang} text={text} emptyLabel={ui.empty}
          onSlotClick={s => setDraft(editDraft(s))}
          onEmptyClick={ready && target ? (d, m) => setDraft(newDraft(d, m)) : undefined} />
      )}

      {draft && <SlotDialog draft={draft} lang={lang} onClose={() => setDraft(null)} />}
      {panel === 'import' && <ImportPanel lang={lang} onClose={() => setPanel(null)} />}
      {panel === 'files'  && <FilesPanel lang={lang} onClose={() => setPanel(null)} />}
      {panel === 'rooms'  && <RoomsPanel lang={lang} onClose={() => setPanel(null)} />}
    </div>
  )
}
