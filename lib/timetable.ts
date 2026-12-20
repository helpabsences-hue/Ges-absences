// lib/timetable.ts — shared helpers for the timetable (emploi du temps)
import type { Day, TeacherPlanningFull } from '@/types'

export type Lang = 'fr' | 'en' | 'ar'

export const DAYS: Day[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const DAY_LABEL: Record<Day, Record<Lang, string>> = {
  Monday:    { fr: 'Lundi',    en: 'Monday',    ar: 'الاثنين'  },
  Tuesday:   { fr: 'Mardi',    en: 'Tuesday',   ar: 'الثلاثاء' },
  Wednesday: { fr: 'Mercredi', en: 'Wednesday', ar: 'الأربعاء' },
  Thursday:  { fr: 'Jeudi',    en: 'Thursday',  ar: 'الخميس'   },
  Friday:    { fr: 'Vendredi', en: 'Friday',    ar: 'الجمعة'   },
  Saturday:  { fr: 'Samedi',   en: 'Saturday',  ar: 'السبت'    },
}

export const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + (m || 0) }
export const hhmm  = (t: string) => t.slice(0, 5)
export const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

// Hours shown on the grid: 08:00–18:00 by default, widened to fit every slot
export function gridRange(slots: Pick<TeacherPlanningFull, 'start_time' | 'end_time'>[]) {
  let start = 8 * 60, end = 18 * 60
  for (const s of slots) { start = Math.min(start, toMin(s.start_time)); end = Math.max(end, toMin(s.end_time)) }
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 }
}

// A stable, readable colour per subject (same subject = same colour everywhere)
const PALETTE = ['#2563eb', '#0f9d58', '#c2410c', '#7c3aed', '#0e7490', '#be185d', '#a16207', '#4d7c0f', '#b91c1c', '#1d4ed8']
export function courseColor(name: string) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

// ── Excel import ──────────────────────────────────────────────────────────────
// Template columns (French, as schools use them). Day names accepted in FR / EN / AR.
export const TEMPLATE_HEADERS = ['Classe', 'Jour', 'Début', 'Fin', 'Matière', 'Enseignant (email ou nom)', 'Salle']

const DAY_ALIASES: Record<string, Day> = {}
for (const d of DAYS) for (const l of ['fr', 'en', 'ar'] as Lang[]) DAY_ALIASES[norm(DAY_LABEL[d][l])] = d
Object.assign(DAY_ALIASES, { lun: 'Monday', mar: 'Tuesday', mer: 'Wednesday', jeu: 'Thursday', ven: 'Friday', sam: 'Saturday' })

export function norm(v: unknown) {
  return String(v ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
}
export function parseDay(v: unknown): Day | null { return DAY_ALIASES[norm(v)] ?? null }

// Accepts "8:00", "08h00", "8h", "0830", Excel time fractions (0.333…) and Date objects
export function parseTime(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') {
    if (v > 0 && v < 1) { const m = Math.round(v * 24 * 60); return fromMin(m) }
    if (v >= 0 && v < 24) return fromMin(Math.round(v * 60))
    return null
  }
  if (v instanceof Date) return fromMin(v.getHours() * 60 + v.getMinutes())
  const s = String(v).trim().toLowerCase().replace(/\s/g, '')
  const m = s.match(/^(\d{1,2})(?:[:h.](\d{2})?)?$/) || s.match(/^(\d{2})(\d{2})$/)
  if (!m) return null
  const h = Number(m[1]), mi = Number(m[2] ?? 0)
  if (h > 23 || mi > 59) return null
  return fromMin(h * 60 + mi)
}

export interface ImportRow {
  line: number
  className: string; day: Day | null; start: string | null; end: string | null
  courseName: string; teacher: string; roomName: string
}

// Reads the first sheet; finds the header row (the one containing "Classe" and "Jour")
export function readTimetableSheet(rows: unknown[][]): ImportRow[] {
  const hIdx = rows.findIndex(r => r.some(c => norm(c) === 'classe') && r.some(c => norm(c) === 'jour'))
  if (hIdx < 0) return []
  const head = rows[hIdx].map(norm)
  const col = (...names: string[]) => head.findIndex(h => names.some(n => h.startsWith(n)))
  const ci = {
    cls: col('classe', 'groupe'), day: col('jour'), start: col('debut', 'heure debut'),
    end: col('fin', 'heure fin'), course: col('matiere', 'cours'), teacher: col('enseignant', 'professeur', 'prof'),
    room: col('salle'),
  }
  const out: ImportRow[] = []
  rows.slice(hIdx + 1).forEach((r, i) => {
    if (!r || r.every(c => c === null || c === undefined || String(c).trim() === '')) return
    const get = (k: number) => (k >= 0 ? r[k] : '')
    out.push({
      line: hIdx + i + 2,
      className: String(get(ci.cls) ?? '').trim(),
      day: parseDay(get(ci.day)),
      start: parseTime(get(ci.start)),
      end: parseTime(get(ci.end)),
      courseName: String(get(ci.course) ?? '').trim(),
      teacher: String(get(ci.teacher) ?? '').trim(),
      roomName: String(get(ci.room) ?? '').trim(),
    })
  })
  return out
}
