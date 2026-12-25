'use client'
export const dynamic = 'force-dynamic'
// app/transport/page.tsx — the accompagnatrice's / driver's phone screen:
// start the trip, tick each child at their stop (monté / déposé / absent), report an incident.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { LogoIcon } from '@/components/shared/LogoIcon'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { whatsappLink } from '@/lib/payments'
import { localDate } from '@/lib/utils'
import {
  type Lang, type Direction, type RosterRow, type CheckStatus, type IncidentKind, type Trip,
  CIRCUIT_COLUMNS, T as TT, hm, clock, nowDirection,
} from '@/lib/transport'
import { Modal, Field, inp, btnPrimary, btnGhost } from '@/components/transport/ui'

const U: Record<Lang, Record<string, string>> = {
  fr: { role: 'Transport', start: 'Démarrer le trajet', startHint: 'Démarrez le trajet pour cocher les élèves.', finish: 'Terminer le trajet',
        finishPending: 'élève(s) pas encore coché(s). Terminer quand même ?', reopen: 'Rouvrir', noCircuit: 'Aucun circuit ne vous est attribué. Contactez la direction.',
        call: 'Appeler', board: 'Monté', drop: 'Déposé', dropSchool: 'Déposé à l’école', absent: 'Absent', undo: 'Annuler', signOut: 'Déconnexion',
        notice: 'Le parent a prévenu : ne prend pas le bus', progress: 'cochés', finished: 'Trajet terminé', incident: 'Incident',
        concerned: 'Élève concerné (facultatif)', parentsSee: 'Les parents du circuit voient les retards, pannes et accidents (pas les remarques de comportement).' },
  en: { role: 'Transport', start: 'Start the trip', startHint: 'Start the trip to tick the students.', finish: 'Finish the trip',
        finishPending: 'student(s) not ticked yet. Finish anyway?', reopen: 'Reopen', noCircuit: 'No route is assigned to you. Contact the school.',
        call: 'Call', board: 'On board', drop: 'Dropped', dropSchool: 'Dropped at school', absent: 'Absent', undo: 'Undo', signOut: 'Sign out',
        notice: 'Parent said: not taking the bus', progress: 'ticked', finished: 'Trip finished', incident: 'Incident',
        concerned: 'Student concerned (optional)', parentsSee: 'Parents of the route see delays, breakdowns and accidents (not behaviour notes).' },
  ar: { role: 'النقل', start: 'بدء الرحلة', startHint: 'ابدأ الرحلة لتأشير التلاميذ.', finish: 'إنهاء الرحلة',
        finishPending: 'تلميذ(ة) لم يتم تأشيره بعد. إنهاء رغم ذلك؟', reopen: 'إعادة فتح', noCircuit: 'لم يتم إسناد أي خط لك. اتصل بالإدارة.',
        call: 'اتصال', board: 'صعد', drop: 'نزل', dropSchool: 'نزل في المدرسة', absent: 'غائب', undo: 'تراجع', signOut: 'تسجيل الخروج',
        notice: 'أخبر ولي الأمر: لن يركب الحافلة', progress: 'تم تأشيرهم', finished: 'انتهت الرحلة', incident: 'حادث',
        concerned: 'التلميذ المعني (اختياري)', parentsSee: 'يرى آباء الخط التأخرات والأعطال والحوادث (وليس ملاحظات السلوك).' },
}

const KINDS: IncidentKind[] = ['delay', 'breakdown', 'accident', 'behaviour', 'other']

interface MyCircuit { id: string; name: string; vehicle_id: string | null; driver_id: string | null; attendant_id: string | null }

export default function TransportStaffPage() {
  const router = useRouter()
  const { language, setLanguage } = useSettingsStore()
  const lang = (language || 'fr') as Lang
  const t = TT[lang], u = U[lang]
  const { profile, fetchProfile, signOut } = useAuthStore()

  const [circuits, setCircuits] = useState<MyCircuit[] | null>(null)
  const [vehicleName, setVehicleName] = useState<Record<string, string>>({})
  const [circuitId, setCircuitId] = useState('')
  const [dir, setDir] = useState<Direction>(nowDirection())
  const [trip, setTrip] = useState<Trip | null>(null)
  const [roster, setRoster] = useState<RosterRow[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [report, setReport] = useState<{ kind: IncidentKind; delay: string; message: string; student: string } | null>(null)

  useEffect(() => { fetchProfile() }, [fetchProfile])

  // My circuits (RLS returns only those where I am the driver or the accompagnatrice)
  useEffect(() => {
    if (!profile) return
    ;(async () => {
      const sb = createClient()
      const { data } = await sb.from('transport_circuits').select(CIRCUIT_COLUMNS).is('archived_at', null).order('name')
      const list = (data ?? []) as MyCircuit[]
      setCircuits(list)
      setCircuitId(id => id || list[0]?.id || '')
      const vids = list.map(c => c.vehicle_id).filter(Boolean) as string[]
      if (vids.length) {
        const { data: vs } = await sb.from('transport_vehicles').select('id, name, plate').in('id', vids)
        setVehicleName(Object.fromEntries((vs ?? []).map((v: any) => [v.id, v.plate ? `${v.name} · ${v.plate}` : v.name])))
      }
    })()
  }, [profile])

  const load = useCallback(async () => {
    if (!circuitId) return
    const sb = createClient()
    const [tr, ro] = await Promise.all([
      sb.from('transport_trips').select('id, circuit_id, trip_date, direction, status, started_at, ended_at')
        .eq('circuit_id', circuitId).eq('trip_date', localDate()).eq('direction', dir).maybeSingle(),
      sb.rpc('transport_roster', { p_circuit: circuitId, p_direction: dir }),
    ])
    if (ro.error) { toast.error(ro.error.message); return }
    setTrip((tr.data as Trip) ?? null)
    setRoster((ro.data ?? []) as RosterRow[])
  }, [circuitId, dir])

  // Refresh every 30 s: driver and accompagnatrice may both be ticking
  useEffect(() => {
    load()
    const id = setInterval(load, 30_000)
    return () => clearInterval(id)
  }, [load])

  const start = async () => {
    setBusy('start')
    const { error } = await createClient().rpc('transport_start_trip', { p_circuit: circuitId, p_direction: dir })
    setBusy(null)
    if (error) { toast.error(error.message); return }
    await load()
  }

  const mark = async (r: RosterRow, status: CheckStatus | 'pending') => {
    if (!trip) return
    setBusy(r.student_id)
    const prev = roster
    const now = new Date().toISOString()
    setRoster(rs => rs.map(x => x.student_id !== r.student_id ? x : {
      ...x, status: status === 'pending' ? null : status,
      boarded_at: status === 'absent' || status === 'pending' ? null : x.boarded_at ?? now,
      dropped_at: status === 'dropped' ? now : null,
    }))
    const { error } = await createClient().rpc('transport_mark', { p_trip: trip.id, p_student: r.student_id, p_status: status })
    setBusy(null)
    if (error) { setRoster(prev); toast.error(error.message) }
  }

  const finish = async () => {
    if (!trip) return
    setConfirmFinish(false)
    const { error } = await createClient().rpc('transport_finish_trip', { p_trip: trip.id })
    if (error) { toast.error(error.message); return }
    toast.success(u.finished)
    await load()
  }

  const sendReport = async () => {
    if (!report || !profile || !report.message.trim()) return
    const { error } = await createClient().from('transport_incidents').insert({
      school_id: profile.school_id, circuit_id: circuitId, trip_id: trip?.id ?? null, kind: report.kind,
      delay_minutes: report.kind === 'delay' && Number(report.delay) > 0 ? Number(report.delay) : null,
      message: report.message.trim(), student_id: report.student || null, created_by: profile.id,
    })
    if (error) { toast.error(error.message); return }
    setReport(null)
    toast.success(t.saved)
  }

  // Students grouped by stop (evening: reverse order, the bus starts at school)
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; time: string; pos: number; rows: RosterRow[] }>()
    roster.forEach(r => {
      const k = r.stop_id ?? '_'
      if (!m.has(k)) m.set(k, { name: r.stop_name ?? t.noStop, time: hm(r.stop_time), pos: r.stop_position ?? 9999, rows: [] })
      m.get(k)!.rows.push(r)
    })
    const list = [...m.values()].sort((a, b) => a.pos - b.pos)
    if (dir === 'evening') list.sort((a, b) => (a.pos === 9999 ? 1 : b.pos === 9999 ? -1 : b.pos - a.pos))
    return list
  }, [roster, dir, t.noStop])

  const ticked = roster.filter(r => r.status).length
  const pending = roster.filter(r => !r.status && !r.notice).length
  const circuit = circuits?.find(c => c.id === circuitId)
  const open = trip && trip.status === 'in_progress'

  return (
    <div className="min-h-screen bg-slate-950 text-white" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-3 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <LogoIcon className="w-7 h-7" />
          <div className="min-w-0">
            <p className="text-sm font-bold leading-tight truncate">{profile?.schools?.name ?? 'Attendefy'}</p>
            <p className="text-[11px] text-amber-400 leading-tight truncate"><bdi>{profile?.name}</bdi> · {u.role}</p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(['fr', 'ar'] as const).map(l => (
            <button key={l} onClick={() => setLanguage(l)} className={`text-xs px-2 py-1 rounded ${lang === l ? 'bg-slate-700 text-white' : 'text-slate-400'}`}>{l === 'fr' ? 'FR' : 'ع'}</button>
          ))}
          <button onClick={async () => { await signOut(); router.push('/auth/login') }} className="text-xs text-slate-400 hover:text-white px-2 py-1">{u.signOut}</button>
        </div>
      </header>

      <main className="max-w-lg mx-auto p-3 space-y-3 pb-28">
        {circuits && circuits.length === 0 && <p className="text-center text-slate-400 py-16 px-6">{u.noCircuit}</p>}

        {circuits && circuits.length > 1 && (
          <select value={circuitId} onChange={e => setCircuitId(e.target.value)} className={inp + ' text-base'}>
            {circuits.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}

        {circuit && (
          <>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <h1 className="text-lg font-bold truncate">🚌 {circuit.name}</h1>
                <p className="text-xs text-slate-400">{circuit.vehicle_id && <bdi>{vehicleName[circuit.vehicle_id]}</bdi>}</p>
              </div>
              <button onClick={() => setReport({ kind: 'delay', delay: '', message: '', student: '' })}
                className="text-xs bg-amber-500/15 text-amber-300 border border-amber-500/30 px-3 py-2 rounded-lg shrink-0">⚠ {u.incident}</button>
            </div>

            <div className="grid grid-cols-2 bg-slate-900 border border-slate-800 rounded-xl p-1">
              {(['morning', 'evening'] as Direction[]).map(d => (
                <button key={d} onClick={() => setDir(d)} className={`py-2.5 text-sm rounded-lg font-medium ${dir === d ? 'bg-blue-600 text-white' : 'text-slate-300'}`}>
                  {d === 'morning' ? '🌅 ' + t.morning : '🌇 ' + t.evening}
                </button>
              ))}
            </div>

            {!trip && (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center space-y-3">
                <p className="text-sm text-slate-400">{u.startHint}</p>
                <button onClick={start} disabled={busy === 'start'} className="w-full bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-bold py-4 rounded-xl text-base">▶ {u.start}</button>
                <p className="text-xs text-slate-500">{roster.length} {t.students.toLowerCase()}</p>
              </div>
            )}

            {trip && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">{trip.status === 'done' ? `${t.done} · ${clock(trip.ended_at, lang)}` : `${t.inProgress} · ${clock(trip.started_at, lang)}`}</span>
                  <span className="text-slate-300">{ticked} / {roster.length} {u.progress}</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-green-500 transition-all" style={{ width: `${roster.length ? (ticked / roster.length) * 100 : 0}%` }} />
                </div>
              </div>
            )}

            {groups.map(g => (
              <section key={g.name + g.pos} className="space-y-2">
                <h2 className="text-xs font-semibold text-blue-300 uppercase tracking-wide flex items-center gap-2 pt-1">
                  📍 <bdi>{g.name}</bdi>{g.time && <span className="text-slate-500 font-normal" dir="ltr">{g.time}</span>}
                </h2>
                {g.rows.map(r => {
                  const wa = r.parent_phone ? whatsappLink(r.parent_phone, '') : null
                  return (
                    <div key={r.student_id} className={`rounded-xl border p-3 space-y-2 ${
                      r.status === 'absent' ? 'bg-red-500/5 border-red-500/30'
                      : r.status === 'dropped' ? 'bg-green-500/5 border-green-500/30'
                      : r.status === 'boarded' ? 'bg-blue-500/5 border-blue-500/30' : 'bg-slate-900 border-slate-800'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[15px]"><bdi>{r.student_name}</bdi></p>
                          <p className="text-xs text-slate-500">{r.group_name}
                            {r.status === 'boarded' && r.boarded_at && <> · {t.boarded} {clock(r.boarded_at, lang)}</>}
                            {r.status === 'dropped' && r.dropped_at && <> · {t.dropped} {clock(r.dropped_at, lang)}</>}
                          </p>
                        </div>
                        {r.parent_phone && (
                          <div className="flex gap-1 shrink-0">
                            <a href={`tel:${r.parent_phone.replace(/[^\d+]/g, '')}`} className="text-xs bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5">📞</a>
                            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="text-xs bg-green-600/20 text-green-300 rounded-lg px-2.5 py-1.5">WA</a>}
                          </div>
                        )}
                      </div>
                      {r.notice !== null && (
                        <p className="text-xs text-amber-300 bg-amber-500/10 rounded-lg px-2 py-1">📝 {u.notice}{r.notice ? <> — <bdi>{r.notice}</bdi></> : null}</p>
                      )}
                      {open && (
                        <div className="flex gap-2">
                          {!r.status && <>
                            <button disabled={busy === r.student_id} onClick={() => mark(r, 'boarded')} className="flex-1 bg-blue-600 active:bg-blue-500 text-white font-semibold py-3 rounded-lg text-sm">✓ {u.board}</button>
                            <button disabled={busy === r.student_id} onClick={() => mark(r, 'absent')} className="flex-1 bg-slate-800 border border-slate-700 text-red-300 font-semibold py-3 rounded-lg text-sm">✗ {u.absent}</button>
                          </>}
                          {r.status === 'boarded' && (
                            <button disabled={busy === r.student_id} onClick={() => mark(r, 'dropped')} className="flex-1 bg-green-600 active:bg-green-500 text-white font-semibold py-3 rounded-lg text-sm">
                              ⬇ {dir === 'morning' ? u.dropSchool : u.drop}
                            </button>
                          )}
                          {r.status && (
                            <button disabled={busy === r.student_id} onClick={() => mark(r, r.status === 'dropped' ? 'boarded' : 'pending')} className="px-3 text-xs text-slate-400 underline">{u.undo}</button>
                          )}
                        </div>
                      )}
                      {!open && r.status && (
                        <p className="text-xs font-semibold">{r.status === 'absent' ? <span className="text-red-300">{t.absent}</span> : r.status === 'dropped' ? <span className="text-green-300">{t.dropped}</span> : <span className="text-blue-300">{t.boarded}</span>}</p>
                      )}
                    </div>
                  )
                })}
              </section>
            ))}
            {trip && roster.length === 0 && <p className="text-center text-sm text-slate-500 py-8">{t.noStudents}</p>}
          </>
        )}
      </main>

      {trip && (
        <div className="fixed bottom-0 inset-x-0 bg-slate-900/95 backdrop-blur border-t border-slate-800 p-3">
          <div className="max-w-lg mx-auto">
            {open
              ? <button onClick={() => pending > 0 ? setConfirmFinish(true) : finish()} className="w-full bg-slate-100 text-slate-900 font-bold py-3.5 rounded-xl">■ {u.finish}</button>
              : <button onClick={start} className="w-full bg-slate-800 border border-slate-700 text-slate-200 font-semibold py-3 rounded-xl">{u.reopen}</button>}
          </div>
        </div>
      )}

      <ConfirmDialog open={confirmFinish} tone="success" title={u.finish} message={`${pending} ${u.finishPending}`}
        confirmLabel={u.finish} cancelLabel={t.cancel} onConfirm={finish} onCancel={() => setConfirmFinish(false)} />

      {report && (
        <Modal title={u.incident} onClose={() => setReport(null)} rtl={lang === 'ar'}>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map(k => (
              <button key={k} onClick={() => setReport({ ...report, kind: k, student: k === 'behaviour' ? report.student : '' })}
                className={`text-sm px-3 py-2 rounded-lg border ${report.kind === k ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>{t['kind_' + k]}</button>
            ))}
          </div>
          {report.kind === 'delay' && <Field label={t.delayMinutes}>
            <input value={report.delay} onChange={e => setReport({ ...report, delay: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" className={inp} />
          </Field>}
          {report.kind === 'behaviour' && <Field label={u.concerned}>
            <select value={report.student} onChange={e => setReport({ ...report, student: e.target.value })} className={inp}>
              <option value="">{t.none}</option>
              {roster.map(r => <option key={r.student_id} value={r.student_id}>{'\u2068' + r.student_name + '\u2069'}</option>)}
            </select>
          </Field>}
          <Field label={t.message}>
            <textarea value={report.message} onChange={e => setReport({ ...report, message: e.target.value })} maxLength={500} rows={3} className={inp} />
          </Field>
          <p className="text-[11px] text-slate-500">{u.parentsSee}</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setReport(null)} className={btnGhost}>{t.cancel}</button>
            <button onClick={sendReport} disabled={!report.message.trim()} className={btnPrimary}>{t.send}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
