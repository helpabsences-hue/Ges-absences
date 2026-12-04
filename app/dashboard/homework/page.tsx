'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/homework/page.tsx — director: all homework posted in the school

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { localDate } from '@/lib/utils'
import {
  type Lang, type Homework, T, HOMEWORK_COLUMNS, addDays, fmtDate, openAttachment, removeAttachment,
} from '@/lib/schoolwork'

export default function HomeworkAdminPage() {
  const { profile }  = useAuthStore()
  const { language } = useSettingsStore()
  const lang  = (language || 'fr') as Lang
  const t     = T[lang]
  const isRtl = lang === 'ar'
  const today = localDate()
  const schoolId = profile?.school_id

  const [groups, setGroups] = useState<{ id: string; name: string }[]>([])
  const [group, setGroup]   = useState('')
  const [from, setFrom]     = useState(addDays(today, -7))
  const [to, setTo]         = useState(addDays(today, 14))
  const [items, setItems]   = useState<Homework[]>([])
  const [loading, setLoading] = useState(true)
  const [toDelete, setToDelete] = useState<Homework | null>(null)

  const load = useCallback(async () => {
    if (!schoolId) return
    setLoading(true)
    const supabase = createClient()
    let q = supabase.from('homework')
      .select(`${HOMEWORK_COLUMNS}, groups(name), courses(name), profiles(name)`)
      .eq('school_id', schoolId).gte('due_date', from).lte('due_date', to)
      .order('due_date', { ascending: true })
    if (group) q = q.eq('group_id', group)
    const [{ data: g }, { data }] = await Promise.all([
      supabase.from('groups').select('id, name').eq('school_id', schoolId).order('name'), q,
    ])
    setGroups(g ?? [])
    setItems((data ?? []) as unknown as Homework[])
    setLoading(false)
  }, [schoolId, group, from, to])

  useEffect(() => { load() }, [load])

  const remove = async (h: Homework) => {
    setToDelete(null)
    const { error } = await createClient().from('homework').delete().eq('id', h.id)
    if (!error) { await removeAttachment(h.attachment_path); setItems(p => p.filter(x => x.id !== h.id)) }
  }

  // Busy days: several homework due the same day for the same class
  const load_ = new Map<string, number>()
  items.forEach(h => load_.set(`${h.group_id}|${h.due_date}`, (load_.get(`${h.group_id}|${h.due_date}`) ?? 0) + 1))

  const sel = 'bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500'
  if (!profile) return null

  return (
    <div className="max-w-6xl mx-auto space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-white">{t.homework}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{items.length} {t.count}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={group} onChange={e => setGroup(e.target.value)} className={sel}>
            <option value="">{t.allGroups}</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <span className="text-xs text-slate-500">{t.from}</span>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={sel} />
          <span className="text-xs text-slate-500">{t.to}</span>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className={sel} />
        </div>
      </div>

      <ConfirmDialog open={!!toDelete} title={t.confirmDelete} message={toDelete?.title ?? ''}
        confirmLabel={t.delete} cancelLabel={t.cancel}
        onConfirm={() => toDelete && remove(toDelete)} onCancel={() => setToDelete(null)} />

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        {loading ? <div className="p-6"><div className="animate-pulse bg-slate-800 rounded-xl h-24" /></div>
        : items.length === 0 ? (
          <div className="py-14 text-center"><p className="text-slate-400">{t.noHomework}</p></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-slate-500 border-b border-slate-800">
                <tr className="text-start">
                  {[t.dueDate, t.klass, t.subject, t.title, t.teacher, ''].map((h, i) =>
                    <th key={i} className="px-4 py-3 text-start font-medium whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {items.map(h => {
                  const busy = (load_.get(`${h.group_id}|${h.due_date}`) ?? 0) >= 3
                  return (
                    <tr key={h.id} className="align-top">
                      <td className={`px-4 py-3 whitespace-nowrap ${h.due_date < today ? 'text-slate-500' : 'text-white'}`}>
                        {fmtDate(h.due_date, lang)}{busy && <span title="3+" className="ms-1 text-amber-400">⚠</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{h.groups?.name}</td>
                      <td className="px-4 py-3 text-blue-300 whitespace-nowrap">{h.courses?.name}</td>
                      <td className="px-4 py-3 text-white min-w-[220px]">
                        <p className="font-medium">{h.title}</p>
                        {h.description && <p className="text-xs text-slate-400 mt-0.5 whitespace-pre-line line-clamp-3">{h.description}</p>}
                        {h.attachment_path && (
                          <button onClick={() => openAttachment(h.attachment_path!)} className="mt-1 text-xs text-blue-400 hover:text-blue-300">
                            📎 <span className="underline">{h.attachment_name ?? t.open}</span>
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-400 whitespace-nowrap">{h.profiles?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-end">
                        <button onClick={() => setToDelete(h)} className="text-xs text-red-400/80 hover:text-red-400">{t.delete}</button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
