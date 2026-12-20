'use client'
// components/timetable/WeeklyGrid.tsx — weekly timetable (Monday–Saturday), used by the
// director (editable) and by teachers (read-only). On phones: one day at a time.

import { useMemo, useState } from 'react'
import type { Day, TeacherPlanningFull } from '@/types'
import { type Lang, DAYS, DAY_LABEL, courseColor, fromMin, gridRange, hhmm, toMin } from '@/lib/timetable'

export interface SlotText { title: string; line1?: string; line2?: string; warn?: boolean }

interface Props {
  slots: TeacherPlanningFull[]
  lang: Lang
  text: (s: TeacherPlanningFull) => SlotText
  onSlotClick?: (s: TeacherPlanningFull) => void
  onEmptyClick?: (day: Day, startMin: number) => void
  emptyLabel?: string
}

const PX_PER_MIN = 1.05

// Side-by-side columns for slots that overlap on the same day
function layout(daySlots: TeacherPlanningFull[]) {
  const sorted = [...daySlots].sort((a, b) => toMin(a.start_time) - toMin(b.start_time))
  const cols: number[] = []          // end minute of the last slot in each column
  const pos = new Map<string, { col: number; cols: number }>()
  const groups: string[][] = []; let cur: string[] = []; let curEnd = -1
  for (const s of sorted) {
    const st = toMin(s.start_time), en = toMin(s.end_time)
    if (st >= curEnd && cur.length) { groups.push(cur); cur = []; cols.length = 0 }
    let c = cols.findIndex(e => e <= st)
    if (c < 0) { c = cols.length; cols.push(en) } else cols[c] = en
    pos.set(s.id, { col: c, cols: 0 }); cur.push(s.id); curEnd = Math.max(curEnd, en)
  }
  if (cur.length) groups.push(cur)
  for (const g of groups) {
    const n = Math.max(...g.map(id => pos.get(id)!.col)) + 1
    g.forEach(id => { pos.get(id)!.cols = n })
  }
  return pos
}

export default function WeeklyGrid({ slots, lang, text, onSlotClick, onEmptyClick, emptyLabel }: Props) {
  const { start, end } = useMemo(() => gridRange(slots), [slots])
  const hours = useMemo(() => { const h: number[] = []; for (let m = start; m <= end; m += 60) h.push(m); return h }, [start, end])
  const byDay = useMemo(() => Object.fromEntries(DAYS.map(d => [d, slots.filter(s => s.day === d)])) as Record<Day, TeacherPlanningFull[]>, [slots])
  const todayIdx = (new Date().getDay() + 6) % 7          // Monday = 0
  const [mobileDay, setMobileDay] = useState<Day>(DAYS[Math.min(todayIdx, 5)])
  const height = (end - start) * PX_PER_MIN

  const block = (s: TeacherPlanningFull, style: React.CSSProperties) => {
    const tx = text(s)
    const color = courseColor(s.courses?.name ?? '')
    return (
      <button key={s.id} type="button" onClick={() => onSlotClick?.(s)} disabled={!onSlotClick}
        style={{ ...style, borderInlineStartColor: color, background: `color-mix(in srgb, ${color} 16%, rgb(15 23 42))` }}
        className={`absolute rounded-lg border border-slate-700/60 border-s-4 px-2 py-1 text-start overflow-hidden
          ${onSlotClick ? 'hover:brightness-125 cursor-pointer' : 'cursor-default'} ${tx.warn ? 'ring-1 ring-amber-400' : ''}`}>
        <p className="text-[12px] font-semibold text-white leading-tight truncate"><bdi>{tx.title}</bdi></p>
        <p className="text-[11px] text-slate-300 leading-tight truncate" dir="ltr">{hhmm(s.start_time)}–{hhmm(s.end_time)}</p>
        {tx.line1 && <p className="text-[11px] text-slate-300 leading-tight truncate"><bdi>{tx.line1}</bdi></p>}
        {tx.line2 && <p className="text-[11px] text-slate-400 leading-tight truncate"><bdi>{tx.line2}</bdi></p>}
      </button>
    )
  }

  const dayColumn = (d: Day) => {
    const pos = layout(byDay[d])
    return (
      <div className="relative border-s border-slate-800" style={{ height }}
        onClick={e => {
          if (!onEmptyClick || e.target !== e.currentTarget) return
          const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top
          const m = start + Math.floor(y / PX_PER_MIN / 30) * 30
          onEmptyClick(d, m)
        }}>
        {hours.slice(1).map(m => (
          <div key={m} className="absolute inset-x-0 border-t border-slate-800/70 pointer-events-none" style={{ top: (m - start) * PX_PER_MIN }} />
        ))}
        {byDay[d].map(s => {
          const p = pos.get(s.id)!
          const top = (toMin(s.start_time) - start) * PX_PER_MIN
          const h = Math.max(22, (toMin(s.end_time) - toMin(s.start_time)) * PX_PER_MIN - 2)
          const w = 100 / p.cols
          return block(s, { top: top + 1, height: h, insetInlineStart: `calc(${p.col * w}% + 2px)`, width: `calc(${w}% - 4px)` })
        })}
      </div>
    )
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      {/* Desktop / tablet: the whole week */}
      <div className="hidden md:block overflow-x-auto">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[52px_repeat(6,minmax(0,1fr))] border-b border-slate-800 bg-slate-900/80">
            <div />
            {DAYS.map((d, i) => (
              <div key={d} className={`px-2 py-2 text-xs font-semibold text-center ${i === todayIdx ? 'text-blue-300' : 'text-slate-400'}`}>
                {DAY_LABEL[d][lang]}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[52px_repeat(6,minmax(0,1fr))]">
            <div className="relative" style={{ height }}>
              {hours.map(m => (
                <span key={m} className="absolute end-2 -translate-y-1/2 text-[11px] text-slate-500 tabular-nums" style={{ top: Math.max(6, (m - start) * PX_PER_MIN) }} dir="ltr">
                  {fromMin(m)}
                </span>
              ))}
            </div>
            {DAYS.map(d => <div key={d}>{dayColumn(d)}</div>)}
          </div>
        </div>
      </div>

      {/* Phone: one day at a time */}
      <div className="md:hidden">
        <div className="flex overflow-x-auto gap-1 p-2 border-b border-slate-800">
          {DAYS.map(d => (
            <button key={d} onClick={() => setMobileDay(d)}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium ${mobileDay === d ? 'bg-blue-600 text-white' : 'text-slate-400 bg-slate-800/60'}`}>
              {DAY_LABEL[d][lang].slice(0, 3)} <span className="opacity-70">({byDay[d].length})</span>
            </button>
          ))}
        </div>
        <div className="p-3 space-y-2">
          {byDay[mobileDay].length === 0 && <p className="text-center text-sm text-slate-500 py-6">{emptyLabel ?? '—'}</p>}
          {[...byDay[mobileDay]].sort((a, b) => toMin(a.start_time) - toMin(b.start_time)).map(s => {
            const tx = text(s)
            const color = courseColor(s.courses?.name ?? '')
            return (
              <button key={s.id} type="button" onClick={() => onSlotClick?.(s)} disabled={!onSlotClick}
                className={`w-full flex gap-3 items-stretch text-start rounded-xl border border-slate-800 bg-slate-800/40 p-3 ${tx.warn ? 'ring-1 ring-amber-400' : ''}`}>
                <div className="w-1 rounded-full" style={{ background: color }} />
                <div className="w-14 shrink-0 text-xs text-slate-300 tabular-nums" dir="ltr">{hhmm(s.start_time)}<br /><span className="text-slate-500">{hhmm(s.end_time)}</span></div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate"><bdi>{tx.title}</bdi></p>
                  {tx.line1 && <p className="text-xs text-slate-300 truncate"><bdi>{tx.line1}</bdi></p>}
                  {tx.line2 && <p className="text-xs text-slate-400 truncate"><bdi>{tx.line2}</bdi></p>}
                </div>
              </button>
            )
          })}
          {onEmptyClick && (
            <button onClick={() => onEmptyClick(mobileDay, 8 * 60)} className="w-full text-sm text-blue-300 border border-dashed border-slate-700 rounded-xl py-2.5">+</button>
          )}
        </div>
      </div>
    </div>
  )
}
