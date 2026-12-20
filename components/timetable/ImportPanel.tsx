'use client'
// components/timetable/ImportPanel.tsx — import a timetable from an Excel / CSV file

import { useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePlanningStore, findConflicts } from '@/stores/usePlanningStore'
import type { AddPlanningPayload, TeacherPlanningFull } from '@/types'
import { type Lang, type ImportRow, DAY_LABEL, TEMPLATE_HEADERS, norm, readTimetableSheet, toMin } from '@/lib/timetable'

const T: Record<Lang, Record<string, string>> = {
  fr: { title: 'Importer un emploi du temps (Excel)', step1: '1. Téléchargez le modèle et remplissez une ligne par séance.',
        template: 'Télécharger le modèle', step2: '2. Choisissez votre fichier (.xlsx, .xls ou .csv).',
        replace: 'Remplacer l’emploi du temps actuel des classes présentes dans le fichier',
        replaceHint: 'Les anciennes séances de ces classes sont archivées (leur historique est conservé).',
        ok: 'OK', line: 'Ligne', klass: 'Classe', when: 'Jour / horaire', subject: 'Matière', teacher: 'Enseignant', room: 'Salle', status: 'État',
        eClass: 'classe inconnue', eDay: 'jour invalide', eTime: 'horaire invalide', eSubject: 'matière manquante', eTeacher: 'enseignant introuvable',
        eConflict: 'conflit', newSubject: 'nouvelle matière', newRoom: 'nouvelle salle',
        importBtn: 'Importer', importing: 'Import…', done: 'séances importées', rowsOk: 'lignes prêtes', rowsErr: 'lignes à corriger (ignorées)',
        empty: 'Aucune ligne trouvée : vérifiez que la première ligne contient « Classe » et « Jour ».', close: 'Fermer', error: 'L’import a échoué.' },
  en: { title: 'Import a timetable (Excel)', step1: '1. Download the template and fill one row per session.',
        template: 'Download template', step2: '2. Choose your file (.xlsx, .xls or .csv).',
        replace: 'Replace the current timetable of the classes in the file',
        replaceHint: 'Their old sessions are archived (history kept).',
        ok: 'OK', line: 'Row', klass: 'Class', when: 'Day / time', subject: 'Subject', teacher: 'Teacher', room: 'Room', status: 'Status',
        eClass: 'unknown class', eDay: 'invalid day', eTime: 'invalid time', eSubject: 'missing subject', eTeacher: 'teacher not found',
        eConflict: 'conflict', newSubject: 'new subject', newRoom: 'new room',
        importBtn: 'Import', importing: 'Importing…', done: 'sessions imported', rowsOk: 'rows ready', rowsErr: 'rows to fix (skipped)',
        empty: 'No rows found: check that the first row contains "Classe" and "Jour".', close: 'Close', error: 'Import failed.' },
  ar: { title: 'استيراد جدول الحصص (Excel)', step1: '1. حمّل النموذج واملأ سطراً لكل حصة.',
        template: 'تحميل النموذج', step2: '2. اختر ملفك (.xlsx أو .xls أو .csv).',
        replace: 'استبدال الجدول الحالي للأقسام الموجودة في الملف',
        replaceHint: 'تتم أرشفة الحصص القديمة لهذه الأقسام (يُحتفظ بسجلها).',
        ok: 'جاهز', line: 'السطر', klass: 'القسم', when: 'اليوم / التوقيت', subject: 'المادة', teacher: 'الأستاذ', room: 'القاعة', status: 'الحالة',
        eClass: 'قسم غير معروف', eDay: 'يوم غير صالح', eTime: 'توقيت غير صالح', eSubject: 'المادة ناقصة', eTeacher: 'الأستاذ غير موجود',
        eConflict: 'تعارض', newSubject: 'مادة جديدة', newRoom: 'قاعة جديدة',
        importBtn: 'استيراد', importing: 'جارٍ الاستيراد…', done: 'حصة مستوردة', rowsOk: 'سطر جاهز', rowsErr: 'سطر يحتاج تصحيحاً (متجاهل)',
        empty: 'لم يتم العثور على أسطر: تأكد أن السطر الأول يحتوي على « Classe » و « Jour ».', close: 'إغلاق', error: 'فشل الاستيراد.' },
}

interface Checked extends ImportRow {
  errors: string[]; notes: string[]
  group_id?: string; course_id?: string; teacher_id?: string; room_id?: string
}

export function downloadTemplate() {
  const rows = [
    TEMPLATE_HEADERS,
    ['1BAC-1', 'Lundi', '08:00', '10:00', 'Mathématiques', 'prof.math@ecole.ma', 'Salle 12'],
    ['1BAC-1', 'Lundi', '10:00', '12:00', 'Français', 'Nadia Ouazzani', 'Salle 12'],
    ['2BAC-5', 'Mardi', '14:00', '16:00', 'Physique-Chimie', 'prof.physique@ecole.ma', 'Labo 1'],
  ]
  const ws = XLSX.utils.aoa_to_sheet(rows)
  ws['!cols'] = [{ wch: 12 }, { wch: 11 }, { wch: 8 }, { wch: 8 }, { wch: 20 }, { wch: 28 }, { wch: 12 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Emploi du temps')
  XLSX.writeFile(wb, 'modele-emploi-du-temps.xlsx')
}

export default function ImportPanel({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { slots, teachers, groups, courses, rooms, fetchSlots, fetchDropdowns } = usePlanningStore()
  const [rows, setRows]       = useState<ImportRow[] | null>(null)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy]       = useState(false)
  const [msg, setMsg]         = useState('')

  const readFile = async (file: File) => {
    setMsg('')
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
    const sheet = wb.Sheets[wb.SheetNames[0]]
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' }) as unknown[][]
    setRows(readTimetableSheet(data))
  }

  // Resolve names → ids, check each row, then check conflicts (against the timetable and the file itself)
  const checked: Checked[] = useMemo(() => {
    if (!rows) return []
    const gBy = new Map(groups.map(g => [norm(g.name), g.id]))
    const cBy = new Map(courses.map(c => [norm(c.name), c.id]))
    const rBy = new Map(rooms.map(r => [norm(r.name), r.id]))
    const tBy = new Map<string, string>()
    teachers.forEach(p => { tBy.set(norm(p.email), p.id); tBy.set(norm(p.name), p.id) })

    const out: Checked[] = rows.map(r => {
      const c: Checked = { ...r, errors: [], notes: [] }
      c.group_id = gBy.get(norm(r.className)); if (!c.group_id) c.errors.push(t.eClass)
      if (!r.day) c.errors.push(t.eDay)
      if (!r.start || !r.end || toMin(r.end) <= toMin(r.start)) c.errors.push(t.eTime)
      if (!r.courseName) c.errors.push(t.eSubject)
      else { c.course_id = cBy.get(norm(r.courseName)); if (!c.course_id) c.notes.push(t.newSubject) }
      c.teacher_id = tBy.get(norm(r.teacher)); if (!c.teacher_id) c.errors.push(t.eTeacher)
      if (r.roomName) { c.room_id = rBy.get(norm(r.roomName)); if (!c.room_id) c.notes.push(t.newRoom) }
      return c
    })

    const replaced = new Set(replace ? out.filter(c => c.group_id).map(c => c.group_id!) : [])
    const accepted: TeacherPlanningFull[] = slots.filter(s => !replaced.has(s.group_id))
    out.forEach((c, i) => {
      if (c.errors.length) return
      const p: AddPlanningPayload = { group_id: c.group_id!, course_id: c.course_id ?? `new:${norm(c.courseName)}`,
        teacher_id: c.teacher_id!, room_id: c.room_id ?? (c.roomName ? `new:${norm(c.roomName)}` : null),
        day: c.day!, start_time: c.start!, end_time: c.end! }
      if (findConflicts(accepted, p).length) { c.errors.push(t.eConflict); return }
      accepted.push({ ...p, id: `row${i}`, school_id: '', profiles: {} as any, groups: {} as any, courses: { id: p.course_id, name: c.courseName } } as TeacherPlanningFull)
    })
    return out
  }, [rows, replace, groups, courses, rooms, teachers, slots, t])

  const okRows = checked.filter(c => !c.errors.length)

  const doImport = async () => {
    if (!profile?.school_id || okRows.length === 0) return
    setBusy(true); setMsg('')
    const sb = createClient(), school_id = profile.school_id
    try {
      // Missing subjects and rooms are created
      const uniq = (xs: string[]) => Array.from(new Map(xs.map(x => [norm(x), x.trim()])).values())
      const newCourses = uniq(okRows.filter(c => !c.course_id).map(c => c.courseName))
      const courseIds = new Map(courses.map(c => [norm(c.name), c.id]))
      if (newCourses.length) {
        const { data, error } = await sb.from('courses').insert(newCourses.map(name => ({ name, school_id }))).select('id, name')
        if (error) throw error
        data?.forEach(c => courseIds.set(norm(c.name), c.id))
      }
      const newRooms = uniq(okRows.filter(c => c.roomName && !c.room_id).map(c => c.roomName))
      const roomIds = new Map(rooms.map(r => [norm(r.name), r.id]))
      if (newRooms.length) {
        const { data, error } = await sb.from('rooms').insert(newRooms.map(name => ({ name: name.slice(0, 60), school_id }))).select('id, name')
        if (error) throw error
        data?.forEach(r => roomIds.set(norm(r.name), r.id))
      }
      // Replace: archive the current sessions of the classes in the file (history kept)
      if (replace) {
        const gIds = Array.from(new Set(okRows.map(c => c.group_id!)))
        const { error } = await sb.from('teacher_planning').update({ archived_at: new Date().toISOString() })
          .eq('school_id', school_id).is('archived_at', null).in('group_id', gIds)
        if (error) throw error
      }
      const { error } = await sb.from('teacher_planning').insert(okRows.map(c => ({
        school_id, group_id: c.group_id, teacher_id: c.teacher_id, day: c.day, start_time: c.start, end_time: c.end,
        course_id: courseIds.get(norm(c.courseName)), room_id: c.roomName ? roomIds.get(norm(c.roomName)) ?? null : null,
      })))
      if (error) throw error
      await Promise.all([fetchDropdowns(), fetchSlots()])
      setMsg(`✓ ${okRows.length} ${t.done}`); setRows(null)
    } catch (e: any) {
      setMsg(`${t.error} ${e?.message ?? ''}`)
    }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="relative w-full sm:max-w-4xl bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <h3 className="text-base font-bold text-white">{t.title}</h3>
        <div className="space-y-2">
          <p className="text-sm text-slate-300">{t.step1}</p>
          <button onClick={downloadTemplate} className="text-sm font-medium text-green-300 bg-green-600/15 border border-green-600/30 rounded-lg px-3 py-1.5">⬇ {t.template}</button>
        </div>
        <div className="space-y-2">
          <p className="text-sm text-slate-300">{t.step2}</p>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={e => { const f = e.target.files?.[0]; if (f) readFile(f) }}
            className="w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white" />
        </div>

        {rows && rows.length === 0 && <p className="text-sm text-amber-300">{t.empty}</p>}

        {checked.length > 0 && (
          <>
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} className="mt-1" />
              <span>{t.replace}<span className="block text-xs text-slate-500">{t.replaceHint}</span></span>
            </label>
            <p className="text-sm"><span className="text-green-400 font-semibold">{okRows.length} {t.rowsOk}</span>
              {checked.length - okRows.length > 0 && <span className="text-amber-300"> · {checked.length - okRows.length} {t.rowsErr}</span>}</p>
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="text-slate-500"><tr>
                  {[t.line, t.klass, t.when, t.subject, t.teacher, t.room, t.status].map(h => <th key={h} className="px-2 py-2 text-start font-medium">{h}</th>)}
                </tr></thead>
                <tbody className="divide-y divide-slate-800">
                  {checked.map(c => (
                    <tr key={c.line} className={c.errors.length ? 'bg-amber-500/5' : ''}>
                      <td className="px-2 py-1.5 text-slate-500">{c.line}</td>
                      <td className="px-2 py-1.5 text-white"><bdi>{c.className || '—'}</bdi></td>
                      <td className="px-2 py-1.5 text-slate-300 whitespace-nowrap">{c.day ? DAY_LABEL[c.day][lang] : '?'} <span dir="ltr">{c.start ?? '?'}–{c.end ?? '?'}</span></td>
                      <td className="px-2 py-1.5 text-slate-300"><bdi>{c.courseName || '—'}</bdi></td>
                      <td className="px-2 py-1.5 text-slate-300"><bdi>{c.teacher || '—'}</bdi></td>
                      <td className="px-2 py-1.5 text-slate-300"><bdi>{c.roomName || '—'}</bdi></td>
                      <td className="px-2 py-1.5">
                        {c.errors.length
                          ? <span className="text-amber-300">{c.errors.join(', ')}</span>
                          : <span className="text-green-400">{t.ok}{c.notes.length ? <span className="text-slate-400"> · {c.notes.join(', ')}</span> : null}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {msg && <p className={`text-sm ${msg.startsWith('✓') ? 'text-green-400' : 'text-red-400'}`}>{msg}</p>}
        <div className="flex gap-2">
          <button onClick={doImport} disabled={busy || okRows.length === 0}
            className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
            {busy ? t.importing : `${t.importBtn} (${okRows.length})`}
          </button>
          <button onClick={onClose} disabled={busy} className="px-4 text-sm text-slate-400 hover:text-white">{t.close}</button>
        </div>
      </div>
    </div>
  )
}
