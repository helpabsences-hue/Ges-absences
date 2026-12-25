'use client'
// components/transport/ParentTransport.tsx — the parent's transport section: circuit, stops & times,
// driver / accompagnatrice phone, today's live status (monté / déposé), incidents,
// and "my child won't take the bus".

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { localDate } from '@/lib/utils'
import { fmtMAD } from '@/lib/payments'
import { type Lang, type Direction, T as TT, hm, clock } from '@/lib/transport'
import { Modal, Field, inp, btnPrimary, btnGhost } from './ui'

interface Info {
  circuit: { id: string; name: string }
  monthly_fee: number
  vehicle: { name: string; plate: string | null } | null
  driver: { name: string; phone: string | null } | null
  attendant: { name: string; phone: string | null } | null
  morning_stop: { name: string; time: string | null } | null
  evening_stop: { name: string; time: string | null } | null
  today: { direction: Direction; trip_status: 'in_progress' | 'done'; started_at: string; ended_at: string | null
           status: 'boarded' | 'dropped' | 'absent' | null; boarded_at: string | null; dropped_at: string | null }[]
  incidents: { kind: string; delay_minutes: number | null; message: string; created_at: string }[]
  notices: { id: string; date: string; direction: Direction | 'both'; note: string | null }[]
}

const U: Record<Lang, Record<string, string>> = {
  fr: { notStarted: 'Le bus n’est pas encore parti', onTheWay: 'Le bus est en route', boardedAt: 'Monté dans le bus à', droppedSchool: 'Arrivé à l’école à',
        droppedHome: 'Déposé à l’arrêt à', absentBus: 'Absent du bus', tripDone: 'Trajet terminé', wontTake: 'Mon enfant ne prendra pas le bus',
        both: 'Matin et soir', planned: 'Absences du bus prévues', cancel: 'Annuler', contact: 'Contacts', alerts: 'Activer les alertes',
        alertsOn: 'Alertes activées (quand cette page est ouverte)', sent: 'La direction et l’accompagnatrice sont prévenues.',
        changed: 'Transport', fee: 'Frais', when: 'Date', which: 'Trajet', noteOpt: 'Motif (facultatif)' },
  en: { notStarted: 'The bus has not left yet', onTheWay: 'The bus is on its way', boardedAt: 'Got on the bus at', droppedSchool: 'Arrived at school at',
        droppedHome: 'Dropped at the stop at', absentBus: 'Not on the bus', tripDone: 'Trip finished', wontTake: 'My child won’t take the bus',
        both: 'Morning and evening', planned: 'Planned bus absences', cancel: 'Cancel', contact: 'Contacts', alerts: 'Turn on alerts',
        alertsOn: 'Alerts on (while this page is open)', sent: 'The school and the bus assistant are informed.',
        changed: 'Transport', fee: 'Fee', when: 'Date', which: 'Trip', noteOpt: 'Reason (optional)' },
  ar: { notStarted: 'لم تنطلق الحافلة بعد', onTheWay: 'الحافلة في الطريق', boardedAt: 'صعد الحافلة على الساعة', droppedSchool: 'وصل إلى المدرسة على الساعة',
        droppedHome: 'نزل في المحطة على الساعة', absentBus: 'غائب عن الحافلة', tripDone: 'انتهت الرحلة', wontTake: 'لن يركب ابني الحافلة',
        both: 'الصباح والمساء', planned: 'غيابات مبرمجة عن الحافلة', cancel: 'إلغاء', contact: 'أرقام الاتصال', alerts: 'تفعيل التنبيهات',
        alertsOn: 'التنبيهات مفعلة (عندما تكون هذه الصفحة مفتوحة)', sent: 'تم إخبار الإدارة والمرافقة.',
        changed: 'النقل', fee: 'الواجب', when: 'التاريخ', which: 'الرحلة', noteOpt: 'السبب (اختياري)' },
}

export default function ParentTransport({ studentId, schoolId, parentId, childName, lang = 'fr' }: {
  studentId: string; schoolId: string; parentId: string; childName: string; lang?: Lang
}) {
  const t = TT[lang], u = U[lang]
  const [info, setInfo] = useState<Info | null | undefined>(undefined)
  const [form, setForm] = useState<{ date: string; direction: Direction | 'both'; note: string } | null>(null)
  const [alertsOn, setAlertsOn] = useState(false)
  const last = useRef<string>('')

  const describe = useCallback((d: Direction, i: Info | null) => {
    const trip = i?.today.find(x => x.direction === d)
    if (!trip) return { text: u.notStarted, tone: 'slate' }
    if (trip.status === 'absent') return { text: u.absentBus, tone: 'red' }
    if (trip.status === 'dropped') return { text: `${d === 'morning' ? u.droppedSchool : u.droppedHome} ${clock(trip.dropped_at, lang)}`, tone: 'green' }
    if (trip.status === 'boarded') return { text: `${u.boardedAt} ${clock(trip.boarded_at, lang)}`, tone: 'blue' }
    return { text: trip.trip_status === 'done' ? u.tripDone : u.onTheWay, tone: 'slate' }
  }, [u, lang])

  const load = useCallback(async () => {
    const { data, error } = await createClient().rpc('transport_child_info', { p_student: studentId })
    if (error) { setInfo(null); return }
    const i = (data ?? null) as Info | null
    setInfo(i)
    // Tell the parent when the status changes while the page is open
    const key = JSON.stringify(i?.today.map(x => [x.direction, x.status]) ?? [])
    if (last.current && key !== last.current && i) {
      const d: Direction = i.today.some(x => x.direction === 'evening' && x.status) ? 'evening' : 'morning'
      const msg = `${childName} — ${describe(d, i).text}`
      toast.info(msg)
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try { new Notification(u.changed, { body: msg }) } catch { /* some phones only allow it from a service worker */ }
      }
    }
    last.current = key
  }, [studentId, childName, describe, u.changed])

  useEffect(() => {
    load()
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, 30_000)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => {
    if (typeof Notification !== 'undefined') setAlertsOn(Notification.permission === 'granted')
  }, [])

  if (!info) return null   // no transport for this child (or still loading)

  const sendNotice = async () => {
    if (!form) return
    const { error } = await createClient().from('transport_notices').insert({
      school_id: schoolId, student_id: studentId, notice_date: form.date, direction: form.direction,
      note: form.note.trim() || null, created_by: parentId,
    })
    if (error && error.code !== '23505') { toast.error(error.message); return }
    toast.success(u.sent)
    setForm(null)
    load()
  }
  const cancelNotice = async (id: string) => {
    const { error } = await createClient().from('transport_notices').delete().eq('id', id)
    if (error) { toast.error(error.message); return }
    load()
  }

  const TONE: Record<string, string> = {
    slate: 'bg-slate-800 text-slate-300', blue: 'bg-blue-500/15 text-blue-300', green: 'bg-green-500/15 text-green-300', red: 'bg-red-500/15 text-red-300',
  }
  const dirLabel = (d: Direction | 'both') => d === 'morning' ? t.morning : d === 'evening' ? t.evening : u.both
  const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-white">🚌 {t.title}</h2>
          <p className="text-xs text-slate-400">{t.circuit} : {info.circuit.name}
            {info.vehicle && <> · {info.vehicle.name}{info.vehicle.plate && <> (<bdi dir="ltr">{info.vehicle.plate}</bdi>)</>}</>}
            {info.monthly_fee > 0 && <> · {u.fee} <bdi dir="ltr">{fmtMAD(info.monthly_fee)}</bdi>{t.perMonth}</>}
          </p>
        </div>
        {typeof Notification !== 'undefined' && !alertsOn && (
          <button onClick={async () => setAlertsOn((await Notification.requestPermission()) === 'granted')}
            className="text-[11px] text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-lg px-2 py-1 shrink-0">🔔 {u.alerts}</button>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-2">
        {(['morning', 'evening'] as Direction[]).map(d => {
          const stop = d === 'morning' ? info.morning_stop : info.evening_stop
          const s = describe(d, info)
          return (
            <div key={d} className="bg-slate-800/50 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">{d === 'morning' ? '🌅 ' + t.morning : '🌇 ' + t.evening}</span>
                {stop?.time && <span className="text-xs text-slate-400" dir="ltr">{hm(stop.time)}</span>}
              </div>
              <p className="text-sm text-white">📍 <bdi>{stop?.name ?? t.noStop}</bdi></p>
              <p className={`text-xs font-semibold rounded-lg px-2 py-1.5 ${TONE[s.tone]}`}>{s.text}</p>
            </div>
          )
        })}
      </div>

      {(info.driver || info.attendant) && (
        <div className="grid sm:grid-cols-2 gap-2">
          {([['driver', info.driver], ['attendant', info.attendant]] as const).map(([k, p]) => p && (
            <div key={k} className="flex items-center justify-between gap-2 bg-slate-800/50 rounded-xl px-3 py-2">
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">{t[k]}</p>
                <p className="text-sm text-white truncate"><bdi>{p.name}</bdi></p>
              </div>
              {p.phone && <a href={tel(p.phone)} className="text-xs bg-green-600/20 text-green-300 rounded-lg px-3 py-1.5 shrink-0">📞 <bdi dir="ltr">{p.phone}</bdi></a>}
            </div>
          ))}
        </div>
      )}

      {info.incidents.length > 0 && (
        <div className="space-y-1.5">
          {info.incidents.map((i, k) => (
            <div key={k} className="text-sm bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-2">
              <p className="text-xs text-amber-300 font-semibold">⚠ {t['kind_' + i.kind]}{i.delay_minutes ? ` +${i.delay_minutes} ${t.minutes}` : ''}
                <span className="font-normal text-amber-400/70"> · {new Date(i.created_at).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR')} {clock(i.created_at, lang)}</span></p>
              <p className="text-slate-200 whitespace-pre-line">{i.message}</p>
            </div>
          ))}
        </div>
      )}

      {info.notices.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs text-slate-400">{u.planned}</p>
          {info.notices.map(n => (
            <div key={n.id} className="flex items-center justify-between gap-2 text-sm bg-slate-800/50 rounded-lg px-3 py-2">
              <span className="text-slate-200"><bdi dir="ltr">{new Date(n.date + 'T00:00:00').toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR')}</bdi> · {dirLabel(n.direction)}{n.note ? <> · <bdi>{n.note}</bdi></> : null}</span>
              <button onClick={() => cancelNotice(n.id)} className="text-xs text-slate-400 hover:text-red-400">{u.cancel}</button>
            </div>
          ))}
        </div>
      )}

      <button onClick={() => setForm({ date: localDate(), direction: 'both', note: '' })}
        className="w-full text-sm bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-xl py-2.5">📝 {u.wontTake}</button>

      {form && (
        <Modal title={u.wontTake} onClose={() => setForm(null)} rtl={lang === 'ar'}>
          <Field label={u.when}>
            <input type="date" value={form.date} min={localDate()} onChange={e => setForm({ ...form, date: e.target.value })} className={inp} />
          </Field>
          <Field label={u.which}>
            <div className="grid grid-cols-3 gap-1.5">
              {(['morning', 'evening', 'both'] as const).map(d => (
                <button key={d} onClick={() => setForm({ ...form, direction: d })}
                  className={`text-xs py-2 rounded-lg border ${form.direction === d ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
                  {d === 'morning' ? t.morningShort : d === 'evening' ? t.eveningShort : u.both}
                </button>
              ))}
            </div>
          </Field>
          <Field label={u.noteOpt}>
            <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} maxLength={300} className={inp} />
          </Field>
          <div className="flex justify-end gap-2">
            <button onClick={() => setForm(null)} className={btnGhost}>{t.cancel}</button>
            <button onClick={sendNotice} className={btnPrimary}>{t.send}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
