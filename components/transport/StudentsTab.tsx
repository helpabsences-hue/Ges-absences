'use client'
// components/transport/StudentsTab.tsx — put students on a circuit, with their morning / evening stop

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useTransportStore } from '@/stores/useTransportStore'
import { fmtMAD } from '@/lib/payments'
import { type Lang, type TStudent, T, hm } from '@/lib/transport'
import { inpInline, card, Badge } from './ui'

const PAGE = 100

export default function StudentsTab({ lang }: { lang: Lang }) {
  const t = T[lang]
  const { students, groups, circuits, stops, assignments, vehicles, assign, unassign } = useTransportStore()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [circuitFilter, setCircuitFilter] = useState('')
  const [onlyTransport, setOnlyTransport] = useState(false)
  const [limit, setLimit] = useState(PAGE)

  const byStudent = useMemo(() => Object.fromEntries(assignments.map(a => [a.student_id, a])), [assignments])
  const groupName = useMemo(() => Object.fromEntries(groups.map(g => [g.id, g.name])), [groups])
  const stopsOf = (cid: string) => stops.filter(s => s.circuit_id === cid).sort((a, b) => a.position - b.position)

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return students.filter(s =>
      (!needle || s.name.toLowerCase().includes(needle) || (s.massar_code ?? '').toLowerCase().includes(needle)) &&
      (!group || s.group_id === group) &&
      (!onlyTransport || !!byStudent[s.id]) &&
      (!circuitFilter || byStudent[s.id]?.circuit_id === circuitFilter))
  }, [students, q, group, onlyTransport, circuitFilter, byStudent])

  const setCircuit = async (s: TStudent, cid: string) => {
    if (!cid) { if (await unassign(s.id)) toast.success(t.saved); return }
    const c = circuits.find(x => x.id === cid)
    const v = vehicles.find(x => x.id === c?.vehicle_id)
    const n = assignments.filter(a => a.circuit_id === cid && a.student_id !== s.id).length
    if (await assign(s.id, { circuit_id: cid })) {
      if (v && n + 1 > v.seats) toast.warning(`${c?.name} : ${t.overCapacity} (${n + 1} / ${v.seats})`)
      else toast.success(t.saved)
    }
  }

  const sel = 'bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white max-w-[160px]'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <input value={q} onChange={e => { setQ(e.target.value); setLimit(PAGE) }} placeholder={t.search} className={inpInline + ' w-full sm:w-64'} />
        <select value={group} onChange={e => setGroup(e.target.value)} className={inpInline}>
          <option value="">{t.group} : {t.all}</option>
          {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <select value={circuitFilter} onChange={e => setCircuitFilter(e.target.value)} className={inpInline}>
          <option value="">{t.circuit} : {t.all}</option>
          {circuits.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={onlyTransport} onChange={e => setOnlyTransport(e.target.checked)} className="accent-blue-500" />
          {t.transportOnly}
        </label>
        <Badge tone="blue">{assignments.length} {t.assigned}</Badge>
      </div>

      {circuits.length === 0 && <p className={`${card} p-6 text-center text-sm text-slate-500`}>{t.noCircuits}</p>}

      {circuits.length > 0 && (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-800 text-start">
                <th className="px-3 py-2 text-start">{t.student}</th>
                <th className="px-3 py-2 text-start">{t.circuit}</th>
                <th className="px-3 py-2 text-start">{t.morningShort}</th>
                <th className="px-3 py-2 text-start">{t.eveningShort}</th>
                <th className="px-3 py-2 text-start">{t.customFee}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.slice(0, limit).map(s => {
                const a = byStudent[s.id]
                const list = a ? stopsOf(a.circuit_id) : []
                const c = a ? circuits.find(x => x.id === a.circuit_id) : undefined
                return (
                  <tr key={s.id} className={a ? '' : 'opacity-70'}>
                    <td className="px-3 py-2">
                      <p className="text-white"><bdi>{s.name}</bdi></p>
                      <p className="text-[11px] text-slate-500">{groupName[s.group_id ?? ''] ?? ''}</p>
                    </td>
                    <td className="px-3 py-2">
                      <select value={a?.circuit_id ?? ''} onChange={e => setCircuit(s, e.target.value)} className={sel}>
                        <option value="">{t.notTransported}</option>
                        {circuits.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                    </td>
                    {(['morning_stop_id', 'evening_stop_id'] as const).map(k => (
                      <td key={k} className="px-3 py-2">
                        {a && (
                          <select value={a[k] ?? ''} className={sel}
                            onChange={async e => { if (await assign(s.id, { circuit_id: a.circuit_id, [k]: e.target.value || null })) toast.success(t.saved) }}>
                            <option value="">{t.noStop}</option>
                            {list.map(st => <option key={st.id} value={st.id}>
                              {st.name}{(k === 'morning_stop_id' ? st.morning_time : st.evening_time) ? ` · ${hm(k === 'morning_stop_id' ? st.morning_time : st.evening_time)}` : ''}
                            </option>)}
                          </select>
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      {a && (
                        <input key={a.student_id + ':' + (a.monthly_fee ?? '')} defaultValue={a.monthly_fee ?? ''} inputMode="decimal"
                          placeholder={c ? fmtMAD(c.monthly_fee) : ''}
                          onBlur={async e => {
                            const raw = e.target.value.replace(/[^\d.]/g, '')
                            const v = raw === '' ? null : Number(raw)
                            if (v === a.monthly_fee) return
                            if (await assign(s.id, { circuit_id: a.circuit_id, monthly_fee: v })) toast.success(t.saved)
                          }}
                          className="bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white w-24" />
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length > limit && (
            <button onClick={() => setLimit(l => l + PAGE)} className="w-full py-3 text-sm text-blue-400 hover:text-blue-300 border-t border-slate-800">
              + {rows.length - limit}
            </button>
          )}
          {rows.length === 0 && <p className="p-6 text-center text-sm text-slate-500">{t.noStudents}</p>}
        </div>
      )}
    </div>
  )
}
