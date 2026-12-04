// lib/aiSchoolwork.ts — data summaries for the AI assistant: homework, grades, justifications.
// Server-side only. Every number is computed here; the AI only reads and explains them.
// Privacy: parents' free-text explanations and certificate files are NEVER sent to the AI —
// only the category of the reason (illness, family, transport, other).

import { canUseGrades, schoolYearOf, semesterOf, weightedAverage, addDays } from '@/lib/schoolwork'
import { statusForDate } from '@/lib/justifications'

const r2 = (n: number | null) => (n === null ? '—' : (Math.round(n * 100) / 100).toFixed(2))
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Supabase returns at most 1000 rows per request: read page by page
async function all<T = any>(make: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

// ── HOMEWORK ──────────────────────────────────────────────────────────────────
export async function buildHomeworkSummary(supabase: any, school_id: string): Promise<string> {
  const t = today()
  const from = addDays(t, -30), to = addDays(t, 30)
  const hw = await all((a, b) => supabase.from('homework')
    .select('title, due_date, created_at, group_id, groups(name), courses(name), profiles(name)')
    .eq('school_id', school_id).gte('due_date', from).lte('due_date', to)
    .order('due_date', { ascending: true }).range(a, b))
  if (hw.length === 0) return `\n\n=== DEVOIRS (du ${from} au ${to}) ===\nAucun devoir publié sur cette période.`

  const upcoming = hw.filter(h => h.due_date >= t)
  const past     = hw.filter(h => h.due_date < t)
  const count = (list: any[], key: (h: any) => string) => {
    const m: Record<string, number> = {}
    list.forEach(h => { const k = key(h); m[k] = (m[k] ?? 0) + 1 })
    return Object.entries(m).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}: ${v}`).join(' | ')
  }
  // Busy days: 3+ homework due the same day for the same class
  const perDay: Record<string, number> = {}
  hw.forEach(h => { const k = `${h.groups?.name ?? '—'} le ${h.due_date}`; perDay[k] = (perDay[k] ?? 0) + 1 })
  const busy = Object.entries(perDay).filter(([, n]) => n >= 3).map(([k, n]) => `${k} (${n} devoirs)`)

  return [
    '', '',
    `=== DEVOIRS (aujourd'hui = ${t}; période du ${from} au ${to}) ===`,
    `Total: ${hw.length} devoirs | À venir: ${upcoming.length} | Déjà passés (30 derniers jours): ${past.length}`,
    'Par classe: ' + count(hw, h => h.groups?.name ?? '—'),
    'Par matière: ' + count(hw, h => h.courses?.name ?? '—'),
    'Par enseignant: ' + count(hw, h => h.profiles?.name ?? '—'),
    'Jours chargés (3 devoirs ou plus pour la même classe le même jour): ' + (busy.join(' | ') || 'aucun'),
    'Devoirs à venir (date de remise · classe · matière · enseignant · titre): ' +
      (upcoming.slice(0, 60).map(h => `${h.due_date} · ${h.groups?.name ?? '—'} · ${h.courses?.name ?? '—'} · ${h.profiles?.name ?? '—'} · ${h.title}`).join(' | ') || 'aucun'),
  ].join('\n')
}

// ── GRADES ────────────────────────────────────────────────────────────────────
export async function buildGradesSummary(supabase: any, school_id: string): Promise<string> {
  const { data: school } = await supabase.from('schools').select('plan, status').eq('id', school_id).single()
  if (!canUseGrades(school)) {
    return '\n\n=== NOTES DES CONTRÔLES ===\nNon disponibles: le suivi des notes est inclus dans les plans Growth et Premium (l\'école est en plan Starter). Si on te pose une question sur les notes, explique-le simplement.'
  }
  const year = schoolYearOf(today())
  const sem  = semesterOf(today())
  const evs = await all((a, b) => supabase.from('evaluations')
    .select('id, title, eval_date, semester, coefficient, max_score, published, group_id, groups(name), courses(name), profiles(name)')
    .eq('school_id', school_id).eq('school_year', year).range(a, b))
  if (evs.length === 0) return `\n\n=== NOTES DES CONTRÔLES (année ${year}) ===\nAucun contrôle saisi pour le moment.`

  const grades = await all((a, b) => supabase.from('grades')
    .select('evaluation_id, student_id, score, absent, students(name, group_id), evaluations!inner(school_id, school_year)')
    .eq('evaluations.school_id', school_id).eq('evaluations.school_year', year).range(a, b))
  const evById = new Map(evs.map(e => [e.id, e]))

  const lines: string[] = ['', '', `=== NOTES DES CONTRÔLES (année ${year}; semestre en cours = S${sem}; toutes les moyennes sont sur 20, pondérées par les coefficients) ===`]
  const drafts = evs.filter(e => !e.published)
  lines.push(`Contrôles: ${evs.length} (publiés aux parents: ${evs.length - drafts.length}, brouillons non publiés: ${drafts.length})`)
  if (drafts.length) lines.push('Brouillons non publiés: ' + drafts.map(e => `${e.groups?.name} · ${e.courses?.name} · ${e.title} (${e.eval_date}, ${e.profiles?.name ?? '—'})`).join(' | '))

  for (const s of [1, 2] as const) {
    const evS = evs.filter(e => e.semester === s)
    if (evS.length === 0) continue
    // student → course → items
    const per: Record<string, { name: string; group: string; courses: Record<string, any[]> }> = {}
    for (const g of grades) {
      const e = evById.get(g.evaluation_id); if (!e || e.semester !== s) continue
      const st = (per[g.student_id] ??= { name: g.students?.name ?? '—', group: e.groups?.name ?? '—', courses: {} })
      ;(st.courses[e.courses?.name ?? '—'] ??= []).push({ score: g.score === null ? null : Number(g.score), absent: g.absent, max: Number(e.max_score), coef: Number(e.coefficient) })
    }
    const studentRows = Object.values(per).map(st => {
      const subj = Object.entries(st.courses).map(([c, items]) => [c, weightedAverage(items)] as const)
      const vals = subj.map(([, v]) => v).filter((v): v is number => v !== null)
      const general = vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null
      return { ...st, subj, general }
    })
    // class × subject averages
    const classSubj: Record<string, Record<string, number[]>> = {}
    studentRows.forEach(st => st.subj.forEach(([c, v]) => { if (v !== null) ((classSubj[st.group] ??= {})[c] ??= []).push(v) }))
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length

    lines.push(`--- Semestre ${s} (${evS.length} contrôles) ---`)
    lines.push('Moyennes par classe et matière: ' + Object.entries(classSubj).map(([g, cs]) =>
      `${g} [${Object.entries(cs).map(([c, v]) => `${c}: ${r2(mean(v))}`).join(', ')}]`).join(' | '))
    const weak = studentRows.filter(st => st.general !== null && st.general < 10).sort((a, b) => a.general! - b.general!)
    lines.push(`Élèves en difficulté (moyenne générale < 10) — ${weak.length}: ` + (weak.map(st => `${st.name} (${st.group}) ${r2(st.general)}`).join(', ') || 'aucun'))
    const best = studentRows.filter(st => st.general !== null).sort((a, b) => b.general! - a.general!).slice(0, 10)
    lines.push('Meilleures moyennes: ' + best.map(st => `${st.name} (${st.group}) ${r2(st.general)}`).join(', '))
    lines.push('Tous les élèves (moyenne générale; matières): ' + studentRows.map(st =>
      `${st.name} (${st.group}) ${r2(st.general)}; ${st.subj.map(([c, v]) => `${c} ${r2(v)}`).join(', ')}`).join(' | '))
  }
  lines.push('Note: la moyenne générale est la moyenne simple des moyennes par matière (les coefficients des matières ne sont pas saisis dans l\'application).')
  return lines.join('\n')
}

// ── JUSTIFICATIONS ────────────────────────────────────────────────────────────
const REASON_FR: Record<string, string> = { sick: 'maladie', family: 'raison familiale', transport: 'transport', other: 'autre' }

export async function buildJustificationSummary(supabase: any, school_id: string): Promise<string> {
  const t = today()
  const year = schoolYearOf(t)
  const yearStart = `${year.slice(0, 4)}-09-01`
  const justifs = await all((a, b) => supabase.from('absence_justifications')
    .select('student_id, date_from, date_to, reason_type, status, created_at, students(name, groups(name))')
    .eq('school_id', school_id).gte('date_to', yearStart).range(a, b))

  // Absences / lates of the school year, to compute what is still unjustified
  const att = await all((a, b) => supabase.from('attendance')
    .select('student_id, status, students!inner(name, school_id, groups(name)), class_sessions!inner(session_date)')
    .in('status', ['absent', 'late']).eq('students.school_id', school_id)
    .gte('class_sessions.session_date', yearStart).range(a, b))

  const byStudentJ: Record<string, any[]> = {}
  justifs.forEach(j => (byStudentJ[j.student_id] ??= []).push(j))

  const per: Record<string, { name: string; group: string; total: number; justified: number; pending: number }> = {}
  att.forEach((r: any) => {
    const s = (per[r.student_id] ??= { name: r.students?.name ?? '—', group: r.students?.groups?.name ?? '—', total: 0, justified: 0, pending: 0 })
    s.total++
    const st = statusForDate(r.class_sessions.session_date, byStudentJ[r.student_id] ?? [])
    if (st === 'approved') s.justified++; else if (st === 'pending') s.pending++
  })
  const rows = Object.values(per)
  const totAbs = rows.reduce((x, s) => x + s.total, 0)
  const totJ   = rows.reduce((x, s) => x + s.justified, 0)
  const totP   = rows.reduce((x, s) => x + s.pending, 0)

  const pending = justifs.filter(j => j.status === 'pending')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  const days = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 86400000))
  const count = (s: string) => justifs.filter(j => j.status === s).length
  const reasons: Record<string, number> = {}
  justifs.forEach(j => { const k = REASON_FR[j.reason_type] ?? j.reason_type; reasons[k] = (reasons[k] ?? 0) + 1 })
  const mostUnjustified = rows.map(s => ({ ...s, un: s.total - s.justified - s.pending }))
    .filter(s => s.un > 0).sort((a, b) => b.un - a.un)

  return [
    '', '',
    `=== JUSTIFICATIONS D'ABSENCE envoyées par les parents (année ${year}) ===`,
    'Règle: une absence ou un retard est "justifié" seulement si la direction a ACCEPTÉ une justification qui couvre ce jour. Les explications écrites des parents et les certificats ne te sont pas communiqués (données de santé) — seulement le type de motif.',
    `Demandes: ${justifs.length} | En attente de traitement: ${count('pending')} | Acceptées: ${count('approved')} | Refusées: ${count('rejected')}`,
    'Par motif: ' + (Object.entries(reasons).map(([k, v]) => `${k}: ${v}`).join(' | ') || '—'),
    `Absences + retards de l'année: ${totAbs} | justifiés: ${totJ} | justification en attente: ${totP} | non justifiés: ${totAbs - totJ - totP}`,
    'Demandes en attente (élève · classe · période · motif · envoyée il y a): ' +
      (pending.map(j => `${j.students?.name ?? '—'} · ${j.students?.groups?.name ?? '—'} · ${j.date_from === j.date_to ? j.date_from : j.date_from + ' → ' + j.date_to} · ${REASON_FR[j.reason_type] ?? j.reason_type} · ${days(j.created_at)} j`).join(' | ') || 'aucune'),
    'Élèves avec le plus d\'absences/retards NON justifiés: ' +
      (mostUnjustified.slice(0, 25).map(s => `${s.name} (${s.group}) ${s.un} non justifiés sur ${s.total}`).join(', ') || 'aucun'),
  ].join('\n')
}
