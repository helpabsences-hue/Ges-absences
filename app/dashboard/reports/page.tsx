// 'use client'

// export const dynamic = 'force-dynamic'
// // app/dashboard/reports/page.tsx — lean orchestrator (~120 lines)

// import { useEffect, useState, useCallback } from 'react'
// import * as XLSX from 'xlsx'
// import { createClient }     from '@/lib/supabase/client'
// import { useGroupStore }    from '@/stores/useGroupStore'
// import { useSettingsStore } from '@/stores/useSettingsStore'

// import { type Lang, type MainTab, type StatTab, type FilterType, type GroupStat, type StudentStat, type AbsenceRow, PIE_COLORS, parseTime, fmtHours } from '@/components/analytics/reports/types'
// import { ReportCharts }       from '@/components/analytics/reports/ReportCharts'
// import { ReportStatsTables }  from '@/components/analytics/reports/ReportStatsTables'
// import { ReportDetailsTable } from '@/components/analytics/reports/ReportDetailsTable'

// const UI: Record<Lang, Record<string, string>> = {
//   fr: {
//     title: 'Rapports Détaillés', subtitle: "Analyses approfondies et statistiques d'assiduité",
//     dateFrom: 'Date de début', dateTo: 'Date de fin', group: 'Groupe', allGroups: 'Tous les groupes',
//     sessions: 'Séances', present: 'Présents', absent: 'Absents', late: 'Retards',
//     tabStats: 'Statistiques', tabDetails: 'Détails Absences',
//     barTitle: 'Assiduité par Classe', pieTitle: 'Raisons des Absences',
//     noData: 'Aucune donnée', noAbsence: 'Aucune absence',
//     byGroup: 'Par Groupe', byStudent: 'Par Étudiant',
//     colGroup: 'Groupe', colPresent: 'Présents', colLate: 'Retards', colAbsent: 'Absents', colHours: 'Heures abs.', colRate: 'Taux',
//     colStudent: 'Étudiant', colClass: 'Classe', colCourse: 'Cours', colDate: 'Date / Séance',
//     colType: 'Type', colReason: 'Raison', colState: 'État',
//     atRisk: 'À risque', records: 'relevés', hours: 'h',
//     allFilter: 'Toutes', absentsFilter: 'Absences', latesFilter: 'Retards',
//     exportCsv: 'Télécharger Excel',
//     exportPdf: 'Télécharger PDF',
//     noRecords: 'Aucun enregistrement', adjustFilters: "Essayez d'ajuster les filtres",
//     justified: 'Justifiée', notJustified: 'Non justifiée',
//     absentBadge: 'Absent', lateBadge: 'Retard',
//   },
//   en: {
//     title: 'Detailed Reports', subtitle: 'In-depth analysis and attendance statistics',
//     dateFrom: 'Start date', dateTo: 'End date', group: 'Group', allGroups: 'All groups',
//     sessions: 'Sessions', present: 'Present', absent: 'Absent', late: 'Late',
//     tabStats: 'Statistics', tabDetails: 'Absence Details',
//     barTitle: 'Attendance by Class', pieTitle: 'Absence Reasons',
//     noData: 'No data', noAbsence: 'No absences',
//     byGroup: 'By Group', byStudent: 'By Student',
//     colGroup: 'Group', colPresent: 'Present', colLate: 'Late', colAbsent: 'Absent', colHours: 'Abs. hours', colRate: 'Rate',
//     colStudent: 'Student', colClass: 'Class', colCourse: 'Course', colDate: 'Date / Session',
//     colType: 'Type', colReason: 'Reason', colState: 'State',
//     atRisk: 'At risk', records: 'records', hours: 'h',
//     allFilter: 'All', absentsFilter: 'Absences', latesFilter: 'Lates',
//     exportCsv: 'Download Excel',
//     exportPdf: 'Download PDF',
//     noRecords: 'No records', adjustFilters: 'Try adjusting your filters',
//     justified: 'Justified', notJustified: 'Not justified',
//     absentBadge: 'Absent', lateBadge: 'Late',
//   },
//   ar: {
//     title: 'التقارير التفصيلية', subtitle: 'تحليل معمّق وإحصائيات الحضور',
//     dateFrom: 'تاريخ البداية', dateTo: 'تاريخ النهاية', group: 'الفصل', allGroups: 'جميع الفصول',
//     sessions: 'الحصص', present: 'حاضر', absent: 'غائب', late: 'متأخر',
//     tabStats: 'الإحصائيات', tabDetails: 'تفاصيل الغيابات',
//     barTitle: 'الحضور حسب الفصل', pieTitle: 'أسباب الغياب',
//     noData: 'لا توجد بيانات', noAbsence: 'لا توجد غيابات',
//     byGroup: 'حسب الفصل', byStudent: 'حسب الطالب',
//     colGroup: 'الفصل', colPresent: 'حاضر', colLate: 'متأخر', colAbsent: 'غائب', colHours: 'ساعات غياب', colRate: 'النسبة',
//     colStudent: 'الطالب', colClass: 'الفصل', colCourse: 'المادة', colDate: 'التاريخ / الحصة',
//     colType: 'النوع', colReason: 'السبب', colState: 'الحالة',
//     atRisk: 'في خطر', records: 'سجلات', hours: 'س',
//     allFilter: 'الكل', absentsFilter: 'الغيابات', latesFilter: 'التأخيرات',
//     exportCsv: 'تنزيل Excel',
//     exportPdf: 'تنزيل PDF',
//     noRecords: 'لا توجد سجلات', adjustFilters: 'جرّب تعديل الفلاتر',
//     justified: 'مبرّر', notJustified: 'غير مبرّر',
//     absentBadge: 'غائب', lateBadge: 'متأخر',
//   },
// }

// export default function ReportsPage() {
//   const { groups, fetchGroups } = useGroupStore()
//   const { language }            = useSettingsStore()
//   const lang       = (language || 'fr') as Lang
//   const ui         = UI[lang]
//   const isRtl      = lang === 'ar'
//   const dateLocale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR'

//   const [dateFrom,      setDateFrom]      = useState(() => { const d = new Date(); d.setDate(d.getDate()-30); return localDate(d) })
//   const [dateTo,        setDateTo]        = useState(() => localDate())
//   const [selectedGroup, setSelectedGroup] = useState('')
//   const [mainTab,       setMainTab]       = useState<MainTab>('charts')
//   const [statTab,       setStatTab]       = useState<StatTab>('group')
//   const [filterType,    setFilterType]    = useState<FilterType>('all')
//   const [groupStats,    setGroupStats]    = useState<GroupStat[]>([])
//   const [studentStats,  setStudentStats]  = useState<StudentStat[]>([])
//   const [reasonData,    setReasonData]    = useState<{ name: string; value: number; fill: string }[]>([])
//   const [schoolYears, setSchoolYears] = useState<{ label: string; from: string; to: string }[]>([])
//   const [absenceRows,   setAbsenceRows]   = useState<AbsenceRow[]>([])

//   // Fetch distinct school years from class_sessions
//   useEffect(() => {
//     const fetchYears = async () => {
//       const supabase = createClient()
//       const { data } = await supabase
//         .from('class_sessions')
//         .select('session_date')
//         .order('session_date', { ascending: true })

//       if (!data || data.length === 0) return

//       const yearSet = new Set<number>()
//       data.forEach((r: any) => {
//         if (!r.session_date) return
//         const d = new Date(r.session_date)
//         const month = d.getMonth()
//         const startYear = month >= 8 ? d.getFullYear() : d.getFullYear() - 1
//         yearSet.add(startYear)
//       })

//       const years = Array.from(yearSet).sort((a, b) => b - a).map(startYear => ({
//         label: `${startYear}–${startYear + 1}`,
//         from:  `${startYear}-09-01`,
//         to:    `${startYear + 1}-06-30`,
//       }))

//       setSchoolYears(years)
//     }
//     fetchYears()
//   }, [])
//   const [totals,        setTotals]        = useState({ sessions: 0, present: 0, absent: 0, late: 0 })
//   const [loading,       setLoading]       = useState(false)

//   useEffect(() => { fetchGroups() }, [fetchGroups])

//   const loadReport = useCallback(async () => {
//     setLoading(true)
//     const supabase = createClient()
//     const { data: rows } = await supabase
//       .from('attendance')
//       .select(`id, status, reason, arrival_time,
//         students ( id, name, massar_code, group_id, groups ( id, name ) ),
//         class_sessions!inner ( session_date,
//           teacher_planning!inner ( group_id, start_time, end_time,
//             groups ( id, name, year ), courses ( name ) ) )`)
//       .gte('class_sessions.session_date', dateFrom)
//       .lte('class_sessions.session_date', dateTo)

//     if (!rows) { setLoading(false); return }

//     const valid    = rows.filter((r: any) => r.class_sessions?.session_date)
//     const filtered = selectedGroup
//       ? valid.filter((r: any) => r.class_sessions?.teacher_planning?.group_id === selectedGroup)
//       : valid

//     const getDuration = (r: any) => {
//       const tp = r.class_sessions?.teacher_planning
//       if (!tp?.start_time || !tp?.end_time) return 0
//       return Math.max(0, parseTime(tp.end_time) - parseTime(tp.start_time))
//     }

//     const getLateMinutes = (r: any) => {
//       const tp = r.class_sessions?.teacher_planning
//       if (!tp?.start_time) return 0
//       // If exact arrival time recorded — use it
//       if (r.arrival_time) {
//         const late = parseTime(r.arrival_time) - parseTime(tp.start_time)
//         return Math.max(0, late)
//       }
//       // Fallback: half session
//       return Math.round(getDuration(r) / 2)
//     }

//     setTotals({
//       sessions: new Set(valid.map((r: any) => r.class_sessions?.session_date)).size,
//       present:  filtered.filter((r: any) => r.status === 'present').length,
//       absent:   filtered.filter((r: any) => r.status === 'absent').length,
//       late:     filtered.filter((r: any) => r.status === 'late').length,
//     })

//     const gMap: Record<string, GroupStat> = {}
//     valid.forEach((r: any) => {
//       const g = r.class_sessions?.teacher_planning?.groups; if (!g) return
//       if (!gMap[g.id]) gMap[g.id] = { group_id: g.id, group_name: g.name, year: g.year, total: 0, present: 0, absent: 0, late: 0, rate: 0, absenceMinutes: 0 }
//       gMap[g.id].total++
//       if (r.status === 'present') gMap[g.id].present++
//       if (r.status === 'absent')  { gMap[g.id].absent++;  gMap[g.id].absenceMinutes += getDuration(r) }
//       if (r.status === 'late')    { gMap[g.id].late++;    gMap[g.id].absenceMinutes += getLateMinutes(r) }
//     })
//     setGroupStats(Object.values(gMap).map(g => ({ ...g, rate: g.total > 0 ? Math.round(((g.present + g.late) / g.total) * 100) : 0 })).sort((a,b) => a.rate-b.rate))

//     const sMap: Record<string, StudentStat> = {}
//     filtered.forEach((r: any) => {
//       const s = r.students; if (!s) return
//       if (!sMap[s.id]) sMap[s.id] = { student_id: s.id, student_name: s.name, massar_code: s.massar_code, group_name: s.groups?.name ?? '—', total: 0, present: 0, absent: 0, late: 0, rate: 0, absenceMinutes: 0 }
//       sMap[s.id].total++
//       if (r.status === 'present') sMap[s.id].present++
//       if (r.status === 'absent')  { sMap[s.id].absent++;  sMap[s.id].absenceMinutes += getDuration(r) }
//       if (r.status === 'late')    { sMap[s.id].late++;    sMap[s.id].absenceMinutes += getLateMinutes(r) }
//     })
//     setStudentStats(Object.values(sMap).map(s => ({ ...s, rate: s.total > 0 ? Math.round(((s.present + s.late) / s.total) * 100) : 0 })).sort((a,b) => a.rate-b.rate))

//     const rMap: Record<string, number> = {}
//     filtered.filter((r: any) => r.status === 'absent').forEach((r: any) => {
//       const key = r.reason?.trim() || 'Non spécifié'
//       rMap[key] = (rMap[key] ?? 0) + 1
//     })
//     setReasonData(Object.entries(rMap).map(([name, value], i) => ({ name, value, fill: PIE_COLORS[i % PIE_COLORS.length] })))

//     setAbsenceRows(
//       filtered.filter((r: any) => r.status === 'absent' || r.status === 'late')
//         .map((r: any) => {
//           const tp = r.class_sessions?.teacher_planning
//           const lateMinutes = r.status === 'late' ? getLateMinutes(r) : getDuration(r)
//           return {
//             id: r.id, studentName: r.students?.name ?? '—', massarCode: r.students?.massar_code ?? '—',
//             groupName: r.students?.groups?.name ?? tp?.groups?.name ?? '—',
//             courseName: tp?.courses?.name ?? '—', date: r.class_sessions.session_date,
//             timeSlot: tp?.start_time && tp?.end_time ? `${tp.start_time.slice(0,5)}–${tp.end_time.slice(0,5)}` : '—',
//             status: r.status, reason: r.reason?.trim() || '', justified: !!r.reason?.trim(),
//             durationMinutes: lateMinutes,
//             arrival_time: r.arrival_time ?? null,
//           }
//         }).sort((a, b) => b.date.localeCompare(a.date))
//     )
//     setLoading(false)
//   }, [dateFrom, dateTo, selectedGroup])

//   useEffect(() => { loadReport() }, [loadReport])

//   const filteredAbsences = absenceRows.filter((r: AbsenceRow) => filterType === 'all' || r.status === filterType)

//   // ── Excel Export (replaces CSV) ───────────────────────
//   const handleExportPdf = () => {
//     const params = new URLSearchParams({
//       from:  dateFrom,
//       to:    dateTo,
//       lang,
//       ...(selectedGroup ? { group: selectedGroup } : {}),
//     })
//     window.open(`/api/export-pdf?${params.toString()}`, '_blank')
//   }

//   const handleExportCsv = () => {
//     const wb = XLSX.utils.book_new()

//     // Sheet 1 — Absence details (matches exactly the table the user sees)
//     const detailHeaders = [
//       ui.colStudent, 'Massar', ui.colClass, ui.colCourse,
//       ui.colDate, ui.colType, ui.colReason, ui.colState, ui.colHours
//     ]
//     const detailRows = filteredAbsences.map(r => [
//       r.studentName,
//       r.massarCode,
//       r.groupName,
//       r.courseName,
//       new Date(r.date).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + r.timeSlot,
//       r.status === 'absent' ? ui.absentBadge : ui.lateBadge,
//       r.reason || '—',
//       r.justified ? ui.justified : ui.notJustified,
//       fmtHours(r.durationMinutes, ui.hours),
//     ])
//     const wsDetails = XLSX.utils.aoa_to_sheet([detailHeaders, ...detailRows])
//     wsDetails['!cols'] = [
//       { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 16 },
//       { wch: 28 }, { wch: 10 }, { wch: 16 }, { wch: 12 }, { wch: 10 }
//     ]
//     XLSX.utils.book_append_sheet(wb, wsDetails, lang === 'ar' ? 'التفاصيل' : lang === 'en' ? 'Details' : 'Détails')

//     // Sheet 2 — Student summary
//     const studentHeaders = [ui.colStudent, 'Massar', ui.colClass, 'Total', ui.colPresent, ui.colAbsent, ui.colLate, ui.colHours, ui.colRate]
//     const studentRows = studentStats.map(s => [
//       s.student_name, s.massar_code, s.group_name,
//       s.total, s.present, s.absent, s.late,
//       fmtHours(s.absenceMinutes, ui.hours),
//       s.rate + '%'
//     ])
//     const wsStudents = XLSX.utils.aoa_to_sheet([studentHeaders, ...studentRows])
//     wsStudents['!cols'] = [
//       { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 8 },
//       { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 }
//     ]
//     XLSX.utils.book_append_sheet(wb, wsStudents, lang === 'ar' ? 'الطلاب' : lang === 'en' ? 'Students' : 'Étudiants')

//     // Sheet 3 — Group summary
//     const groupHeaders = [ui.colGroup, ui.colPresent, ui.colAbsent, ui.colLate, ui.colHours, ui.colRate]
//     const groupRows = groupStats.map(g => [
//       g.group_name, g.present, g.absent, g.late,
//       fmtHours(g.absenceMinutes, ui.hours),
//       g.rate + '%'
//     ])
//     const wsGroups = XLSX.utils.aoa_to_sheet([groupHeaders, ...groupRows])
//     wsGroups['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 }]
//     XLSX.utils.book_append_sheet(wb, wsGroups, lang === 'ar' ? 'الفصول' : lang === 'en' ? 'Groups' : 'Groupes')

//     XLSX.writeFile(wb, `rapport-absences-${dateFrom}-${dateTo}.xlsx`)
//   }

//   return (
//     <div className={`max-w-6xl mx-auto space-y-4 sm:space-y-6 ${isRtl ? 'text-right' : ''}`}>

//       {/* Header */}
//       <div>
//         <h2 className="text-lg sm:text-xl font-semibold text-white">{ui.title}</h2>
//         <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{ui.subtitle}</p>
//       </div>

//       {/* Filters */}
//       <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 sm:px-5 py-4">


//         <div className={`flex flex-wrap items-end gap-3 sm:gap-4 ${isRtl ? 'flex-row-reverse' : ''}`}>
//           <div>
//             <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.dateFrom}</label>
//             <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
//               className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
//           </div>
//           <div>
//             <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.dateTo}</label>
//             <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
//               className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
//           </div>
//           <div>
//             <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.group}</label>
//             <select value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}
//               className={`bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition ${isRtl ? 'text-right' : ''}`}>
//               <option value="">{ui.allGroups}</option>
//               {groups.map(g => <option key={g.id} value={g.id}>{g.name} — {g.year}</option>)}
//             </select>
//           </div>
//           <div className={`flex gap-1.5 ${isRtl ? 'flex-row-reverse' : ''}`}>
//             {[
//               { label: lang === 'ar' ? '٧أيام' : lang === 'en' ? '7d' : '7j',  days: 7  },
//               { label: lang === 'ar' ? '٣٠يوم' : lang === 'en' ? '30d' : '30j', days: 30 },
//               { label: lang === 'ar' ? '٩٠يوم' : lang === 'en' ? '90d' : '90j', days: 90 },
//             ].map(({ label, days }) => (
//               <button key={label} onClick={() => { const d = new Date(); d.setDate(d.getDate()-days); setDateFrom(localDate(d)); setDateTo(localDate()) }}
//                 className="text-xs font-medium px-3 py-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 border border-slate-700 transition">
//                 {label}
//               </button>
//             ))}
//           </div>
//         </div>
//       </div>



//       {/* Main tabs */}
//       <div className={`flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit ${isRtl ? 'flex-row-reverse' : ''}`}>
//         {([
//           { key: 'charts'  as MainTab, label: ui.tabStats   },
//           { key: 'details' as MainTab, label: ui.tabDetails },
//         ]).map(({ key, label }) => (
//           <button key={key} onClick={() => setMainTab(key)}
//             className={`px-4 sm:px-5 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap
//               ${mainTab === key ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>
//             {label}
//           </button>
//         ))}
//       </div>

//       {/* Stats tab */}
//       {mainTab === 'charts' && (
//         <div className="space-y-4 sm:space-y-6">
//           <ReportCharts
//             loading={loading} groupStats={groupStats} reasonData={reasonData}
//             barTitle={ui.barTitle} pieTitle={ui.pieTitle}
//             noData={ui.noData} noAbsence={ui.noAbsence} rateLabel={ui.colRate}
//           />
//           <ReportStatsTables
//             loading={loading} statTab={statTab} setStatTab={setStatTab}
//             groupStats={groupStats} studentStats={studentStats} isRtl={isRtl}
//             labels={{ byGroup: ui.byGroup, byStudent: ui.byStudent, colGroup: ui.colGroup,
//               colPresent: ui.colPresent, colLate: ui.colLate, colAbsent: ui.colAbsent,
//               colHours: ui.colHours, colRate: ui.colRate, colStudent: ui.colStudent,
//               colClass: ui.colClass, atRisk: ui.atRisk, records: ui.records,
//               hours: ui.hours, noData: ui.noData }}
//           />
//         </div>
//       )}

//       {/* Details tab */}
//       {mainTab === 'details' && (
//         <ReportDetailsTable
//           loading={loading} absenceRows={absenceRows}
//           filteredAbsences={filteredAbsences} filterType={filterType}
//           setFilterType={setFilterType} onExport={handleExportCsv}
//           onExportPdf={handleExportPdf}
//           isRtl={isRtl} dateLocale={dateLocale}
//           labels={{ allFilter: ui.allFilter, absentsFilter: ui.absentsFilter,
//             latesFilter: ui.latesFilter, exportCsv: ui.exportCsv,
//             exportPdf: ui.exportPdf,
//             noRecords: ui.noRecords, adjustFilters: ui.adjustFilters,
//             colStudent: ui.colStudent, colClass: ui.colClass, colCourse: ui.colCourse,
//             colDate: ui.colDate, colType: ui.colType, colHours: ui.colHours,
//             colReason: ui.colReason, colState: ui.colState,
//             absentBadge: ui.absentBadge, lateBadge: ui.lateBadge,
//             justified: ui.justified, notJustified: ui.notJustified, hours: ui.hours }}
//         />
//       )}
//     </div>
//   )
// }


'use client'

export const dynamic = 'force-dynamic'
// app/dashboard/reports/page.tsx — lean orchestrator (~120 lines)

import { useEffect, useState, useCallback } from 'react'
import { localDate } from '@/lib/utils'
import { type JustStatus, statusForDate, T as JT } from '@/lib/justifications'
import * as XLSX from 'xlsx'
import { createClient }     from '@/lib/supabase/client'
import { useGroupStore }    from '@/stores/useGroupStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

import { type Lang, type MainTab, type StatTab, type FilterType, type GroupStat, type StudentStat, type AbsenceRow, PIE_COLORS, parseTime, fmtHours } from '@/components/analytics/reports/types'
import { ReportCharts }       from '@/components/analytics/reports/ReportCharts'
import { ReportStatsTables }  from '@/components/analytics/reports/ReportStatsTables'
import { ReportDetailsTable } from '@/components/analytics/reports/ReportDetailsTable'

const UI: Record<Lang, Record<string, string>> = {
  fr: {
    title: 'Rapports Détaillés', subtitle: "Analyses approfondies et statistiques d'assiduité",
    dateFrom: 'Date de début', dateTo: 'Date de fin', group: 'Groupe', allGroups: 'Tous les groupes',
    sessions: 'Séances', present: 'Présents', absent: 'Absents', late: 'Retards',
    tabStats: 'Statistiques', tabDetails: 'Détails Absences',
    barTitle: 'Assiduité par Classe', pieTitle: 'Raisons des Absences',
    noData: 'Aucune donnée', noAbsence: 'Aucune absence',
    byGroup: 'Par Groupe', byStudent: 'Par Étudiant',
    colGroup: 'Groupe', colPresent: 'Présents', colLate: 'Retards', colAbsent: 'Absents', colHours: 'Heures abs.', colRate: 'Taux',
    colStudent: 'Étudiant', colClass: 'Classe', colCourse: 'Cours', colDate: 'Date / Séance',
    colType: 'Type', colReason: 'Raison', colState: 'État',
    atRisk: 'À risque', records: 'relevés', hours: 'h',
    allFilter: 'Toutes', absentsFilter: 'Absences', latesFilter: 'Retards',
    exportCsv: 'Télécharger Excel',
    exportPdf: 'Télécharger PDF',
    noRecords: 'Aucun enregistrement', adjustFilters: "Essayez d'ajuster les filtres",
    justified: 'Justifiée', notJustified: 'Non justifiée',
    absentBadge: 'Absent', lateBadge: 'Retard',
  },
  en: {
    title: 'Detailed Reports', subtitle: 'In-depth analysis and attendance statistics',
    dateFrom: 'Start date', dateTo: 'End date', group: 'Group', allGroups: 'All groups',
    sessions: 'Sessions', present: 'Present', absent: 'Absent', late: 'Late',
    tabStats: 'Statistics', tabDetails: 'Absence Details',
    barTitle: 'Attendance by Class', pieTitle: 'Absence Reasons',
    noData: 'No data', noAbsence: 'No absences',
    byGroup: 'By Group', byStudent: 'By Student',
    colGroup: 'Group', colPresent: 'Present', colLate: 'Late', colAbsent: 'Absent', colHours: 'Abs. hours', colRate: 'Rate',
    colStudent: 'Student', colClass: 'Class', colCourse: 'Course', colDate: 'Date / Session',
    colType: 'Type', colReason: 'Reason', colState: 'State',
    atRisk: 'At risk', records: 'records', hours: 'h',
    allFilter: 'All', absentsFilter: 'Absences', latesFilter: 'Lates',
    exportCsv: 'Download Excel',
    exportPdf: 'Download PDF',
    noRecords: 'No records', adjustFilters: 'Try adjusting your filters',
    justified: 'Justified', notJustified: 'Not justified',
    absentBadge: 'Absent', lateBadge: 'Late',
  },
  ar: {
    title: 'التقارير التفصيلية', subtitle: 'تحليل معمّق وإحصائيات الحضور',
    dateFrom: 'تاريخ البداية', dateTo: 'تاريخ النهاية', group: 'الفصل', allGroups: 'جميع الفصول',
    sessions: 'الحصص', present: 'حاضر', absent: 'غائب', late: 'متأخر',
    tabStats: 'الإحصائيات', tabDetails: 'تفاصيل الغيابات',
    barTitle: 'الحضور حسب الفصل', pieTitle: 'أسباب الغياب',
    noData: 'لا توجد بيانات', noAbsence: 'لا توجد غيابات',
    byGroup: 'حسب الفصل', byStudent: 'حسب الطالب',
    colGroup: 'الفصل', colPresent: 'حاضر', colLate: 'متأخر', colAbsent: 'غائب', colHours: 'ساعات غياب', colRate: 'النسبة',
    colStudent: 'الطالب', colClass: 'الفصل', colCourse: 'المادة', colDate: 'التاريخ / الحصة',
    colType: 'النوع', colReason: 'السبب', colState: 'الحالة',
    atRisk: 'في خطر', records: 'سجلات', hours: 'س',
    allFilter: 'الكل', absentsFilter: 'الغيابات', latesFilter: 'التأخيرات',
    exportCsv: 'تنزيل Excel',
    exportPdf: 'تنزيل PDF',
    noRecords: 'لا توجد سجلات', adjustFilters: 'جرّب تعديل الفلاتر',
    justified: 'مبرّر', notJustified: 'غير مبرّر',
    absentBadge: 'غائب', lateBadge: 'متأخر',
  },
}

export default function ReportsPage() {
  const { groups, fetchGroups } = useGroupStore()
  const { language }            = useSettingsStore()
  const lang       = (language || 'fr') as Lang
  const ui         = UI[lang]
  const isRtl      = lang === 'ar'
  const dateLocale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR'

  const [dateFrom,      setDateFrom]      = useState(() => { const d = new Date(); d.setDate(d.getDate()-30); return localDate(d) })
  const [dateTo,        setDateTo]        = useState(() => localDate())
  const [selectedGroup, setSelectedGroup] = useState('')
  const [mainTab,       setMainTab]       = useState<MainTab>('charts')
  const [statTab,       setStatTab]       = useState<StatTab>('group')
  const [filterType,    setFilterType]    = useState<FilterType>('all')
  const [groupStats,    setGroupStats]    = useState<GroupStat[]>([])
  const [studentStats,  setStudentStats]  = useState<StudentStat[]>([])
  const [reasonData,    setReasonData]    = useState<{ name: string; value: number; fill: string }[]>([])
  const [schoolYears, setSchoolYears] = useState<{ label: string; from: string; to: string }[]>([])
  const [absenceRows,   setAbsenceRows]   = useState<AbsenceRow[]>([])

  // Fetch distinct school years from class_sessions
  useEffect(() => {
    const fetchYears = async () => {
      const supabase = createClient()
      const { data } = await supabase
        .from('class_sessions')
        .select('session_date')
        .order('session_date', { ascending: true })

      if (!data || data.length === 0) return

      const yearSet = new Set<number>()
      data.forEach((r: any) => {
        if (!r.session_date) return
        const d = new Date(r.session_date)
        const month = d.getMonth()
        const startYear = month >= 8 ? d.getFullYear() : d.getFullYear() - 1
        yearSet.add(startYear)
      })

      const years = Array.from(yearSet).sort((a, b) => b - a).map(startYear => ({
        label: `${startYear}–${startYear + 1}`,
        from:  `${startYear}-09-01`,
        to:    `${startYear + 1}-06-30`,
      }))

      setSchoolYears(years)
    }
    fetchYears()
  }, [])
  const [totals,        setTotals]        = useState({ sessions: 0, present: 0, absent: 0, late: 0 })
  const [loading,       setLoading]       = useState(false)

  useEffect(() => { fetchGroups() }, [fetchGroups])

  const loadReport = useCallback(async () => {
    setLoading(true)
    const supabase = createClient()
    const { data: rows } = await supabase
      .from('attendance')
      .select(`id, status, reason, arrival_time,
        students ( id, name, massar_code, group_id, groups ( id, name ) ),
        class_sessions!inner ( session_date,
          teacher_planning!inner ( group_id, start_time, end_time,
            groups ( id, name, year ), courses ( name ) ) )`)
      .gte('class_sessions.session_date', dateFrom)
      .lte('class_sessions.session_date', dateTo)

    if (!rows) { setLoading(false); return }

    // Parent justifications overlapping the period (approved → justified, pending → waiting)
    const { data: justifs } = await supabase
      .from('absence_justifications')
      .select('student_id, date_from, date_to, status')
      .in('status', ['approved', 'pending'])
      .lte('date_from', dateTo).gte('date_to', dateFrom)
    const justifByStudent: Record<string, { date_from: string; date_to: string; status: JustStatus }[]> = {}
    ;(justifs ?? []).forEach((j: any) => { (justifByStudent[j.student_id] ??= []).push(j) })

    const valid    = rows.filter((r: any) => r.class_sessions?.session_date)
    const filtered = selectedGroup
      ? valid.filter((r: any) => r.class_sessions?.teacher_planning?.group_id === selectedGroup)
      : valid

    const getDuration = (r: any) => {
      const tp = r.class_sessions?.teacher_planning
      if (!tp?.start_time || !tp?.end_time) return 0
      return Math.max(0, parseTime(tp.end_time) - parseTime(tp.start_time))
    }

    const getLateMinutes = (r: any) => {
      const tp = r.class_sessions?.teacher_planning
      if (!tp?.start_time) return 0
      // If exact arrival time recorded — use it
      if (r.arrival_time) {
        const late = parseTime(r.arrival_time) - parseTime(tp.start_time)
        return Math.max(0, late)
      }
      // Fallback: half session
      return Math.round(getDuration(r) / 2)
    }

    setTotals({
      sessions: new Set(valid.map((r: any) => r.class_sessions?.session_date)).size,
      present:  filtered.filter((r: any) => r.status === 'present').length,
      absent:   filtered.filter((r: any) => r.status === 'absent').length,
      late:     filtered.filter((r: any) => r.status === 'late').length,
    })

    const gMap: Record<string, GroupStat> = {}
    valid.forEach((r: any) => {
      const g = r.class_sessions?.teacher_planning?.groups; if (!g) return
      if (!gMap[g.id]) gMap[g.id] = { group_id: g.id, group_name: g.name, year: g.year, total: 0, present: 0, absent: 0, late: 0, rate: 0, absenceMinutes: 0 }
      gMap[g.id].total++
      if (r.status === 'present') gMap[g.id].present++
      if (r.status === 'absent')  { gMap[g.id].absent++;  gMap[g.id].absenceMinutes += getDuration(r) }
      if (r.status === 'late')    { gMap[g.id].late++;    gMap[g.id].absenceMinutes += getLateMinutes(r) }
    })
    setGroupStats(Object.values(gMap).map(g => ({ ...g, rate: g.total > 0 ? Math.round(((g.present + g.late) / g.total) * 100) : 0 })).sort((a,b) => a.rate-b.rate))

    const sMap: Record<string, StudentStat> = {}
    filtered.forEach((r: any) => {
      const s = r.students; if (!s) return
      if (!sMap[s.id]) sMap[s.id] = { student_id: s.id, student_name: s.name, massar_code: s.massar_code, group_name: s.groups?.name ?? '—', total: 0, present: 0, absent: 0, late: 0, rate: 0, absenceMinutes: 0 }
      sMap[s.id].total++
      if (r.status === 'present') sMap[s.id].present++
      if (r.status === 'absent')  { sMap[s.id].absent++;  sMap[s.id].absenceMinutes += getDuration(r) }
      if (r.status === 'late')    { sMap[s.id].late++;    sMap[s.id].absenceMinutes += getLateMinutes(r) }
    })
    setStudentStats(Object.values(sMap).map(s => ({ ...s, rate: s.total > 0 ? Math.round(((s.present + s.late) / s.total) * 100) : 0 })).sort((a,b) => a.rate-b.rate))

    const rMap: Record<string, number> = {}
    filtered.filter((r: any) => r.status === 'absent').forEach((r: any) => {
      const key = r.reason?.trim() || 'Non spécifié'
      rMap[key] = (rMap[key] ?? 0) + 1
    })
    setReasonData(Object.entries(rMap).map(([name, value], i) => ({ name, value, fill: PIE_COLORS[i % PIE_COLORS.length] })))

    setAbsenceRows(
      filtered.filter((r: any) => r.status === 'absent' || r.status === 'late')
        .map((r: any) => {
          const tp = r.class_sessions?.teacher_planning
          const lateMinutes = r.status === 'late' ? getLateMinutes(r) : getDuration(r)
          return {
            id: r.id, studentName: r.students?.name ?? '—', massarCode: r.students?.massar_code ?? '—',
            groupName: r.students?.groups?.name ?? tp?.groups?.name ?? '—',
            courseName: tp?.courses?.name ?? '—', date: r.class_sessions.session_date,
            timeSlot: tp?.start_time && tp?.end_time ? `${tp.start_time.slice(0,5)}–${tp.end_time.slice(0,5)}` : '—',
            status: r.status, reason: r.reason?.trim() || '',
            justified: statusForDate(r.class_sessions.session_date, justifByStudent[r.students?.id] ?? []) === 'approved',
            pending:   statusForDate(r.class_sessions.session_date, justifByStudent[r.students?.id] ?? []) === 'pending',
            durationMinutes: lateMinutes,
            arrival_time: r.arrival_time ?? null,
          }
        }).sort((a, b) => b.date.localeCompare(a.date))
    )
    setLoading(false)
  }, [dateFrom, dateTo, selectedGroup])

  useEffect(() => { loadReport() }, [loadReport])

  const filteredAbsences = absenceRows.filter((r: AbsenceRow) => filterType === 'all' || r.status === filterType)

  // ── Excel Export (replaces CSV) ───────────────────────
  const handleExportPdf = () => {
    const params = new URLSearchParams({
      from:   dateFrom,
      to:     dateTo,
      lang,
      filter: filterType,
      ...(selectedGroup ? { group: selectedGroup } : {}),
    })
    window.open(`/api/export-pdf?${params.toString()}`, '_blank')
  }

  const handleExportCsv = () => {
    const wb = XLSX.utils.book_new()

    // Sheet 1 — Absence details (matches exactly the table the user sees)
    const detailHeaders = [
      ui.colStudent, 'Massar', ui.colClass, ui.colCourse,
      ui.colDate, ui.colType, ui.colReason, ui.colState, ui.colHours
    ]
    const detailRows = filteredAbsences.map(r => [
      r.studentName,
      r.massarCode,
      r.groupName,
      r.courseName,
      new Date(r.date).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + r.timeSlot,
      r.status === 'absent' ? ui.absentBadge : ui.lateBadge,
      r.reason || '—',
      r.justified ? ui.justified : r.pending ? JT[lang].pending : ui.notJustified,
      fmtHours(r.durationMinutes, ui.hours),
    ])
    const wsDetails = XLSX.utils.aoa_to_sheet([detailHeaders, ...detailRows])
    wsDetails['!cols'] = [
      { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 16 },
      { wch: 28 }, { wch: 10 }, { wch: 16 }, { wch: 12 }, { wch: 10 }
    ]
    XLSX.utils.book_append_sheet(wb, wsDetails, lang === 'ar' ? 'التفاصيل' : lang === 'en' ? 'Details' : 'Détails')

    // Sheet 2 — Student summary
    const studentHeaders = [ui.colStudent, 'Massar', ui.colClass, 'Total', ui.colPresent, ui.colAbsent, ui.colLate, ui.colHours, ui.colRate]
    const studentRows = studentStats.map(s => [
      s.student_name, s.massar_code, s.group_name,
      s.total, s.present, s.absent, s.late,
      fmtHours(s.absenceMinutes, ui.hours),
      s.rate + '%'
    ])
    const wsStudents = XLSX.utils.aoa_to_sheet([studentHeaders, ...studentRows])
    wsStudents['!cols'] = [
      { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 8 },
      { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 }
    ]
    XLSX.utils.book_append_sheet(wb, wsStudents, lang === 'ar' ? 'الطلاب' : lang === 'en' ? 'Students' : 'Étudiants')

    // Sheet 3 — Group summary
    const groupHeaders = [ui.colGroup, ui.colPresent, ui.colAbsent, ui.colLate, ui.colHours, ui.colRate]
    const groupRows = groupStats.map(g => [
      g.group_name, g.present, g.absent, g.late,
      fmtHours(g.absenceMinutes, ui.hours),
      g.rate + '%'
    ])
    const wsGroups = XLSX.utils.aoa_to_sheet([groupHeaders, ...groupRows])
    wsGroups['!cols'] = [{ wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 10 }]
    XLSX.utils.book_append_sheet(wb, wsGroups, lang === 'ar' ? 'الفصول' : lang === 'en' ? 'Groups' : 'Groupes')

    XLSX.writeFile(wb, `rapport-absences-${dateFrom}-${dateTo}.xlsx`)
  }

  return (
    <div className={`max-w-6xl mx-auto space-y-4 sm:space-y-6 ${isRtl ? 'text-right' : ''}`}>

      {/* Header */}
      <div>
        <h2 className="text-lg sm:text-xl font-semibold text-white">{ui.title}</h2>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{ui.subtitle}</p>
      </div>

      {/* Filters */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-4 sm:px-5 py-4">

        

        <div className={`flex flex-wrap items-end gap-3 sm:gap-4 ${isRtl ? 'flex-row-reverse' : ''}`}>
          <div>
            <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.dateFrom}</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
          </div>
          <div>
            <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.dateTo}</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition" />
          </div>
          <div>
            <label className={`block text-xs font-medium text-slate-400 mb-1.5 ${isRtl ? 'text-right' : ''}`}>{ui.group}</label>
            <select value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}
              className={`bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500 transition ${isRtl ? 'text-right' : ''}`}>
              <option value="">{ui.allGroups}</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.name} — {g.year}</option>)}
            </select>
          </div>
          <div className={`flex gap-1.5 ${isRtl ? 'flex-row-reverse' : ''}`}>
            {[
              { label: lang === 'ar' ? '٧أيام' : lang === 'en' ? '7d' : '7j',  days: 7  },
              { label: lang === 'ar' ? '٣٠يوم' : lang === 'en' ? '30d' : '30j', days: 30 },
              { label: lang === 'ar' ? '٩٠يوم' : lang === 'en' ? '90d' : '90j', days: 90 },
            ].map(({ label, days }) => (
              <button key={label} onClick={() => { const d = new Date(); d.setDate(d.getDate()-days); setDateFrom(localDate(d)); setDateTo(localDate()) }}
                className="text-xs font-medium px-3 py-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 border border-slate-700 transition">
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

     

      {/* Main tabs */}
      <div className={`flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit ${isRtl ? 'flex-row-reverse' : ''}`}>
        {([
          { key: 'charts'  as MainTab, label: ui.tabStats   },
          { key: 'details' as MainTab, label: ui.tabDetails },
        ]).map(({ key, label }) => (
          <button key={key} onClick={() => setMainTab(key)}
            className={`px-4 sm:px-5 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap
              ${mainTab === key ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Stats tab */}
      {mainTab === 'charts' && (
        <div className="space-y-4 sm:space-y-6">
          <ReportCharts
            loading={loading} groupStats={groupStats} reasonData={reasonData}
            barTitle={ui.barTitle} pieTitle={ui.pieTitle}
            noData={ui.noData} noAbsence={ui.noAbsence} rateLabel={ui.colRate}
          />
          <ReportStatsTables
            loading={loading} statTab={statTab} setStatTab={setStatTab}
            groupStats={groupStats} studentStats={studentStats} isRtl={isRtl}
            labels={{ byGroup: ui.byGroup, byStudent: ui.byStudent, colGroup: ui.colGroup,
              colPresent: ui.colPresent, colLate: ui.colLate, colAbsent: ui.colAbsent,
              colHours: ui.colHours, colRate: ui.colRate, colStudent: ui.colStudent,
              colClass: ui.colClass, atRisk: ui.atRisk, records: ui.records,
              hours: ui.hours, noData: ui.noData }}
          />
        </div>
      )}

      {/* Details tab */}
      {mainTab === 'details' && (
        <ReportDetailsTable
          loading={loading} absenceRows={absenceRows}
          filteredAbsences={filteredAbsences} filterType={filterType}
          setFilterType={setFilterType} onExport={handleExportCsv}
          onExportPdf={handleExportPdf}
          isRtl={isRtl} dateLocale={dateLocale}
          labels={{ allFilter: ui.allFilter, absentsFilter: ui.absentsFilter,
            latesFilter: ui.latesFilter, exportCsv: ui.exportCsv,
            exportPdf: ui.exportPdf,
            noRecords: ui.noRecords, adjustFilters: ui.adjustFilters,
            colStudent: ui.colStudent, colClass: ui.colClass, colCourse: ui.colCourse,
            colDate: ui.colDate, colType: ui.colType, colHours: ui.colHours,
            colReason: ui.colReason, colState: ui.colState,
            absentBadge: ui.absentBadge, lateBadge: ui.lateBadge,
            justified: ui.justified, notJustified: ui.notJustified, pending: JT[lang].pending, hours: ui.hours }}
        />
      )}
    </div>
  )
}