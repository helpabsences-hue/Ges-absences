// // src/stores/useAttendanceStore.ts
// import { create } from 'zustand'
// import { createClient } from '@/lib/supabase/client'
// import { useAuthStore } from './useAuthStore'
// import type {
//   TeacherPlanningFull,
//   ClassSession,
//   Student,
//   AttendanceStatus,
//   Day,
// } from '@/types'

// // Per-student record held in the modal
// export interface AttendanceEntry {
//   student_id: string
//   status:     AttendanceStatus
//   reason:     string
// }

// interface AttendanceState {
//   // Schedule
//   todaySlots:    TeacherPlanningFull[]
//   allSlots:      TeacherPlanningFull[]
//   scheduleLoading: boolean

//   // Active session
//   activeSession:   ClassSession | null
//   activePlanning:  TeacherPlanningFull | null
//   students:        Student[]
//   records:         Record<string, AttendanceEntry>  // keyed by student_id
//   sessionLoading:  boolean
//   saving:          boolean
//   saved:           boolean

//   // Actions
//   fetchSchedule:        () => Promise<void>
//   subscribeToSchedule:  (uid: string) => () => void
//   startSession:    (slot: TeacherPlanningFull) => Promise<void>
//   setStatus:       (studentId: string, status: AttendanceStatus) => void
//   setReason:       (studentId: string, reason: string) => void
//   setAllPresent:   () => void
//   setAllAbsent:    () => void
//   saveAttendance:  () => Promise<void>
//   closeSession:    () => void
// }

// const TODAY_NAME = (): Day => {
//   const names: Day[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as any
//   return names[new Date().getDay()] as Day
// }

// const TODAY_DATE = () => new Date().toISOString().split('T')[0]

// export const useAttendanceStore = create<AttendanceState>((set, get) => ({
//   todaySlots:      [],
//   allSlots:        [],
//   scheduleLoading: false,

//   activeSession:   null,
//   activePlanning:  null,
//   students:        [],
//   records:         {},
//   sessionLoading:  false,
//   saving:          false,
//   saved:           false,

//   // ── Load teacher's full schedule ───────────────────────
//   subscribeToSchedule: (uid: string) => {
//     const supabase = createClient()
//     const channel = supabase
//       .channel('teacher_planning_' + uid)
//       .on('postgres_changes', {
//         event:  '*',
//         schema: 'public',
//         table:  'teacher_planning',
//         filter: 'teacher_id=eq.' + uid,
//       }, () => {
//         get().fetchSchedule()
//       })
//       .subscribe()
//     return () => { supabase.removeChannel(channel) }
//   },

//   fetchSchedule: async () => {
//     set({ scheduleLoading: true })
//     const supabase = createClient()
//     const uid = useAuthStore.getState().profile?.id
//     if (!uid) { set({ scheduleLoading: false }); return }

//     const { data, error } = await supabase
//       .from('teacher_planning')
//       .select(`
//         *,
//         profiles ( id, name, email ),
//         groups   ( id, name, year ),
//         courses  ( id, name )
//       `)
//       .eq('teacher_id', uid)
//       .order('day')
//       .order('start_time')

//     if (error || !data) { set({ scheduleLoading: false }); return }

//     const all   = data as TeacherPlanningFull[]
//     const today = all.filter((s) => s.day === TODAY_NAME())

//     set({ allSlots: all, todaySlots: today, scheduleLoading: false })
//   },

//   // ── Start (or resume) a class session ─────────────────
//   startSession: async (slot) => {
//     set({ sessionLoading: true, saved: false })
//     const supabase = createClient()
//     const date = TODAY_DATE()

//     // 1. Upsert session row — if exists, fetch it
//     await supabase
//       .from('class_sessions')
//       .upsert(
//         { planning_id: slot.id, session_date: date },
//         { onConflict: 'planning_id,session_date', ignoreDuplicates: true }
//       )

//     // Always fetch the session after upsert to get the correct id
//     const { data: sessionData, error: sessionError } = await supabase
//       .from('class_sessions')
//       .select()
//       .eq('planning_id', slot.id)
//       .eq('session_date', date)
//       .single()

//     if (sessionError || !sessionData) {
//       set({ sessionLoading: false })
//       return
//     }

//     // 2. Load students in this group
//     const { data: students } = await supabase
//       .from('students')
//       .select('id, name, massar_code, group_id, school_id')
//       .eq('group_id', slot.group_id)
//       .order('name')

//     const studs = (students ?? []) as Student[]

//     // 3. Load any existing attendance for this session
//     const { data: existing } = await supabase
//       .from('attendance')
//       .select('student_id, status, reason')
//       .eq('session_id', sessionData.id)

//     // Build records map — default to 'present' for new sessions
//     const existingMap: Record<string, AttendanceEntry> = {}
//     ;(existing ?? []).forEach((a: any) => {
//       existingMap[a.student_id] = {
//         student_id: a.student_id,
//         status:     a.status,
//         reason:     a.reason ?? '',
//       }
//     })

//     const records: Record<string, AttendanceEntry> = {}
//     studs.forEach((s) => {
//       records[s.id] = existingMap[s.id] ?? {
//         student_id: s.id,
//         status:     'present',
//         reason:     '',
//       }
//     })

//     set({
//       activeSession:  sessionData as ClassSession,
//       activePlanning: slot,
//       students:       studs,
//       records,
//       sessionLoading: false,
//     })
//   },

//   // ── Per-student mutations ──────────────────────────────
//   setStatus: (studentId, status) =>
//     set((s) => ({
//       saved: false,
//       records: {
//         ...s.records,
//         [studentId]: { ...s.records[studentId], status },
//       },
//     })),

//   setReason: (studentId, reason) =>
//     set((s) => ({
//       records: {
//         ...s.records,
//         [studentId]: { ...s.records[studentId], reason },
//       },
//     })),

//   setAllPresent: () =>
//     set((s) => {
//       const records = { ...s.records }
//       Object.keys(records).forEach((id) => {
//         records[id] = { ...records[id], status: 'present', reason: '' }
//       })
//       return { records, saved: false }
//     }),

//   setAllAbsent: () =>
//     set((s) => {
//       const records = { ...s.records }
//       Object.keys(records).forEach((id) => {
//         records[id] = { ...records[id], status: 'absent', reason: '' }
//       })
//       return { records, saved: false }
//     }),

//   // ── Save all records to Supabase ──────────────────────
//   saveAttendance: async () => {
//     const { activeSession, records } = get()
//     if (!activeSession) return

//     set({ saving: true })
//     const supabase = createClient()

//     const rows = Object.values(records).map((r) => ({
//       session_id: activeSession.id,
//       student_id: r.student_id,
//       status:     r.status,
//       reason:     r.reason || null,
//     }))

//     // Delete all existing records for this session then reinsert
//     // This guarantees modifications are saved correctly
//     await supabase.from('attendance').delete().eq('session_id', activeSession.id)
//     const { error } = await supabase.from('attendance').insert(rows)

//     if (error) console.error('Save error:', error.message)

//     // Broadcast to admin dashboard so it refreshes instantly
//     if (!error) {
//       await supabase.channel('attendance-saved').send({
//         type:    'broadcast',
//         event:   'attendance-saved',
//         payload: { session_id: activeSession.id },
//       })
//     }

//     // Auto-refresh schedule so session status updates immediately
//     if (!error) {
//       setTimeout(() => get().fetchSchedule(), 400)

//       // Trigger absence alert check
//       const profile = (await import('@/stores/useAuthStore')).useAuthStore.getState().profile
//       if (profile?.school_id) {
//         fetch('/api/check-alerts', {
//           method:  'POST',
//           headers: { 'Content-Type': 'application/json' },
//           body:    JSON.stringify({ school_id: profile.school_id }),
//         }).catch(err => console.error('Alert check error:', err))
//       }
//     }

//     set({ saving: false, saved: !error })
//   },

//   // ── Close modal ───────────────────────────────────────
//   closeSession: () =>
//     set({
//       activeSession:  null,
//       activePlanning: null,
//       students:       [],
//       records:        {},
//       saved:          false,
//     }),
// }))

// src/stores/useAttendanceStore.ts
import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from './useAuthStore'
import { localDate } from '@/lib/utils'
import type {
  TeacherPlanningFull,
  ClassSession,
  Student,
  AttendanceStatus,
  Day,
} from '@/types'

// Per-student record held in the modal
export interface AttendanceEntry {
  student_id:   string
  status:       AttendanceStatus
  reason:       string
  arrival_time: string  // HH:MM — only for late students
}

interface AttendanceState {
  // Schedule
  todaySlots:    TeacherPlanningFull[]
  allSlots:      TeacherPlanningFull[]
  scheduleLoading: boolean

  // Active session
  activeSession:   ClassSession | null
  activePlanning:  TeacherPlanningFull | null
  students:        Student[]
  records:         Record<string, AttendanceEntry>  // keyed by student_id
  sessionLoading:  boolean
  saving:          boolean
  saved:           boolean

  // Actions
  fetchSchedule:        () => Promise<void>
  subscribeToSchedule:  (uid: string) => () => void
  startSession:    (slot: TeacherPlanningFull) => Promise<void>
  setStatus:       (studentId: string, status: AttendanceStatus) => void
  setReason:       (studentId: string, reason: string) => void
  setArrivalTime:  (studentId: string, time: string) => void
  setAllPresent:   () => void
  setAllAbsent:    () => void
  saveAttendance:  () => Promise<void>
  closeSession:    () => void
}

const TODAY_NAME = (): Day => {
  const names: Day[] = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as any
  return names[new Date().getDay()] as Day
}

const TODAY_DATE = () => localDate()

export const useAttendanceStore = create<AttendanceState>((set, get) => ({
  todaySlots:      [],
  allSlots:        [],
  scheduleLoading: false,

  activeSession:   null,
  activePlanning:  null,
  students:        [],
  records:         {},
  sessionLoading:  false,
  saving:          false,
  saved:           false,

  // ── Load teacher's full schedule ───────────────────────
  subscribeToSchedule: (uid: string) => {
    const supabase = createClient()
    const channel = supabase
      .channel('teacher_planning_' + uid)
      .on('postgres_changes', {
        event:  '*',
        schema: 'public',
        table:  'teacher_planning',
        filter: 'teacher_id=eq.' + uid,
      }, () => {
        get().fetchSchedule()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  },

  fetchSchedule: async () => {
    set({ scheduleLoading: true })
    const supabase = createClient()
    const uid = useAuthStore.getState().profile?.id
    if (!uid) { set({ scheduleLoading: false }); return }

    const { data, error } = await supabase
      .from('teacher_planning')
      .select(`
        *,
        profiles ( id, name, email ),
        groups   ( id, name, year ),
        courses  ( id, name ),
        rooms    ( id, name )
      `)
      .eq('teacher_id', uid)
      .is('archived_at', null)
      .order('day')
      .order('start_time')

    if (error || !data) { set({ scheduleLoading: false }); return }

    const all   = data as TeacherPlanningFull[]
    const today = all.filter((s) => s.day === TODAY_NAME())

    set({ allSlots: all, todaySlots: today, scheduleLoading: false })
  },

  // ── Start (or resume) a class session ─────────────────
  startSession: async (slot) => {
    set({ sessionLoading: true, saved: false })
    const supabase = createClient()
    const date = TODAY_DATE()

    // 1. Upsert session row — if exists, fetch it
    await supabase
      .from('class_sessions')
      .upsert(
        { planning_id: slot.id, session_date: date },
        { onConflict: 'planning_id,session_date', ignoreDuplicates: true }
      )

    // Always fetch the session after upsert to get the correct id
    const { data: sessionData, error: sessionError } = await supabase
      .from('class_sessions')
      .select()
      .eq('planning_id', slot.id)
      .eq('session_date', date)
      .single()

    if (sessionError || !sessionData) {
      set({ sessionLoading: false })
      return
    }

    // 2. Load students in this group
    const { data: students } = await supabase
      .from('students')
      .select('id, name, massar_code, group_id, school_id')
      .eq('group_id', slot.group_id)
      .is('archived_at', null)
      .order('name')

    const studs = (students ?? []) as Student[]

    // 3. Load any existing attendance for this session
    const { data: existing } = await supabase
      .from('attendance')
      .select('student_id, status, reason, arrival_time')
      .eq('session_id', sessionData.id)

    const existingMap: Record<string, AttendanceEntry> = {}
    ;(existing ?? []).forEach((a: any) => {
      existingMap[a.student_id] = {
        student_id:   a.student_id,
        status:       a.status,
        reason:       a.reason ?? '',
        arrival_time: a.arrival_time ?? '',
      }
    })

    const records: Record<string, AttendanceEntry> = {}
    studs.forEach((s) => {
      records[s.id] = existingMap[s.id] ?? {
        student_id:   s.id,
        status:       'present',
        reason:       '',
        arrival_time: '',
      }
    })

    set({
      activeSession:  sessionData as ClassSession,
      activePlanning: slot,
      students:       studs,
      records,
      sessionLoading: false,
    })
  },

  // ── Per-student mutations ──────────────────────────────
  setStatus: (studentId, status) =>
    set((s) => ({
      saved: false,
      records: {
        ...s.records,
        [studentId]: { ...s.records[studentId], status },
      },
    })),

  setReason: (studentId, reason) =>
    set((s) => ({
      records: {
        ...s.records,
        [studentId]: { ...s.records[studentId], reason },
      },
    })),

  setArrivalTime: (studentId, time) =>
    set((s) => ({
      records: {
        ...s.records,
        [studentId]: { ...s.records[studentId], arrival_time: time },
      },
    })),

  setAllPresent: () =>
    set((s) => {
      const records = { ...s.records }
      Object.keys(records).forEach((id) => {
        records[id] = { ...records[id], status: 'present', reason: '' }
      })
      return { records, saved: false }
    }),

  setAllAbsent: () =>
    set((s) => {
      const records = { ...s.records }
      Object.keys(records).forEach((id) => {
        records[id] = { ...records[id], status: 'absent', reason: '' }
      })
      return { records, saved: false }
    }),

  // ── Save all records to Supabase ──────────────────────
  saveAttendance: async () => {
    const { activeSession, records } = get()
    if (!activeSession) return

    set({ saving: true })
    const supabase = createClient()

    const rows = Object.values(records).map((r) => ({
      session_id:   activeSession.id,
      student_id:   r.student_id,
      status:       r.status,
      reason:       r.reason || null,
      arrival_time: r.status === 'late' && r.arrival_time ? r.arrival_time : null,
    }))

    // Upsert (one row per student per session). The old "delete all then insert"
    // lost the whole session's attendance whenever the insert failed.
    let { error } = await supabase
      .from('attendance')
      .upsert(rows, { onConflict: 'session_id,student_id' })

    // Fallback for databases without a UNIQUE (session_id, student_id) constraint
    // or without an UPDATE policy on attendance: previous behaviour.
    if (error) {
      console.warn('Attendance upsert failed, using delete + insert:', error.message)
      await supabase.from('attendance').delete().eq('session_id', activeSession.id)
      ;({ error } = await supabase.from('attendance').insert(rows))
    }

    if (error) console.error('Save error:', error.message)

    // Broadcast to admin dashboard so it refreshes instantly
    if (!error) {
      await supabase.channel('attendance-saved').send({
        type:    'broadcast',
        event:   'attendance-saved',
        payload: { session_id: activeSession.id },
      })
    }

    // Auto-refresh schedule so session status updates immediately
    if (!error) {
      setTimeout(() => get().fetchSchedule(), 400)

      // Trigger absence alert check
      const profile = (await import('@/stores/useAuthStore')).useAuthStore.getState().profile
      if (profile?.school_id) {
        fetch('/api/check-alerts', {
          method:  'POST',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ school_id: profile.school_id }),
        }).catch(err => console.error('Alert check error:', err))
      }
    }

    set({ saving: false, saved: !error })
  },

  // ── Close modal ───────────────────────────────────────
  closeSession: () =>
    set({
      activeSession:  null,
      activePlanning: null,
      students:       [],
      records:        {},
      saved:          false,
    }),
}))