'use client'
// components/timetable/FilesPanel.tsx — timetable documents (PDF / image) per class or for the whole school.
// Also exports TimetableFileList (read-only list) used by the teacher and parent views.

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePlanningStore } from '@/stores/usePlanningStore'
import type { Lang } from '@/lib/timetable'

export interface TimetableFile { id: string; group_id: string | null; file_path: string; file_name: string; created_at: string; groups?: { name: string } | null }

const T: Record<Lang, Record<string, string>> = {
  fr: { title: 'Documents d’emploi du temps', hint: 'PDF ou image (10 Mo max.). Visibles par les enseignants et par les parents de la classe.',
        klass: 'Classe', whole: 'Toute l’école', upload: 'Ajouter le fichier', uploading: 'Envoi…', none: 'Aucun document.',
        open: 'Ouvrir', remove: 'Supprimer', close: 'Fermer', tooBig: 'Fichier trop lourd (10 Mo max.).', error: 'L’envoi a échoué.', notFound: 'Fichier introuvable.' },
  en: { title: 'Timetable documents', hint: 'PDF or image (10 MB max). Visible to teachers and to the class’s parents.',
        klass: 'Class', whole: 'Whole school', upload: 'Add file', uploading: 'Uploading…', none: 'No documents.',
        open: 'Open', remove: 'Delete', close: 'Close', tooBig: 'File too large (10 MB max).', error: 'Upload failed.', notFound: 'File not found.' },
  ar: { title: 'وثائق جدول الحصص', hint: 'PDF أو صورة (10 ميغا كحد أقصى). يراها الأساتذة وآباء القسم.',
        klass: 'القسم', whole: 'كل المؤسسة', upload: 'إضافة الملف', uploading: 'جارٍ الإرسال…', none: 'لا توجد وثائق.',
        open: 'فتح', remove: 'حذف', close: 'إغلاق', tooBig: 'الملف كبير جداً (10 ميغا كحد أقصى).', error: 'فشل الإرسال.', notFound: 'الملف غير موجود.' },
}

export async function openTimetableFile(path: string, lang: Lang = 'fr') {
  const win = window.open('', '_blank')
  const { data, error } = await createClient().storage.from('timetables').createSignedUrl(path, 600)
  if (error || !data?.signedUrl) { win?.close(); toast.error(T[lang].notFound); return }
  if (win) win.location.href = data.signedUrl; else window.location.href = data.signedUrl
}

// Read-only list (teacher / parent). groupIds: only these classes (+ whole-school files)
export function TimetableFileList({ groupIds, lang = 'fr' }: { groupIds: string[]; lang?: Lang }) {
  const [files, setFiles] = useState<TimetableFile[]>([])
  const key = groupIds.join(',')
  useEffect(() => {
    let off = false
    createClient().from('timetable_files').select('id, group_id, file_path, file_name, created_at, groups(name)')
      .order('created_at', { ascending: false })
      .then(({ data }) => { if (!off) setFiles(((data ?? []) as any[]).filter(f => !f.group_id || groupIds.includes(f.group_id))) })
    return () => { off = true }
  }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
  if (files.length === 0) return null
  return (
    <div className="flex flex-wrap gap-2">
      {files.map(f => (
        <button key={f.id} onClick={() => openTimetableFile(f.file_path, lang)}
          className="text-xs font-medium text-blue-300 bg-blue-500/10 border border-blue-500/30 rounded-lg px-3 py-1.5">
          📎 <bdi>{f.groups?.name ?? T[lang].whole}</bdi> · <bdi>{f.file_name}</bdi>
        </button>
      ))}
    </div>
  )
}

export default function FilesPanel({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { groups } = usePlanningStore()
  const [files, setFiles] = useState<TimetableFile[]>([])
  const [group, setGroup] = useState('')
  const [file, setFile]   = useState<File | null>(null)
  const [busy, setBusy]   = useState(false)

  const load = useCallback(async () => {
    const { data } = await createClient().from('timetable_files')
      .select('id, group_id, file_path, file_name, created_at, groups(name)').order('created_at', { ascending: false })
    setFiles((data ?? []) as unknown as TimetableFile[])
  }, [])
  useEffect(() => { load() }, [load])

  const upload = async () => {
    if (!file || !profile?.school_id) return
    if (file.size > 10 * 1024 * 1024) { toast.error(t.tooBig); return }
    setBusy(true)
    const sb = createClient()
    const safe = file.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'emploi-du-temps'
    const path = `${profile.school_id}/${crypto.randomUUID()}-${safe}`
    const up = await sb.storage.from('timetables').upload(path, file, { contentType: file.type || undefined })
    if (up.error) { setBusy(false); toast.error(t.error); return }
    const { error } = await sb.from('timetable_files').insert({
      school_id: profile.school_id, group_id: group || null, file_path: path, file_name: file.name.slice(0, 200), uploaded_by: profile.id,
    })
    if (error) { await sb.storage.from('timetables').remove([path]); toast.error(t.error) }
    setBusy(false); setFile(null); load()
  }

  const remove = async (f: TimetableFile) => {
    const sb = createClient()
    const { error } = await sb.from('timetable_files').delete().eq('id', f.id)
    if (!error) { await sb.storage.from('timetables').remove([f.file_path]); setFiles(p => p.filter(x => x.id !== f.id)) }
  }

  const sel = 'w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div className="relative w-full sm:max-w-lg bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div>
          <h3 className="text-base font-bold text-white">{t.title}</h3>
          <p className="text-xs text-slate-500 mt-1">{t.hint}</p>
        </div>
        <div className="grid gap-2">
          <select value={group} onChange={e => setGroup(e.target.value)} className={sel}>
            <option value="">{t.whole}</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e => setFile(e.target.files?.[0] ?? null)}
            className="w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white" />
          <button onClick={upload} disabled={!file || busy}
            className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">{busy ? t.uploading : t.upload}</button>
        </div>
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl">
          {files.length === 0 && <p className="p-4 text-sm text-slate-500 text-center">{t.none}</p>}
          {files.map(f => (
            <div key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-white truncate"><bdi>{f.file_name}</bdi></p>
                <p className="text-xs text-slate-500"><bdi>{f.groups?.name ?? t.whole}</bdi></p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => openTimetableFile(f.file_path, lang)} className="text-xs text-blue-300">{t.open}</button>
                <button onClick={() => remove(f)} className="text-xs text-red-400/80 hover:text-red-400">{t.remove}</button>
              </div>
            </div>
          ))}
        </div>
        <button onClick={onClose} className="w-full text-sm text-slate-400 hover:text-white py-1">{t.close}</button>
      </div>
    </div>
  )
}
