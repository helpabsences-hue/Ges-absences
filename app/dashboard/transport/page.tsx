'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/transport/page.tsx — TRANSPORT SCOLAIRE: today's trips, circuits & stops,
// students on each circuit, vehicles (document expiry), drivers / accompagnatrices, transport fees

import { useEffect, useState } from 'react'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useTransportStore } from '@/stores/useTransportStore'
import { type Lang, T, vehicleAlerts } from '@/lib/transport'
import TodayTab from '@/components/transport/TodayTab'
import CircuitsTab from '@/components/transport/CircuitsTab'
import StudentsTab from '@/components/transport/StudentsTab'
import VehiclesTab from '@/components/transport/VehiclesTab'
import StaffTab from '@/components/transport/StaffTab'
import FeesTab from '@/components/transport/FeesTab'

type Tab = 'today' | 'circuits' | 'students' | 'vehicles' | 'staff' | 'fees'

export default function TransportPage() {
  const { language } = useSettingsStore()
  const lang = (language || 'fr') as Lang
  const t = T[lang]
  const { profile } = useAuthStore()
  const { load, loading, loaded, vehicles, circuits, assignments, staff } = useTransportStore()
  const [tab, setTab] = useState<Tab>('today')
  const schoolId = profile?.school_id

  useEffect(() => { if (schoolId) load(schoolId) }, [schoolId, load])

  // No circuit yet: start where the setup is
  useEffect(() => {
    if (loaded && circuits.length === 0) setTab(x => x === 'today' ? 'circuits' : x)
  }, [loaded])   // eslint-disable-line react-hooks/exhaustive-deps

  const alerts = vehicleAlerts(vehicles).length
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'today',    label: t.tabToday },
    { id: 'circuits', label: t.tabCircuits, badge: circuits.length },
    { id: 'students', label: t.tabStudents, badge: assignments.length },
    { id: 'vehicles', label: t.tabVehicles, badge: alerts || undefined },
    { id: 'staff',    label: t.tabStaff, badge: staff.filter(s => !s.archived_at).length },
    { id: 'fees',     label: t.tabFees },
  ]

  return (
    <div className="max-w-6xl mx-auto space-y-5" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-white">🚌 {t.title}</h1>
        <p className="text-sm text-slate-400">{t.subtitle}</p>
      </div>

      <div className="flex gap-1 overflow-x-auto bg-slate-900 border border-slate-800 rounded-xl p-1">
        {tabs.map(x => (
          <button key={x.id} onClick={() => setTab(x.id)}
            className={`px-3 sm:px-4 py-2 text-sm rounded-lg whitespace-nowrap transition flex items-center gap-1.5
              ${tab === x.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`}>
            {x.label}
            {x.badge ? <span className={`text-[10px] px-1.5 rounded-full ${x.id === 'vehicles' ? 'bg-amber-500 text-black' : 'bg-slate-700 text-slate-200'}`}>{x.badge}</span> : null}
          </button>
        ))}
      </div>

      {!loaded ? (
        <p className="text-sm text-slate-500 py-10 text-center">…</p>
      ) : (
        <>
          {tab === 'today'    && <TodayTab lang={lang} onGoVehicles={() => setTab('vehicles')} />}
          {tab === 'circuits' && <CircuitsTab lang={lang} />}
          {tab === 'students' && <StudentsTab lang={lang} />}
          {tab === 'vehicles' && <VehiclesTab lang={lang} />}
          {tab === 'staff'    && <StaffTab lang={lang} />}
          {tab === 'fees'     && <FeesTab lang={lang} />}
        </>
      )}
    </div>
  )
}
