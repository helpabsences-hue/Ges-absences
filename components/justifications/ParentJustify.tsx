'use client'
// components/justifications/ParentJustify.tsx — parent: send a justification, see the ones sent

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import {
  type Lang, type Justification, type ReasonType, T, REASONS, MAX_DAYS, ACCEPTED_FILES,
  daysBetween, uploadCertificate, removeCertificate, openCertificate, statusBadge,
} from '@/lib/justifications'

const fmt = (d: string, lang: Lang) => new Date(d + 'T00:00:00').toLocaleDateString(
  lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short' })
export const periodLabel = (j: { date_from: string; date_to: string }, lang: Lang) =>
  j.date_from === j.date_to ? fmt(j.date_from, lang) : `${fmt(j.date_from, lang)} – ${fmt(j.date_to, lang)}`

// ── Form (modal) ───────────────────────────────────────────────────────────────
export function JustifyModal({ studentId, schoolId, parentId, date, lang = 'fr', onClose, onSent }: {
  studentId: string; schoolId: string; parentId: string; date: string; lang?: Lang
  onClose: () => void; onSent: () => void
}) {
  const t = T[lang]
  const [from, setFrom] = useState(date)
  const [to, setTo]     = useState(date)
  const [type, setType] = useState<ReasonType>('sick')
  const [reason, setReason] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState('')

  useEffect(() => { if (to < from) setTo(from) }, [from, to])

  const send = async () => {
    if (to < from) { setErr(t.badDates); return }
    if (daysBetween(from, to) > MAX_DAYS) { setErr(t.tooLong); return }
    setBusy(true); setErr('')
    let up: { path: string; name: string } | null = null
    try {
      if (file) up = await uploadCertificate(schoolId, studentId, file)
      const { error } = await createClient().from('absence_justifications').insert({
        school_id: schoolId, student_id: studentId, date_from: from, date_to: to,
        reason_type: type, reason: reason.trim().slice(0, 1000) || null,
        attachment_path: up?.path ?? null, attachment_name: up?.name ?? null,
        status: 'pending', submitted_by: parentId,
      })
      if (error) throw error
      onSent()
    } catch (e: any) {
      if (up) await removeCertificate(up.path)
      setErr(e?.message === 'size' ? t.fileTooBig : t.error)
      setBusy(false)
    }
  }

  const input = 'mt-1 w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !busy && onClose()}>
      <div className="w-full sm:max-w-md bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[92vh] overflow-y-auto"
        onClick={e => e.stopPropagation()} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <h3 className="text-base font-bold text-white">{t.report}</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs text-slate-400">{t.from}
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={input} /></label>
          <label className="block text-xs text-slate-400">{t.to}
            <input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} className={input} /></label>
        </div>
        <div>
          <p className="text-xs text-slate-400 mb-1">{t.reasonType}</p>
          <div className="grid grid-cols-2 gap-2">
            {REASONS.map(r => (
              <button key={r} type="button" onClick={() => setType(r)}
                className={`text-sm rounded-lg px-3 py-2 border transition ${type === r ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
                {t[r]}
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs text-slate-400">{t.reason}
          <textarea rows={3} maxLength={1000} value={reason} placeholder={t.reasonPh}
            onChange={e => setReason(e.target.value)} className={input + ' placeholder:text-slate-500'} /></label>
        <label className="block text-xs text-slate-400">{t.certificate}
          <input type="file" accept={ACCEPTED_FILES} onChange={e => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-white" />
          <span className="text-[11px] text-slate-500">{t.certHint}</span>
        </label>
        {err && <p className="text-xs text-red-400">{err}</p>}
        <div className="flex gap-2 pt-1">
          <button onClick={send} disabled={busy}
            className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl">
            {busy ? t.sending : t.send}
          </button>
          <button onClick={onClose} disabled={busy} className="px-4 text-sm text-slate-400 hover:text-white">{t.cancel}</button>
        </div>
      </div>
    </div>
  )
}

// ── List of the child's requests ───────────────────────────────────────────────
export function JustificationList({ items, parentId, lang = 'fr', onChanged }: {
  items: Justification[]; parentId: string; lang?: Lang; onChanged: () => void
}) {
  const t = T[lang]
  const [toDelete, setToDelete] = useState<Justification | null>(null)
  const remove = async (j: Justification) => {
    const { error } = await createClient().from('absence_justifications').delete().eq('id', j.id)
    setToDelete(null)
    if (!error) { await removeCertificate(j.attachment_path); onChanged() }
  }
  if (items.length === 0) return null
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="px-5 py-4 border-b border-slate-800">
        <h3 className="font-semibold text-white text-sm">📄 {t.sent}</h3>
      </div>
      <div className="divide-y divide-slate-800">
        {items.map(j => (
          <div key={j.id} className="px-5 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">{periodLabel(j, lang)} · {t[j.reason_type]}</p>
                {j.reason && <p className="text-xs text-slate-400 mt-0.5 break-words">{j.reason}</p>}
                {j.attachment_path && (
                  <button onClick={() => openCertificate(j.attachment_path!)} className="mt-1 text-xs text-blue-400 hover:text-blue-300">
                    📎 <span className="underline break-all">{j.attachment_name ?? t.viewFile}</span>
                  </button>
                )}
                {j.review_note && <p className="text-xs text-slate-300 mt-1"><span className="text-slate-500">{t.note} :</span> <bdi>{j.review_note}</bdi></p>}
              </div>
              <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg ${statusBadge(j.status)}`}>{t[j.status]}</span>
            </div>
            {j.status === 'pending' && j.submitted_by === parentId && (
              <button onClick={() => setToDelete(j)} className="mt-1 text-xs text-red-400/80 hover:text-red-400">{t.delete}</button>
            )}
          </div>
        ))}
      </div>
      <ConfirmDialog open={!!toDelete} title={t.confirmDelete} message={toDelete ? periodLabel(toDelete, lang) : ''}
        confirmLabel={t.delete} cancelLabel={t.cancel}
        onConfirm={() => toDelete && remove(toDelete)} onCancel={() => setToDelete(null)} />
    </div>
  )
}
