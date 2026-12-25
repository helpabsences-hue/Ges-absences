'use client'
// components/transport/VehiclesTab.tsx — vehicles with their document expiry dates

import { useState } from 'react'
import { useTransportStore } from '@/stores/useTransportStore'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { type Lang, type Vehicle, type DocKey, T, DOCS, expiry } from '@/lib/transport'
import { Modal, Field, Badge, inp, btnPrimary, btnGhost, card } from './ui'

const EMPTY = { name: '', plate: '', seats: '20', insurance_until: '', technical_until: '', authorization_until: '', notes: '' }

export function docLabel(t: Record<string, string>, d: DocKey) {
  return d === 'insurance_until' ? t.insurance : d === 'technical_until' ? t.technical : t.authorization
}

export function ExpiryBadge({ date, lang }: { date: string | null; lang: Lang }) {
  const t = T[lang]
  const e = expiry(date)
  const d = date ? new Date(date + 'T00:00:00').toLocaleDateString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR') : ''
  if (e === 'none') return <Badge tone="slate">{t.missing}</Badge>
  return <Badge tone={e === 'expired' ? 'red' : e === 'soon' ? 'amber' : 'green'}>
    {e === 'expired' ? t.expired : e === 'soon' ? t.soon : t.ok} · <bdi dir="ltr">{d}</bdi>
  </Badge>
}

export default function VehiclesTab({ lang }: { lang: Lang }) {
  const t = T[lang]
  const { vehicles, circuits, saveVehicle, archiveVehicle } = useTransportStore()
  const [form, setForm] = useState<(typeof EMPTY & { id?: string }) | null>(null)
  const [saving, setSaving] = useState(false)
  const [toArchive, setToArchive] = useState<Vehicle | null>(null)
  const active = vehicles.filter(v => !v.archived_at)

  const open = (v?: Vehicle) => setForm(v ? {
    id: v.id, name: v.name, plate: v.plate ?? '', seats: String(v.seats), notes: v.notes ?? '',
    insurance_until: v.insurance_until ?? '', technical_until: v.technical_until ?? '', authorization_until: v.authorization_until ?? '',
  } : { ...EMPTY })

  const submit = async () => {
    if (!form || !form.name.trim()) return
    setSaving(true)
    const ok = await saveVehicle({ ...form, seats: Math.min(100, Math.max(1, Number(form.seats) || 20)) })
    setSaving(false)
    if (ok) setForm(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button onClick={() => open()} className={btnPrimary}>+ {t.newVehicle}</button>
      </div>
      {active.length === 0 && <p className={`${card} p-8 text-center text-sm text-slate-500`}>{t.noVehicles}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {active.map(v => {
          const used = circuits.filter(c => c.vehicle_id === v.id)
          return (
            <div key={v.id} className={`${card} p-4 space-y-3`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{v.name}</p>
                  <p className="text-xs text-slate-400">
                    {v.plate && <bdi dir="ltr" className="font-mono">{v.plate}</bdi>}{v.plate && ' · '}{v.seats} {t.seats.toLowerCase()}
                    {used.length > 0 && <> · {used.map(c => c.name).join(', ')}</>}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => open(v)} className="text-xs text-blue-400 hover:text-blue-300 px-2 py-1">{t.edit}</button>
                  <button onClick={() => setToArchive(v)} className="text-xs text-slate-400 hover:text-red-400 px-2 py-1">{t.archive}</button>
                </div>
              </div>
              <div className="space-y-1.5">
                {DOCS.map(d => (
                  <div key={d} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">{docLabel(t, d)}</span>
                    <ExpiryBadge date={v[d]} lang={lang} />
                  </div>
                ))}
              </div>
              {v.notes && <p className="text-xs text-slate-500 whitespace-pre-line">{v.notes}</p>}
            </div>
          )
        })}
      </div>

      {form && (
        <Modal title={form.id ? form.name : t.newVehicle} onClose={() => setForm(null)} rtl={lang === 'ar'}>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Field label={t.vehicleName}>
              <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={t.vehicleNamePh} maxLength={60} className={inp} />
            </Field></div>
            <Field label={t.plate}>
              <input value={form.plate} onChange={e => setForm({ ...form, plate: e.target.value })} maxLength={20} dir="ltr" className={inp} />
            </Field>
            <Field label={t.seats}>
              <input value={form.seats} onChange={e => setForm({ ...form, seats: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={inp} />
            </Field>
            {DOCS.map(d => (
              <div key={d} className="col-span-2"><Field label={`${docLabel(t, d)} — ${t.validUntil}`}>
                <input type="date" value={form[d]} onChange={e => setForm({ ...form, [d]: e.target.value })} className={inp} />
              </Field></div>
            ))}
            <div className="col-span-2"><Field label={t.notes}>
              <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} maxLength={500} rows={2} className={inp} />
            </Field></div>
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setForm(null)} className={btnGhost}>{t.cancel}</button>
            <button onClick={submit} disabled={saving || !form.name.trim()} className={btnPrimary}>{t.save}</button>
          </div>
        </Modal>
      )}

      <ConfirmDialog open={!!toArchive} title={`${t.confirmArchive} ${toArchive?.name ?? ''}`} message={t.archiveVehicleMsg}
        confirmLabel={t.archive} cancelLabel={t.cancel}
        onConfirm={async () => { if (toArchive) await archiveVehicle(toArchive.id); setToArchive(null) }}
        onCancel={() => setToArchive(null)} />
    </div>
  )
}
