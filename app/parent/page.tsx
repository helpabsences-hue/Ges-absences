'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import { LogoIcon } from '@/components/shared/LogoIcon'
import { useSettingsStore } from '@/stores/useSettingsStore'
import ParentPayments from '@/components/payments/ParentPayments'
import ParentHomework from '@/components/schoolwork/ParentHomework'
import ParentGrades from '@/components/schoolwork/ParentGrades'
import { canUseGrades } from '@/lib/schoolwork'
import { JustifyModal, JustificationList } from '@/components/justifications/ParentJustify'
import { type Justification, JUSTIF_COLUMNS, T as JT, statusForDate, statusBadge } from '@/lib/justifications'
import { localDate } from '@/lib/utils'
import ParentTransport from '@/components/transport/ParentTransport'

interface Child {
    id: string
    name: string
    massar_code: string
    group_id: string | null
    school_id: string
    group_name: string
    school_name: string
    grades_on: boolean
}

interface ChildStats {
    name: string
    massar_code: string
    group_name: string
    school_name: string
    total: number
    present: number
    absent: number
    late: number
}

interface AbsenceRecord {
    date: string
    course: string
    start: string
    end: string
    status: string
}

export default function ParentDashboard() {
    const [children,        setChildren]        = useState<Child[]>([])
    const [selectedChild,   setSelectedChild]   = useState<Child | null>(null)
    const [stats,           setStats]           = useState<ChildStats | null>(null)
    const [absences,        setAbsences]        = useState<AbsenceRecord[]>([])
    const [loading,         setLoading]         = useState(true)
    const [error,           setError]           = useState('')
    const [showDropdown,    setShowDropdown]    = useState(false)
    const [showProfile,     setShowProfile]     = useState(false)
    const router        = useRouter()
    const { language }  = useSettingsStore()
    const supabaseRef   = useRef(createClient())
    const parentNameRef = useRef<string>('')
    const parentIdRef   = useRef<string>('')
    const [justifs,     setJustifs]     = useState<Justification[]>([])
    const [justifyDate, setJustifyDate] = useState<string | null>(null)
    const [justifyMsg,  setJustifyMsg]  = useState('')
    const jlang = (language || 'fr') as 'fr' | 'en' | 'ar'
    const jt = JT[jlang]

    const loadJustifs = useCallback(async (student_id: string) => {
        const { data } = await supabaseRef.current.from('absence_justifications')
            .select(JUSTIF_COLUMNS).eq('student_id', student_id)
            .order('date_from', { ascending: false }).limit(50)
        setJustifs((data ?? []) as Justification[])
    }, [])

    const loadAttendance = useCallback(async (student_id: string) => {
        const supabase = supabaseRef.current
        const { data: attendance } = await supabase
            .from('attendance')
            .select(`
                status,
                class_sessions!inner(
                    session_date,
                    teacher_planning!inner(
                        start_time,
                        end_time,
                        courses!inner(name)
                    )
                )
            `)
            .eq('student_id', student_id)
            .order('created_at', { ascending: false })

        const records = (attendance ?? []) as any[]
        const total   = records.length
        const present = records.filter(r => r.status === 'present').length
        const absent  = records.filter(r => r.status === 'absent').length
        const late    = records.filter(r => r.status === 'late').length

        setStats(prev => prev ? { ...prev, total, present, absent, late } : prev)

        const absenceRows = records
            .filter(r => (r.status === 'absent' || r.status === 'late') && r.class_sessions?.session_date)
            .map(r => ({
                date:   r.class_sessions.session_date,
                course: r.class_sessions?.teacher_planning?.courses?.name ?? '—',
                start:  r.class_sessions?.teacher_planning?.start_time?.slice(0, 5) ?? '',
                end:    r.class_sessions?.teacher_planning?.end_time?.slice(0, 5) ?? '',
                status: r.status,
            }))
            .sort((a, b) => b.date.localeCompare(a.date))

        setAbsences(absenceRows)
    }, [])

    const selectChild = useCallback(async (child: Child) => {
        setSelectedChild(child)
        setShowDropdown(false)
        setStats({
            name:        child.name,
            massar_code: child.massar_code,
            group_name:  child.group_name,
            school_name: child.school_name,
            total: 0, present: 0, absent: 0, late: 0,
        })
        await loadAttendance(child.id)
    }, [loadAttendance])

    useEffect(() => {
        const load = async () => {
            const supabase = supabaseRef.current

            const { data: { user } } = await supabase.auth.getUser()
            if (!user) { router.push('/auth/login'); return }

            const { data: profile } = await supabase
                .from('profiles')
                .select('role, name')
                .eq('id', user.id)
                .single()

            if (!profile || profile.role !== 'parent') {
                router.push('/dashboard')
                return
            }

            parentNameRef.current = profile.name
            parentIdRef.current   = user.id

            // Fetch ALL children with this parent email
            const { data: studentsData } = await supabase
                .from('students')
                .select('id, name, massar_code, group_id, school_id, groups(name), schools(name, plan, status)')
                .eq('parent_email', user.email)

            if (!studentsData || studentsData.length === 0) {
                setError('Aucun étudiant associé à ce compte parent.')
                setLoading(false)
                return
            }

            const childList: Child[] = studentsData.map((s: any) => ({
                id:          s.id,
                name:        s.name,
                massar_code: s.massar_code,
                group_id:    s.group_id ?? null,
                school_id:   s.school_id,
                group_name:  s.groups?.name ?? '—',
                school_name: s.schools?.name ?? '—',
                grades_on:   canUseGrades(s.schools),
            }))

            setChildren(childList)

            // Auto-select first child
            const first = childList[0]
            setSelectedChild(first)
            setStats({
                name:        first.name,
                massar_code: first.massar_code,
                group_name:  first.group_name,
                school_name: first.school_name,
                total: 0, present: 0, absent: 0, late: 0,
            })
            await loadAttendance(first.id)
            setLoading(false)
        }
        load()
    }, [loadAttendance, router])

    useEffect(() => { if (selectedChild) loadJustifs(selectedChild.id) }, [selectedChild, loadJustifs])

    // Realtime refresh for selected child
    useEffect(() => {
        if (!selectedChild) return
        const supabase = supabaseRef.current

        const channel = supabase
            .channel('parent-attendance-' + selectedChild.id)
            .on('broadcast', { event: 'attendance-saved' }, () => {
                loadAttendance(selectedChild.id)
            })
            .on('postgres_changes',
                { event: '*', schema: 'public', table: 'attendance' },
                () => { loadAttendance(selectedChild.id) }
            )
            .subscribe()

        const interval = setInterval(() => {
            loadAttendance(selectedChild.id)
        }, 15000)

        return () => {
            supabase.removeChannel(channel)
            clearInterval(interval)
        }
    }, [selectedChild, loadAttendance])

    const handleLogout = async () => {
        await supabaseRef.current.auth.signOut()
        router.push('/auth/login')
    }

    if (loading) return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        </div>
    )

    if (error) return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center">
            <div className="text-center space-y-4">
                <p className="text-red-400">{error}</p>
                <button onClick={handleLogout} className="text-slate-400 hover:text-white text-sm">
                    Se déconnecter
                </button>
            </div>
        </div>
    )

    const rate = stats && stats.total > 0
        ? Math.round(stats.present / stats.total * 100)
        : 0

    return (
        <div className="min-h-screen bg-slate-950 text-white">

            {/* Header */}
            <div className="bg-slate-900/80 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3 sticky top-0 z-10">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <LogoIcon />
                        <div>
                            <span className="font-bold text-white text-sm sm:text-base">
                                Attend<span className="text-blue-400">efy</span>
                            </span>
                            <span className="text-slate-500 text-xs sm:text-sm font-normal ml-2">— {stats?.school_name}</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="text-right hidden sm:block">
                            <p className="text-sm font-medium text-white leading-tight">{parentNameRef.current}</p>
                            <span className="text-xs text-blue-400 font-medium">Parent</span>
                        </div>
                        <div className="relative">
                            <button
                                onClick={() => setShowProfile(v => !v)}
                                className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center shrink-0 focus:outline-none">
                                <span className="text-sm font-bold text-blue-400">
                                    {(parentNameRef.current || '?').charAt(0).toUpperCase()}
                                </span>
                            </button>
                            {showProfile && (
                                <div className="absolute right-0 top-10 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 shadow-xl z-50 min-w-[160px] sm:hidden">
                                    <p className="text-sm font-semibold text-white">{parentNameRef.current}</p>
                                    <p className="text-xs text-blue-400 font-medium mt-0.5">Parent</p>
                                </div>
                            )}
                        </div>
                        <button onClick={handleLogout}
                            className="ml-1 p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-all"
                            title="Déconnecter">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                    d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>

            <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">

                {/* Child selector — only shown if 2+ children */}
                {children.length > 1 && (
                    <div className="relative">
                        <button
                            onClick={() => setShowDropdown(v => !v)}
                            className="w-full flex items-center justify-between bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-left hover:border-blue-500/50 transition">
                            <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center">
                                    <span className="text-sm font-bold text-blue-400">
                                        {selectedChild?.name.charAt(0).toUpperCase()}
                                    </span>
                                </div>
                                <div>
                                    <p className="text-sm font-semibold text-white">{selectedChild?.name}</p>
                                    <p className="text-xs text-slate-500">{selectedChild?.group_name}</p>
                                </div>
                            </div>
                            <svg className={`w-4 h-4 text-slate-400 transition-transform ${showDropdown ? 'rotate-180' : ''}`}
                                fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
                            </svg>
                        </button>

                        {showDropdown && (
                            <div className="absolute top-full left-0 right-0 mt-1 bg-slate-800 border border-slate-700 rounded-xl shadow-xl z-20 overflow-hidden">
                                {children.map(child => (
                                    <button
                                        key={child.id}
                                        onClick={() => selectChild(child)}
                                        className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-700 transition
                                            ${selectedChild?.id === child.id ? 'bg-blue-600/20 border-l-2 border-blue-500' : ''}`}>
                                        <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center shrink-0">
                                            <span className="text-sm font-bold text-blue-400">
                                                {child.name.charAt(0).toUpperCase()}
                                            </span>
                                        </div>
                                        <div>
                                            <p className="text-sm font-medium text-white">{child.name}</p>
                                            <p className="text-xs text-slate-500">{child.group_name} · {child.massar_code}</p>
                                        </div>
                                        {selectedChild?.id === child.id && (
                                            <svg className="w-4 h-4 text-blue-400 ml-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/>
                                            </svg>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* Child info card */}
                <div className="bg-gradient-to-br from-blue-600 to-blue-800 rounded-2xl p-5">
                    <p className="text-blue-200 text-xs font-medium mb-1">Votre enfant</p>
                    <h2 className="text-xl font-bold text-white">{stats?.name}</h2>
                    <div className="flex flex-wrap gap-3 mt-3">
                        <span className="bg-white/10 text-white text-xs px-2.5 py-1 rounded-lg">{stats?.group_name}</span>
                        <span className="bg-white/10 text-white text-xs px-2.5 py-1 rounded-lg">{stats?.massar_code}</span>
                        <span className="bg-white/10 text-white text-xs px-2.5 py-1 rounded-lg">{stats?.school_name}</span>
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-2 gap-3">
                    {[
                        { label: 'Taux de présence', value: rate + '%',    color: rate >= 80 ? 'text-green-400' : rate >= 60 ? 'text-amber-400' : 'text-red-400', bg: 'bg-slate-900' },
                        { label: 'Total séances',    value: stats?.total,  color: 'text-white',     bg: 'bg-slate-900'     },
                        { label: 'Absences',         value: stats?.absent, color: 'text-red-400',   bg: 'bg-red-500/10'   },
                        { label: 'Retards',          value: stats?.late,   color: 'text-amber-400', bg: 'bg-amber-500/10' },
                    ].map(s => (
                        <div key={s.label} className={`${s.bg} border border-slate-800 rounded-2xl p-4`}>
                            <p className="text-xs text-slate-500 mb-1">{s.label}</p>
                            <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                        </div>
                    ))}
                </div>

                {/* Absence history */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-800">
                        <h3 className="font-semibold text-white text-sm">Historique des absences et retards</h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            {absences.length} enregistrement{absences.length !== 1 ? 's' : ''}
                        </p>
                        <button onClick={() => { setJustifyMsg(''); setJustifyDate(localDate()) }}
                            className="mt-3 w-full text-sm font-semibold text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-xl py-2 transition">
                            + {jt.report}
                        </button>
                        {justifyMsg && <p className="mt-2 text-xs text-green-400">{justifyMsg}</p>}
                    </div>

                    {absences.length === 0 ? (
                        <div className="px-5 py-10 text-center">
                            <p className="text-4xl mb-2">✅</p>
                            <p className="text-slate-400 text-sm">Aucune absence enregistrée</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-800">
                            {absences.map((a, i) => (
                                <div key={i} className="px-5 py-3 flex items-center justify-between">
                                    <div>
                                        <p className="text-sm font-medium text-white">{a.course}</p>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            {new Date(a.date + 'T00:00:00').toLocaleDateString('fr-FR', {
                                                weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
                                            })} · {a.start}–{a.end}
                                        </p>
                                    </div>
                                    <div className="flex flex-col items-end gap-1 shrink-0">
                                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                                            a.status === 'absent'
                                                ? 'bg-red-500/15 text-red-400'
                                                : 'bg-amber-500/15 text-amber-400'
                                        }`}>
                                            {a.status === 'absent' ? 'Absent' : 'Retard'}
                                        </span>
                                        {(() => {
                                            const js = statusForDate(a.date, justifs)
                                            return js && js !== 'rejected'
                                                ? <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${statusBadge(js)}`}>{jt[js]}</span>
                                                : <button onClick={() => { setJustifyMsg(''); setJustifyDate(a.date) }}
                                                    className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 underline">
                                                    {js === 'rejected' ? `${jt.rejected} · ` : ''}{jt.justify}
                                                  </button>
                                        })()}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {selectedChild && (
                    <JustificationList items={justifs} parentId={parentIdRef.current} lang={jlang}
                        onChanged={() => loadJustifs(selectedChild.id)} />
                )}

                {selectedChild && justifyDate && (
                    <JustifyModal studentId={selectedChild.id} schoolId={selectedChild.school_id}
                        parentId={parentIdRef.current} date={justifyDate} lang={jlang}
                        onClose={() => setJustifyDate(null)}
                        onSent={() => { setJustifyDate(null); setJustifyMsg(jt.sentOk); loadJustifs(selectedChild.id) }} />
                )}

                {/* School transport (only if the child rides a circuit) */}
                {selectedChild && (
                    <ParentTransport key={'tr-' + selectedChild.id} studentId={selectedChild.id} schoolId={selectedChild.school_id}
                        parentId={parentIdRef.current} childName={selectedChild.name}
                        lang={(language || 'fr') as 'fr' | 'en' | 'ar'} />
                )}

                {/* Homework (all plans) */}
                {selectedChild && (
                    <ParentHomework key={'hw-' + selectedChild.id} groupId={selectedChild.group_id}
                        lang={(language || 'fr') as 'fr' | 'en' | 'ar'} />
                )}

                {/* Test grades (Growth / Premium, and during the trial) */}
                {selectedChild?.grades_on && (
                    <ParentGrades key={'gr-' + selectedChild.id} studentId={selectedChild.id}
                        lang={(language || 'fr') as 'fr' | 'en' | 'ar'} />
                )}

                {/* Payments */}
                {selectedChild && (
                    <ParentPayments
                        key={selectedChild.id}
                        studentId={selectedChild.id}
                        studentName={selectedChild.name}
                        massarCode={selectedChild.massar_code}
                        groupName={selectedChild.group_name}
                        schoolName={selectedChild.school_name}
                        lang={(language || 'fr') as 'fr' | 'en' | 'ar'}
                    />
                )}

                <p className="text-center text-xs text-slate-600 pb-4">
                    Attendefy · {stats?.school_name}
                </p>
            </div>
        </div>
    )
}