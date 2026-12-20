'use client'
// components/timetable/RoomsPanel.tsx — the school's rooms (salles): add, rename, archive

import { useState } from 'react'
import { usePlanningStore } from '@/stores/usePlanningStore'
import type { Lang } from '@/lib/timetable'

const T: Record<Lang, Record<string, string>> = {
  fr: { title: 'Salles', name: 'Nom de la salle', namePh: 'Ex. : Salle 12, Labo 1', capacity: 'Places', add: 'Ajouter',
        none: 'Aucune salle. Ajoutez vos salles pour les choisir dans l’emploi du temps.', sessions: 'séance(s)/semaine',
        save: 'OK', archive: 'Retirer', archiveHint: 'La salle disparaît des choix ; les séances existantes la gardent.', close: 'Fermer', dup: 'Cette salle existe déjà.' },
  en: { title: 'Rooms', name: 'Room name', namePh: 'e.g. Room 12, Lab 1', capacity: 'Seats', add: 'Add',
        none: 'No rooms yet. Add your rooms to pick them in the timetable.', sessions: 'session(s)/week',
        save: 'OK', archive: 'Remove', archiveHint: 'The room is no longer offered; existing sessions keep it.', close: 'Close', dup: 'This room already exists.' },
  ar: { title: 'القاعات', name: 'اسم القاعة', namePh: 'مثال: القاعة 12، المختبر 1', capacity: 'المقاعد', add: 'إضافة',
        none: 'لا توجد قاعات. أضف قاعاتك لاختيارها في الجدول.', sessions: 'حصة/أسبوع',
        save: 'حفظ', archive: 'إزالة', archiveHint: 'لن تظهر القاعة في الاختيارات؛ تحتفظ بها الحصص الحالية.', close: 'إغلاق', dup: 'هذه القاعة موجودة.' },
}

export default function RoomsPanel({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = T[lang]
  const { rooms, slots, addRoom, renameRoom, archiveRoom } = usePlanningStore()
  const [name, setName] = useState('')
  const [cap, setCap]   = useState('')
  const [edit, setEdit] = useState<{ id: string; name: string; cap: string } | null>(null)
  const [err, setErr]   = useState('')

  const add = async () => {
    setErr('')
    if (rooms.some(r => r.name.trim().toLowerCase() === name.trim().toLowerCase())) { setErr(t.dup); return }
    const r = await addRoom(name, cap ? Number(cap) : null)
    if (r) { setName(''); setCap('') } else setErr(t.dup)
  }
  const inp = 'bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'
  const count = (id: string) => slots.filter(s => s.room_id === id).length

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <h3 className="text-base font-bold text-white">{t.title}</h3>
        <div className="flex gap-2">
          <input value={name} onChange={e => setName(e.target.value)} placeholder={t.namePh} maxLength={60} className={inp + ' flex-1 min-w-0'} aria-label={t.name} />
          <input value={cap} onChange={e => setCap(e.target.value.replace(/\D/g, ''))} placeholder={t.capacity} inputMode="numeric" className={inp + ' w-20'} />
          <button onClick={add} disabled={!name.trim()} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold px-4 rounded-lg">{t.add}</button>
        </div>
        {err && <p className="text-xs text-red-400">{err}</p>}
        <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl">
          {rooms.length === 0 && <p className="p-4 text-sm text-slate-500 text-center">{t.none}</p>}
          {rooms.map(r => (
            <div key={r.id} className="flex items-center gap-2 px-3 py-2">
              {edit?.id === r.id ? (
                <>
                  <input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} className={inp + ' flex-1 min-w-0 py-1'} />
                  <input value={edit.cap} onChange={e => setEdit({ ...edit, cap: e.target.value.replace(/\D/g, '') })} className={inp + ' w-16 py-1'} />
                  <button onClick={async () => { if (await renameRoom(r.id, edit.name, edit.cap ? Number(edit.cap) : null)) setEdit(null) }} className="text-xs text-green-400 px-2">{t.save}</button>
                </>
              ) : (
                <>
                  <button onClick={() => setEdit({ id: r.id, name: r.name, cap: r.capacity ? String(r.capacity) : '' })} className="flex-1 min-w-0 text-start">
                    <p className="text-sm text-white truncate"><bdi>{r.name}</bdi>{r.capacity ? <span className="text-slate-500"> · {r.capacity}</span> : null}</p>
                    <p className="text-xs text-slate-500">{count(r.id)} {t.sessions}</p>
                  </button>
                  <button onClick={() => archiveRoom(r.id)} title={t.archiveHint} className="text-xs text-amber-400/90 hover:text-amber-300 px-2">{t.archive}</button>
                </>
              )}
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">{t.archiveHint}</p>
        <button onClick={onClose} className="w-full text-sm text-slate-400 hover:text-white py-1">{t.close}</button>
      </div>
    </div>
  )
}
