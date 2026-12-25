'use client'
// components/transport/TodayTab.tsx — today's trips for the director: who is on board, dropped,
// absent; parents' notices; incidents; children who got on the bus but are absent in class

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useTransportStore } from '@/stores/useTransportStore'
import { localDate } from '@/lib/utils'
import {
  type Lang, type Trip, type Check, type Incident, type Notice, type Direction, type IncidentKind,
  T, INCIDENT_COLUMNS, clock, vehicleAlerts,
} from '@/lib/transport'
import { docLabel } from './VehiclesTab'
import { Modal, Field, Badge, inp, btnPrimary, btnGhost, card } from './ui'

const KINDS: IncidentKind[] = ['delay', 'breakdown', 'accident', 'behaviour', 'other']

export default function TodayTab({ lang, onGoVehicles }: { lang: Lang; onGoVehicles: () => void }) {
  const t = T[lang]
  const { profile } = useAuthStore()
  const { schoolId, circuits, assignments, students, vehicles } = useTransportStore()
  const [trips, setTrips] = useState<Trip[]>([])
  const [checks, setChecks] = useState<Check[]>([])
  const [notices, setNotices] = useState<Notice[]>([])
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [absentInClass, setAbsentInClass] = useState<Set<string>>(new Set())
  const [updated, setUpdated] = useState<Date | null>(null)
  const [report, setReport] = useState<{ circuit_id: string; kind: IncidentKind; delay: string; message: string } | null>(null)
  const today = localDate()
  const byId = useMemo(() => Object.fromEntries(students.map(s => [s.id, s])), [students])

  const load = useCallback(async () => {
    if (!schoolId) return
    const sb = createClient()
    const [tr, no, inc] = await Promise.all([
      sb.from('transport_trips').select('id, circuit_id, trip_date, direction, status, started_at, ended_at').eq('school_id', schoolId).eq('trip_date', today),
      sb.from('transport_notices').select('id, student_id, notice_date, direction, note').eq('school_id', schoolId).eq('notice_date', today),
      sb.from('transport_incidents').select(INCIDENT_COLUMNS).eq('school_id', schoolId).gte('created_at', new Date(today + 'T00:00:00').toISOString()).order('created_at', { ascending: false }),
    ])
    const tripRows = (tr.data ?? []) as Trip[]
    let checkRows: Check[] = []
    if (tripRows.length) {
      const { data } = await sb.from('transport_checks').select('trip_id, student_id, status, boarded_at, dropped_at').in('trip_id', tripRows.map(x => x.id))
      checkRows = (data ?? []) as Check[]
    }
    // Got on the morning bus → absent in class today?
    const morningIds = new Set(tripRows.filter(x => x.direction === 'morning').map(x => x.id))
    const rode = [...new Set(checkRows.filter(c => morningIds.has(c.trip_id) && c.status !== 'absent').map(c => c.student_id))]
    const absent = new Set<string>()
    for (let i = 0; i < rode.length; i += 200) {
      const { data } = await sb.from('attendance').select('student_id, class_sessions!inner(session_date)')
        .eq('status', 'absent').eq('class_sessions.session_date', today).in('student_id', rode.slice(i, i + 200))
      ;(data ?? []).forEach((r: any) => absent.add(r.student_id))
    }
    setTrips(tripRows); setChecks(checkRows); setNotices((no.data ?? []) as Notice[])
    setIncidents((inc.data ?? []) as Incident[]); setAbsentInClass(absent); setUpdated(new Date())
  }, [schoolId, today])

  useEffect(() => {
    load()
    const id = setInterval(load, 60_000)
    return () => clearInterval(id)
  }, [load])

  const alerts = vehicleAlerts(vehicles)

  const sendReport = async () => {
    if (!report || !schoolId || !profile || !report.message.trim()) return
    const { data, error } = await createClient().from('transport_incidents').insert({
      school_id: schoolId, circuit_id: report.circuit_id, kind: report.kind, message: report.message.trim(),
      delay_minutes: report.kind === 'delay' && Number(report.delay) > 0 ? Number(report.delay) : null, created_by: profile.id,
    }).select(INCIDENT_COLUMNS).single()
    if (error) { toast.error(error.message); return }
    setIncidents(prev => [data as Incident, ...prev])
    setReport(null)
    toast.success(t.saved)
  }

  const status = (cid: string, dir: Direction) => {
    const trip = trips.find(x => x.circuit_id === cid && x.direction === dir)
    const riders = assignments.filter(a => a.circuit_id === cid && byId[a.student_id])
    const cs = trip ? checks.filter(c => c.trip_id === trip.id) : []
    const count = (s: string) => cs.filter(c => c.status === s).length
    const notice = notices.filter(n => riders.some(r => r.student_id === n.student_id) && (n.direction === dir || n.direction === 'both')).length
    return { trip, total: riders.length, boarded: count('boarded'), dropped: count('dropped'), absent: count('absent'),
      pending: Math.max(0, riders.length - cs.length), notice }
  }

  return (
    <div className="space-y-4">
      {alerts.length > 0 && (
        <button onClick={onGoVehicles} className="w-full text-start bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 space-y-1">
          <p className="text-sm font-semibold text-amber-300">⚠ {t.docsAlert} <span className="font-normal text-amber-400/80">({t.docsAlertHint})</span></p>
          {alerts.map(a => (
            <p key={a.vehicle.id + a.doc} className="text-xs text-amber-200">
              {a.vehicle.name} — {docLabel(t, a.doc)} : {a.state === 'expired' ? t.expired : t.soon}
            </p>
          ))}
        </button>
      )}

      {absentInClass.size > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 space-y-1">
          <p className="text-sm font-semibold text-red-300">🚨 {t.boardedAbsentClass}</p>
          <p className="text-xs text-red-300/80">{t.boardedAbsentHint}</p>
          {[...absentInClass].map(id => <p key={id} className="text-sm text-white"><bdi>{byId[id]?.name}</bdi></p>)}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{updated && `${t.lastUpdate} ${clock(updated.toISOString(), lang)}`}</p>
        <button onClick={load} className={btnGhost}>↻ {t.refresh}</button>
      </div>

      {circuits.length === 0 && <p className={`${card} p-8 text-center text-sm text-slate-500`}>{t.noCircuits}</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        {circuits.map(c => (
          <div key={c.id} className={`${card} p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-white">{c.name}</p>
              <button onClick={() => setReport({ circuit_id: c.id, kind: 'delay', delay: '', message: '' })} className="text-xs text-amber-400 hover:text-amber-300">+ {t.reportIncident}</button>
            </div>
            {(['morning', 'evening'] as Direction[]).map(dir => {
              const s = status(c.id, dir)
              return (
                <div key={dir} className="bg-slate-800/50 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-300 font-medium">{dir === 'morning' ? t.morning : t.evening}</span>
                    {!s.trip ? <Badge tone="slate">{t.notStarted}</Badge>
                      : s.trip.status === 'done' ? <Badge tone="green">{t.done} · {clock(s.trip.ended_at, lang)}</Badge>
                      : <Badge tone="blue">{t.inProgress} · {clock(s.trip.started_at, lang)}</Badge>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="blue">{t.boarded} {s.boarded}</Badge>
                    <Badge tone="green">{t.dropped} {s.dropped}</Badge>
                    <Badge tone="red">{t.absent} {s.absent}</Badge>
                    <Badge tone="slate">{t.pending} {s.pending} / {s.total}</Badge>
                    {s.notice > 0 && <Badge tone="amber">{t.notices} {s.notice}</Badge>}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>

      <div className={`${card} p-4 space-y-2`}>
        <p className="text-sm font-semibold text-white">{t.incidents}</p>
        {incidents.length === 0 && <p className="text-xs text-slate-500">{t.noIncidents}</p>}
        {incidents.map(i => (
          <div key={i.id} className="flex items-start gap-3 text-sm border-t border-slate-800 pt-2">
            <span className="text-xs text-slate-500 w-12 shrink-0">{clock(i.created_at, lang)}</span>
            <div className="min-w-0">
              <p className="text-white">
                <Badge tone={i.kind === 'accident' || i.kind === 'breakdown' ? 'red' : 'amber'}>{t['kind_' + i.kind]}{i.delay_minutes ? ` +${i.delay_minutes} ${t.minutes}` : ''}</Badge>{' '}
                <span className="text-xs text-slate-400">{circuits.find(c => c.id === i.circuit_id)?.name}</span>
                {i.student_id && <span className="text-xs text-slate-400"> · <bdi>{byId[i.student_id]?.name}</bdi></span>}
              </p>
              <p className="text-slate-300 text-sm whitespace-pre-line">{i.message}</p>
            </div>
          </div>
        ))}
      </div>

      {report && (
        <Modal title={`${t.reportIncident} — ${circuits.find(c => c.id === report.circuit_id)?.name ?? ''}`} onClose={() => setReport(null)} rtl={lang === 'ar'}>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.filter(k => k !== 'behaviour').map(k => (
              <button key={k} onClick={() => setReport({ ...report, kind: k })}
                className={`text-xs px-3 py-1.5 rounded-lg border ${report.kind === k ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>{t['kind_' + k]}</button>
            ))}
          </div>
          {report.kind === 'delay' && <Field label={t.delayMinutes}>
            <input value={report.delay} onChange={e => setReport({ ...report, delay: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" className={inp} />
          </Field>}
          <Field label={t.message}>
            <textarea value={report.message} onChange={e => setReport({ ...report, message: e.target.value })} maxLength={500} rows={3} className={inp} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setReport(null)} className={btnGhost}>{t.cancel}</button>
            <button onClick={sendReport} disabled={!report.message.trim()} className={btnPrimary}>{t.send}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
