'use client'
// components/schoolwork/ParentHomework.tsx — parent: homework of the child's class

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { localDate } from '@/lib/utils'
import { type Lang, type Homework, T, HOMEWORK_COLUMNS, addDays, fmtDate, openAttachment } from '@/lib/schoolwork'

export default function ParentHomework({ groupId, lang = 'fr' }: { groupId: string | null; lang?: Lang }) {
  const t = T[lang]
  const today = localDate()
  const [items, setItems]     = useState<Homework[]>([])
  const [loading, setLoading] = useState(true)
  const [showPast, setShowPast] = useState(false)

  useEffect(() => {
    if (!groupId) { setLoading(false); return }
    let cancelled = false
    ;(async () => {
      setLoading(true)
      const { data } = await createClient().from('homework')
        .select(`${HOMEWORK_COLUMNS}, courses(name)`)
        .eq('group_id', groupId)
        .gte('due_date', addDays(today, -14))
        .order('due_date', { ascending: true })
      if (!cancelled) { setItems((data ?? []) as unknown as Homework[]); setLoading(false) }
    })()
    return () => { cancelled = true }
  }, [groupId, today])

  const upcoming = items.filter(h => h.due_date >= today)
  const past     = items.filter(h => h.due_date < today).reverse()
  const dueLabel = (d: string) => d === today ? t.today : d === addDays(today, 1) ? t.tomorrow : fmtDate(d, lang)

  const row = (h: Homework, isPast = false) => (
    <div key={h.id} className={`px-5 py-3 ${isPast ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-blue-300 font-medium">{h.courses?.name}</p>
          <p className="text-sm font-medium text-white break-words">{h.title}</p>
          {h.description && <p className="text-xs text-slate-400 mt-1 whitespace-pre-line break-words">{h.description}</p>}
          {h.attachment_path && (
            <button onClick={() => openAttachment(h.attachment_path!)} className="mt-1.5 text-xs text-blue-400 hover:text-blue-300">
              📎 <span className="underline break-all">{h.attachment_name ?? t.open}</span>
            </button>
          )}
        </div>
        <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg ${
          h.due_date === today || h.due_date === addDays(today, 1) ? 'bg-amber-500/15 text-amber-400'
          : isPast ? 'bg-slate-800 text-slate-500' : 'bg-blue-500/15 text-blue-300'}`}>
          {dueLabel(h.due_date)}
        </span>
      </div>
    </div>
  )

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
        <h3 className="font-semibold text-white text-sm">📚 {t.homework}</h3>
        {upcoming.length > 0 && <span className="text-xs bg-blue-500/15 text-blue-300 px-2 py-0.5 rounded-full">{upcoming.length}</span>}
      </div>
      {loading ? (
        <div className="p-5"><div className="animate-pulse bg-slate-800 rounded-xl h-16" /></div>
      ) : items.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-slate-400 text-sm">{t.noHomework}</p>
          <p className="text-slate-600 text-xs mt-1">{t.noHomeworkHint}</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-800">
          {upcoming.map(h => row(h))}
          {past.length > 0 && (
            <button onClick={() => setShowPast(v => !v)} className="w-full px-5 py-2.5 text-start text-xs text-slate-500 hover:text-slate-300">
              {t.past} ({past.length}) {showPast ? '▲' : '▼'}
            </button>
          )}
          {showPast && past.map(h => row(h, true))}
        </div>
      )}
    </div>
  )
}
