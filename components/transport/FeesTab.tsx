'use client'
// components/transport/FeesTab.tsx — transport fees: one payment per month (type 'transport'),
// same receipts as school fees, unpaid list with WhatsApp reminder

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useTransportStore } from '@/stores/useTransportStore'
import {
  type Payment, type PaymentMethod, PAYMENT_COLUMNS, SCHOOL_MONTHS, MONTH_NAMES, currentSchoolYear, previousSchoolYear,
  isMonthDue, fmtMAD, groupIntoReceipts, printReceipt, receiptNumber, whatsappLink,
} from '@/lib/payments'
import { localDate } from '@/lib/utils'
import { type Lang, type Assignment, T, feeOf } from '@/lib/transport'
import { Modal, Field, Badge, inp, inpInline, btnPrimary, btnGhost, card } from './ui'

type Cell = 'paid' | 'unpaid' | 'upcoming' | 'na'

// A month counts only from the month the student started using transport
function cellOf(month: number, a: Assignment, paid: Set<number>, schoolYear: string): Cell {
  if (paid.has(month)) return 'paid'
  const start = parseInt(schoolYear.split('-')[0], 10)
  const first = new Date(month >= 9 ? start : start + 1, month - 1, 1)
  if (a.created_at) {
    const c = new Date(a.created_at)
    if (first < new Date(c.getFullYear(), c.getMonth(), 1)) return 'na'
  }
  return isMonthDue(month, schoolYear) ? 'unpaid' : 'upcoming'
}

export default function FeesTab({ lang }: { lang: Lang }) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { schoolId, assignments, circuits, students, groups } = useTransportStore()
  const thisYear = currentSchoolYear()
  const [schoolYear, setSchoolYear] = useState(thisYear)
  const [payments, setPayments] = useState<Payment[]>([])
  const [circuitFilter, setCircuitFilter] = useState('')
  const [view, setView] = useState<'grid' | 'unpaid'>('grid')
  const [open, setOpen] = useState<string | null>(null)   // student id

  const schoolName = profile?.schools?.name ?? ''
  const byId = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students])
  const groupName = useMemo(() => Object.fromEntries(groups.map(g => [g.id, g.name])), [groups])

  const load = useCallback(async () => {
    if (!schoolId) return
    const out: Payment[] = []
    for (let a = 0; ; a += 1000) {
      const { data, error } = await createClient().from('payments').select(PAYMENT_COLUMNS)
        .eq('school_id', schoolId).eq('school_year', schoolYear).eq('type', 'transport').range(a, a + 999)
      if (error) { toast.error(error.message); return }
      out.push(...((data ?? []) as any[]).map(x => ({ ...x, amount: Number(x.amount) })))
      if (!data || data.length < 1000) break
    }
    setPayments(out)
  }, [schoolId, schoolYear])
  useEffect(() => { load() }, [load])

  const paidBy = useMemo(() => {
    const m: Record<string, Set<number>> = {}
    payments.forEach(p => { (m[p.student_id] ??= new Set()).add(p.month ?? 0) })
    return m
  }, [payments])

  const rows = useMemo(() => assignments
    .filter(a => byId[a.student_id] && (!circuitFilter || a.circuit_id === circuitFilter))
    .sort((a, b) => byId[a.student_id].name.localeCompare(byId[b.student_id].name)), [assignments, byId, circuitFilter])

  const unpaid = useMemo(() => rows.map(a => {
    const months = SCHOOL_MONTHS.filter(m => cellOf(m, a, paidBy[a.student_id] ?? new Set(), schoolYear) === 'unpaid')
    const fee = feeOf(a, circuits.find(c => c.id === a.circuit_id))
    return { a, months, amount: months.length * fee }
  }).filter(r => r.months.length > 0), [rows, paidBy, schoolYear, circuits])

  const collected = payments.filter(p => !circuitFilter || rows.some(r => r.student_id === p.student_id)).reduce((s, p) => s + p.amount, 0)
  const due = unpaid.reduce((s, r) => s + r.amount, 0)

  const cellCls: Record<Cell, string> = {
    paid: 'bg-green-500/20 text-green-300', unpaid: 'bg-red-500/15 text-red-300', upcoming: 'bg-slate-800 text-slate-600', na: 'text-slate-700',
  }

  const remindText = (r: typeof unpaid[number]) => {
    const s = byId[r.a.student_id]
    return t.remindMsg.replace('{parent}', s.parent_name ?? '').replace('{student}', s.name)
      .replace('{months}', r.months.map(m => MONTH_NAMES[lang][m]).join(', ')).replace('{amount}', fmtMAD(r.amount)).replace('{school}', schoolName)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={schoolYear} onChange={e => setSchoolYear(e.target.value)} className={inpInline} aria-label={t.schoolYear}>
          {[thisYear, previousSchoolYear(thisYear)].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={circuitFilter} onChange={e => setCircuitFilter(e.target.value)} className={inpInline}>
          <option value="">{t.circuit} : {t.all}</option>
          {circuits.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="flex bg-slate-800 rounded-lg p-0.5">
          {(['grid', 'unpaid'] as const).map(v => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1.5 text-xs rounded-md ${view === v ? 'bg-blue-600 text-white' : 'text-slate-300'}`}>
              {v === 'grid' ? t.fees : `${t.unpaid} (${unpaid.length})`}
            </button>
          ))}
        </div>
        <div className="flex gap-2 ms-auto">
          <Badge tone="green">{t.totalCollected} : <bdi dir="ltr">{fmtMAD(collected)}</bdi></Badge>
          <Badge tone="red">{t.unpaid} : <bdi dir="ltr">{fmtMAD(due)}</bdi></Badge>
        </div>
      </div>

      {rows.length === 0 && <p className={`${card} p-6 text-center text-sm text-slate-500`}>{t.noStudents}</p>}

      {view === 'grid' && rows.length > 0 && (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="px-3 py-2 text-start">{t.student}</th>
                {SCHOOL_MONTHS.map(m => <th key={m} className="px-1 py-2">{MONTH_NAMES[lang][m]}</th>)}
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map(a => {
                const s = byId[a.student_id]
                const paid = paidBy[a.student_id] ?? new Set<number>()
                return (
                  <tr key={a.student_id}>
                    <td className="px-3 py-2">
                      <p className="text-white text-sm"><bdi>{s.name}</bdi></p>
                      <p className="text-[11px] text-slate-500">{circuits.find(c => c.id === a.circuit_id)?.name} · <bdi dir="ltr">{fmtMAD(feeOf(a, circuits.find(c => c.id === a.circuit_id)))}</bdi>{t.perMonth}</p>
                    </td>
                    {SCHOOL_MONTHS.map(m => {
                      const c = cellOf(m, a, paid, schoolYear)
                      return <td key={m} className="px-0.5 py-2 text-center">
                        <span className={`inline-block w-7 h-6 leading-6 rounded ${cellCls[c]}`}>{c === 'paid' ? '✓' : c === 'unpaid' ? '!' : c === 'na' ? '' : '·'}</span>
                      </td>
                    })}
                    <td className="px-2 py-2"><button onClick={() => setOpen(a.student_id)} className="text-xs text-blue-400 hover:text-blue-300 whitespace-nowrap">{t.collect}</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === 'unpaid' && unpaid.length > 0 && (
        <div className={`${card} divide-y divide-slate-800`}>
          {unpaid.map(r => {
            const s = byId[r.a.student_id]
            const link = s.parent_phone ? whatsappLink(s.parent_phone, remindText(r)) : null
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white"><bdi>{s.name}</bdi> <span className="text-xs text-slate-500">· {groupName[s.group_id ?? ''] ?? ''}</span></p>
                  <p className="text-xs text-red-300">{r.months.map(m => MONTH_NAMES[lang][m]).join(', ')} · <bdi dir="ltr">{fmtMAD(r.amount)}</bdi></p>
                </div>
                {link && <a href={link} target="_blank" rel="noopener noreferrer" className="text-xs bg-green-600/20 text-green-300 hover:bg-green-600/30 px-3 py-1.5 rounded-lg">{t.remind}</a>}
                <button onClick={() => setOpen(s.id)} className="text-xs text-blue-400 hover:text-blue-300">{t.collect}</button>
              </div>
            )
          })}
        </div>
      )}

      {open && byId[open] && (
        <CollectModal lang={lang} studentId={open} schoolYear={schoolYear} onClose={() => setOpen(null)}
          payments={payments.filter(p => p.student_id === open)}
          onSaved={ps => setPayments(prev => [...prev, ...ps])} />
      )}
    </div>
  )
}

function CollectModal({ lang, studentId, schoolYear, payments, onClose, onSaved }: {
  lang: Lang; studentId: string; schoolYear: string; payments: Payment[]; onClose: () => void; onSaved: (ps: Payment[]) => void
}) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { schoolId, assignments, circuits, students, groups } = useTransportStore()
  const s = students.find(x => x.id === studentId)!
  const a = assignments.find(x => x.student_id === studentId)
  const fee = a ? feeOf(a, circuits.find(c => c.id === a.circuit_id)) : 0
  const paid = new Set(payments.map(p => p.month))
  const [months, setMonths] = useState<number[]>(() => {
    const first = SCHOOL_MONTHS.find(m => !paid.has(m) && isMonthDue(m, schoolYear))
    return first ? [first] : []
  })
  const [amount, setAmount] = useState(fee ? String(fee) : '')
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [date, setDate] = useState(localDate())
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const receipts = groupIntoReceipts(payments)
  const groupName = groups.find(g => g.id === s.group_id)?.name

  const receipt = (ps: Payment[]) => printReceipt({ lang, schoolName: profile?.schools?.name ?? '', studentName: s.name,
    massarCode: s.massar_code ?? undefined, groupName, payments: ps })

  const submit = async () => {
    if (months.length === 0) { toast.error(t.selectMonths); return }
    if (!(Number(amount) > 0)) { toast.error(t.enterAmount); return }
    setSaving(true)
    const rows = [...months].sort((x, y) => SCHOOL_MONTHS.indexOf(x) - SCHOOL_MONTHS.indexOf(y)).map(m => ({
      school_id: schoolId, student_id: studentId, school_year: schoolYear, type: 'transport', month: m,
      amount: Number(amount), method, paid_at: date, note: note.trim() || null, recorded_by: profile?.id,
    }))
    const { data, error } = await createClient().from('payments').insert(rows).select(PAYMENT_COLUMNS)
    setSaving(false)
    if (error) { toast.error(error.code === '23505' ? t.alreadyPaid : `${t.error}: ${error.message}`); return }
    const saved = ((data ?? []) as any[]).map(x => ({ ...x, amount: Number(x.amount) })) as Payment[]
    onSaved(saved)
    toast.success(t.saved)
    receipt(saved)
    onClose()
  }

  return (
    <Modal title={`${t.fees} — ${s.name}`} onClose={onClose} rtl={lang === 'ar'}>
      <Field label={t.months}>
        <div className="grid grid-cols-5 gap-1.5">
          {SCHOOL_MONTHS.map(m => {
            const isPaid = paid.has(m), on = months.includes(m)
            return (
              <button key={m} disabled={isPaid} onClick={() => setMonths(on ? months.filter(x => x !== m) : [...months, m])}
                className={`text-xs py-2 rounded-lg border ${isPaid ? 'bg-green-500/10 border-green-500/20 text-green-400' : on ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
                {MONTH_NAMES[lang][m]}{isPaid && ' ✓'}
              </button>
            )
          })}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t.amount}${t.perMonth}`}>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" className={inp} />
        </Field>
        <Field label={t.method}>
          <select value={method} onChange={e => setMethod(e.target.value as PaymentMethod)} className={inp}>
            {(['cash', 'virement', 'cheque'] as const).map(m => <option key={m} value={m}>{t[m]}</option>)}
          </select>
        </Field>
        <Field label={t.date}><input type="date" value={date} onChange={e => setDate(e.target.value)} className={inp} /></Field>
        <Field label={t.note}><input value={note} onChange={e => setNote(e.target.value)} maxLength={200} className={inp} /></Field>
      </div>
      <p className="text-sm text-slate-300">Total : <bdi dir="ltr" className="font-semibold text-white">{fmtMAD((Number(amount) || 0) * months.length)}</bdi></p>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className={btnGhost}>{t.cancel}</button>
        <button onClick={submit} disabled={saving} className={btnPrimary}>{t.collect}</button>
      </div>
      {receipts.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-slate-800">
          <p className="text-xs text-slate-400">{t.receipts}</p>
          {receipts.map(r => (
            <button key={r[0].id} onClick={() => receipt(r)} className="w-full flex justify-between text-xs text-slate-300 hover:text-white bg-slate-800/50 rounded-lg px-3 py-2">
              <span><bdi dir="ltr">{receiptNumber(r[0].id)}</bdi> · {r.map(p => MONTH_NAMES[lang][p.month ?? 0]).join(', ')}</span>
              <bdi dir="ltr">{fmtMAD(r.reduce((x, p) => x + p.amount, 0))}</bdi>
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}
