'use client'
// components/transport/StaffTab.tsx — drivers and accompagnatrices (role 'transport')

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { useTransportStore } from '@/stores/useTransportStore'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { archiveUser } from '@/lib/staff'
import { type Lang, type TransportStaff, T } from '@/lib/transport'
import { Badge, btnPrimary, card } from './ui'

export default function StaffTab({ lang }: { lang: Lang }) {
  const t = T[lang]
  const { staff, circuits, schoolId, load } = useTransportStore()
  const [toArchive, setToArchive] = useState<TransportStaff | null>(null)
  const [busy, setBusy] = useState(false)
  const active = staff.filter(s => !s.archived_at)

  const roleOf = (id: string) => {
    const asDriver = circuits.filter(c => c.driver_id === id).map(c => c.name)
    const asAtt    = circuits.filter(c => c.attendant_id === id).map(c => c.name)
    return { asDriver, asAtt }
  }

  const doArchive = async () => {
    if (!toArchive) return
    setBusy(true)
    const res = await archiveUser(toArchive.id)
    setBusy(false)
    setToArchive(null)
    if (!res.ok) { toast.error(res.error ?? t.error); return }
    if (schoolId) await load(schoolId)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-400">{t.staffHint}</p>
        <Link href="/dashboard/invitations" className={btnPrimary}>+ {t.inviteStaff}</Link>
      </div>
      {active.length === 0 && <p className={`${card} p-8 text-center text-sm text-slate-500`}>{t.noStaff}</p>}
      {active.length > 0 && (
        <div className={`${card} divide-y divide-slate-800`}>
          {active.map(s => {
            const { asDriver, asAtt } = roleOf(s.id)
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white"><bdi>{s.name}</bdi></p>
                  <p className="text-xs text-slate-400">
                    <bdi dir="ltr">{s.email}</bdi>{s.phone && <> · <bdi dir="ltr">{s.phone}</bdi></>}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {asDriver.map(n => <Badge key={'d' + n} tone="blue">{t.driver} · {n}</Badge>)}
                  {asAtt.map(n => <Badge key={'a' + n} tone="amber">{t.attendant} · {n}</Badge>)}
                </div>
                <button onClick={() => setToArchive(s)} className="text-xs text-slate-400 hover:text-red-400 px-2 py-1">{t.archive}</button>
              </div>
            )
          })}
        </div>
      )}
      <ConfirmDialog open={!!toArchive} title={`${t.confirmArchive} ${toArchive?.name ?? ''}`} message={t.archiveStaffMsg}
        confirmLabel={t.archive} cancelLabel={t.cancel} loading={busy}
        onConfirm={doArchive} onCancel={() => setToArchive(null)} />
    </div>
  )
}
