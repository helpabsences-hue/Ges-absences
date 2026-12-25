'use client'
// components/transport/CircuitsTab.tsx — circuits: vehicle, driver, accompagnatrice, fee,
// ordered stops with morning / evening times, printable list for the driver

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useTransportStore } from '@/stores/useTransportStore'
import { useAuthStore } from '@/stores/useAuthStore'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { fmtMAD } from '@/lib/payments'
import { type Lang, type Circuit, type Stop, T, hm, printCircuitList } from '@/lib/transport'
import { Modal, Field, Badge, inp, btnPrimary, btnGhost, card } from './ui'

type Form = { id?: string; name: string; vehicle_id: string; driver_id: string; attendant_id: string; monthly_fee: string }

function StopsEditor({ circuit, lang }: { circuit: Circuit; lang: Lang }) {
  const t = T[lang]
  const { stops, assignments, addStop, updateStop, moveStop, removeStop } = useTransportStore()
  const list = stops.filter(s => s.circuit_id === circuit.id).sort((a, b) => a.position - b.position)
  const [name, setName] = useState(''), [m, setM] = useState(''), [e, setE] = useState('')
  const [edit, setEdit] = useState<Stop | null>(null)
  const [toRemove, setToRemove] = useState<Stop | null>(null)
  const count = (id: string) => assignments.filter(a => a.morning_stop_id === id || a.evening_stop_id === id).length
  const small = 'bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-sm text-white'

  return (
    <div className="space-y-2">
      {list.length === 0 && <p className="text-xs text-slate-500">{t.needStops}</p>}
      <ol className="space-y-1">
        {list.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2 bg-slate-800/50 rounded-lg px-2 py-1.5">
            <span className="w-5 h-5 shrink-0 rounded-full bg-blue-600/20 text-blue-300 text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
            {edit?.id === s.id ? (
              <>
                <input value={edit.name} onChange={ev => setEdit({ ...edit, name: ev.target.value })} maxLength={80} className={small + ' flex-1 min-w-0'} />
                <input type="time" value={hm(edit.morning_time)} onChange={ev => setEdit({ ...edit, morning_time: ev.target.value })} className={small + ' w-[112px]'} aria-label={t.morningTime} />
                <input type="time" value={hm(edit.evening_time)} onChange={ev => setEdit({ ...edit, evening_time: ev.target.value })} className={small + ' w-[112px]'} aria-label={t.eveningTime} />
                <button onClick={async () => { if (edit.name.trim() && await updateStop(s.id, edit)) setEdit(null) }} className="text-xs text-green-400 px-1">{t.save}</button>
              </>
            ) : (
              <>
                <button onClick={() => setEdit(s)} className="flex-1 min-w-0 text-start text-sm text-white truncate"><bdi>{s.name}</bdi>
                  {count(s.id) > 0 && <span className="text-xs text-slate-500"> · {count(s.id)}</span>}</button>
                <span className="text-[11px] text-slate-400 whitespace-nowrap" dir="ltr">{hm(s.morning_time) || '--:--'} / {hm(s.evening_time) || '--:--'}</span>
                <button onClick={() => moveStop(s.id, -1)} disabled={i === 0} className="text-slate-400 disabled:opacity-20 px-1" aria-label={t.up}>↑</button>
                <button onClick={() => moveStop(s.id, 1)} disabled={i === list.length - 1} className="text-slate-400 disabled:opacity-20 px-1" aria-label={t.down}>↓</button>
                <button onClick={() => setToRemove(s)} className="text-slate-500 hover:text-red-400 px-1" aria-label={t.remove}>×</button>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <input value={name} onChange={ev => setName(ev.target.value)} placeholder={t.stopNamePh} maxLength={80} className={small + ' flex-1 min-w-[140px]'} aria-label={t.stopName} />
        <input type="time" value={m} onChange={ev => setM(ev.target.value)} className={small + ' w-[112px]'} aria-label={t.morningTime} title={t.morningTime} />
        <input type="time" value={e} onChange={ev => setE(ev.target.value)} className={small + ' w-[112px]'} aria-label={t.eveningTime} title={t.eveningTime} />
        <button disabled={!name.trim()} onClick={async () => { if (await addStop(circuit.id, name, m, e)) { setName(''); setM(''); setE('') } }}
          className="bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-semibold px-3 py-2 rounded-lg">{t.addStop}</button>
      </div>
      <p className="text-[11px] text-slate-500">{t.morningTime} / {t.eveningTime}</p>
      <ConfirmDialog open={!!toRemove} title={`${t.remove} : ${toRemove?.name ?? ''}`} message={t.removeStopMsg}
        confirmLabel={t.remove} cancelLabel={t.cancel}
        onConfirm={async () => { if (toRemove) await removeStop(toRemove.id); setToRemove(null) }} onCancel={() => setToRemove(null)} />
    </div>
  )
}

export default function CircuitsTab({ lang }: { lang: Lang }) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { circuits, vehicles, staff, stops, assignments, students, groups, saveCircuit, archiveCircuit } = useTransportStore()
  const [form, setForm] = useState<Form | null>(null)
  const [saving, setSaving] = useState(false)
  const [toArchive, setToArchive] = useState<Circuit | null>(null)

  const activeVehicles = vehicles.filter(v => !v.archived_at)
  const activeStaff = staff.filter(s => !s.archived_at)
  const byId = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students])
  const groupName = useMemo(() => Object.fromEntries(groups.map(g => [g.id, g.name])), [groups])
  const staffName = (id: string | null) => {
    const s = staff.find(x => x.id === id)
    return s ? (s.archived_at ? `${s.name} (${t.archived})` : s.name) : t.none
  }

  const open = (c?: Circuit) => setForm(c ? {
    id: c.id, name: c.name, vehicle_id: c.vehicle_id ?? '', driver_id: c.driver_id ?? '', attendant_id: c.attendant_id ?? '',
    monthly_fee: c.monthly_fee ? String(c.monthly_fee) : '',
  } : { name: '', vehicle_id: '', driver_id: '', attendant_id: '', monthly_fee: '' })

  const submit = async () => {
    if (!form?.name.trim()) return
    setSaving(true)
    const id = await saveCircuit({ ...form, monthly_fee: Number(form.monthly_fee) || 0 })
    setSaving(false)
    if (id) setForm(null)
  }

  const print = (c: Circuit) => {
    const ok = printCircuitList({
      lang, schoolName: profile?.schools?.name ?? '', circuit: c,
      vehicle: vehicles.find(v => v.id === c.vehicle_id), driver: staff.find(s => s.id === c.driver_id),
      attendant: staff.find(s => s.id === c.attendant_id), stops: stops.filter(s => s.circuit_id === c.id),
      assignments: assignments.filter(a => a.circuit_id === c.id).sort((a, b) => (byId[a.student_id]?.name ?? '').localeCompare(byId[b.student_id]?.name ?? '')),
      students: byId, groupName,
    })
    if (!ok) toast.error(t.popup)
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => open()} className={btnPrimary}>+ {t.newCircuit}</button>
      </div>
      {circuits.length === 0 && <p className={`${card} p-8 text-center text-sm text-slate-500`}>{t.noCircuits}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {circuits.map(c => {
          const v = vehicles.find(x => x.id === c.vehicle_id)
          const n = assignments.filter(a => a.circuit_id === c.id).length
          const over = v && n > v.seats
          return (
            <div key={c.id} className={`${card} p-4 space-y-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{c.name}</p>
                  <p className="text-xs text-slate-400">
                    {v ? <>{v.name}{v.plate && <> · <bdi dir="ltr">{v.plate}</bdi></>}</> : `${t.vehicle} : ${t.none}`}
                    {c.monthly_fee > 0 && <> · <bdi dir="ltr">{fmtMAD(c.monthly_fee)}</bdi>{t.perMonth}</>}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => print(c)} className="text-xs text-slate-300 hover:text-white px-2 py-1">🖨 {t.print}</button>
                  <button onClick={() => open(c)} className="text-xs text-blue-400 hover:text-blue-300 px-2 py-1">{t.edit}</button>
                  <button onClick={() => setToArchive(c)} className="text-xs text-slate-400 hover:text-red-400 px-2 py-1">{t.archive}</button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-800/50 rounded-lg px-2 py-1.5"><span className="text-slate-500">{t.driver}</span><p className="text-white truncate"><bdi>{staffName(c.driver_id)}</bdi></p></div>
                <div className="bg-slate-800/50 rounded-lg px-2 py-1.5"><span className="text-slate-500">{t.attendant}</span><p className="text-white truncate"><bdi>{staffName(c.attendant_id)}</bdi></p></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone={over ? 'red' : 'blue'}>{n}{v ? ` / ${v.seats}` : ''} {t.students.toLowerCase()}</Badge>
                {over && <Badge tone="red">{t.overCapacity}</Badge>}
              </div>
              <StopsEditor circuit={c} lang={lang} />
            </div>
          )
        })}
      </div>

      {form && (
        <Modal title={form.id ? form.name : t.newCircuit} onClose={() => setForm(null)} rtl={lang === 'ar'}>
          <Field label={t.circuitName}>
            <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={t.circuitNamePh} maxLength={60} className={inp} />
          </Field>
          <Field label={t.vehicle}>
            <select value={form.vehicle_id} onChange={e => setForm({ ...form, vehicle_id: e.target.value })} className={inp}>
              <option value="">{t.none}</option>
              {activeVehicles.map(v => <option key={v.id} value={v.id}>{v.name}{v.plate ? ` (${v.plate})` : ''} · {v.seats} {t.seats.toLowerCase()}</option>)}
            </select>
          </Field>
          <Field label={t.driver}>
            <select value={form.driver_id} onChange={e => setForm({ ...form, driver_id: e.target.value })} className={inp}>
              <option value="">{t.none}</option>
              {activeStaff.map(s => <option key={s.id} value={s.id}>{'\u2068' + s.name + '\u2069'}</option>)}
            </select>
          </Field>
          <Field label={t.attendant}>
            <select value={form.attendant_id} onChange={e => setForm({ ...form, attendant_id: e.target.value })} className={inp}>
              <option value="">{t.none}</option>
              {activeStaff.map(s => <option key={s.id} value={s.id}>{'\u2068' + s.name + '\u2069'}</option>)}
            </select>
          </Field>
          {activeStaff.length === 0 && <p className="text-xs text-amber-400">{t.noStaff}</p>}
          <Field label={t.monthlyFee}>
            <input value={form.monthly_fee} onChange={e => setForm({ ...form, monthly_fee: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" className={inp} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setForm(null)} className={btnGhost}>{t.cancel}</button>
            <button onClick={submit} disabled={saving || !form.name.trim()} className={btnPrimary}>{t.save}</button>
          </div>
        </Modal>
      )}

      <ConfirmDialog open={!!toArchive} title={`${t.confirmArchive} ${toArchive?.name ?? ''}`} message={t.archiveCircuitMsg}
        confirmLabel={t.archive} cancelLabel={t.cancel}
        onConfirm={async () => { if (toArchive) await archiveCircuit(toArchive.id); setToArchive(null) }}
        onCancel={() => setToArchive(null)} />
    </div>
  )
}
