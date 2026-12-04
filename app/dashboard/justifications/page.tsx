'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/justifications/page.tsx — director: review absence justifications sent by parents

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import {
  type Lang, type Justification, type JustStatus, T, JUSTIF_COLUMNS, openCertificate, statusBadge,
} from '@/lib/justifications'
import { periodLabel } from '@/components/justifications/ParentJustify'

type Tab = 'pending' | 'all'

export default function JustificationsPage() {
  const { profile }  = useAuthStore()
  const { language } = useSettingsStore()
  const lang  = (language || 'fr') as Lang
  const t     = T[lang]
  const isRtl = lang === 'ar'
  const schoolId = profile?.school_id

  const [tab, setTab]         = useState<Tab>('pending')
  const [items, setItems]     = useState<Justification[]>([])
  const [covered, setCovered] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy]       = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!schoolId) return
    setLoading(true)
    const supabase = createClient()
    let q = supabase.from('absence_justifications')
      .select(`${JUSTIF_COLUMNS}, students(name, massar_code, groups(name))`)
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false }).limit(200)
    if (tab === 'pending') q = q.eq('status', 'pending')
    const { data } = await q
    const list = (data ?? []) as unknown as Justification[]
    setItems(list)

    // How many absences / lates each request covers
    const counts: Record<string, number> = {}
    await Promise.all(list.map(async j => {
      const { count } = await supabase.from('attendance')
        .select('id, class_sessions!inner(session_date)', { count: 'exact', head: true })
        .eq('student_id', j.student_id).in('status', ['absent', 'late'])
        .gte('class_sessions.session_date', j.date_from).lte('class_sessions.session_date', j.date_to)
      counts[j.id] = count ?? 0
    }))
    setCovered(counts)
    setLoading(false)
  }, [schoolId, tab])

  useEffect(() => { load() }, [load])

  const review = async (j: Justification, status: JustStatus) => {
    const note = prompt(status === 'rejected' ? t.refuseNote : t.approveNote, '')
    if (note === null) return                      // cancelled
    if (status === 'rejected' && !note.trim()) return
    setBusy(j.id)
    const { error } = await createClient().from('absence_justifications').update({
      status, review_note: note.trim().slice(0, 500) || null,
      reviewed_by: profile?.id, reviewed_at: new Date().toISOString(),
    }).eq('id', j.id)
    setBusy(null)
    if (!error) load(); else alert(t.error)
  }

  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(
    lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

  if (!profile) return null

  return (
    <div className="max-w-4xl mx-auto space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-white">{t.title}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit">
          {(['pending', 'all'] as Tab[]).map(k => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              {k === 'pending' ? t.pendingTab : t.allTab}
            </button>
          ))}
        </div>
      </div>

      {loading ? <div className="animate-pulse bg-slate-900 rounded-2xl h-32" />
      : items.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl py-14 text-center">
          <p className="text-slate-400">{tab === 'pending' ? t.noPending : t.nothing}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(j => (
            <div key={j.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {j.students?.name ?? '—'}
                    <span className="text-slate-500 font-normal"> · {j.students?.groups?.name ?? '—'} · {j.students?.massar_code}</span>
                  </p>
                  <p className="text-sm text-blue-300 mt-0.5">{periodLabel(j, lang)} · {t[j.reason_type]}</p>
                  {j.reason && <p className="text-sm text-slate-300 mt-1 whitespace-pre-line break-words">« {j.reason} »</p>}
                  <p className="text-xs text-slate-500 mt-1.5">
                    {covered[j.id] ?? 0} {t.absencesCovered} · {t.submitted} {fmtDay(j.created_at)}
                    {j.reviewed_at && <> · {t.reviewed} {fmtDay(j.reviewed_at)}</>}
                  </p>
                  {j.review_note && <p className="text-xs text-slate-400 mt-1"><span className="text-slate-500">{t.note} :</span> {j.review_note}</p>}
                </div>
                <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg ${statusBadge(j.status)}`}>{t[j.status]}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-3">
                {j.attachment_path && (
                  <button onClick={() => openCertificate(j.attachment_path!)}
                    className="text-xs font-medium text-blue-300 bg-blue-500/10 border border-blue-500/30 rounded-lg px-3 py-1.5">
                    📎 {t.viewFile}
                  </button>
                )}
                <div className="flex-1" />
                {j.status !== 'approved' && (
                  <button disabled={busy === j.id} onClick={() => review(j, 'approved')}
                    className="text-sm font-semibold text-white bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded-lg px-4 py-1.5">
                    ✓ {t.approve}
                  </button>
                )}
                {j.status !== 'rejected' && (
                  <button disabled={busy === j.id} onClick={() => review(j, 'rejected')}
                    className="text-sm font-semibold text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 disabled:opacity-50 rounded-lg px-4 py-1.5">
                    ✕ {t.refuse}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
