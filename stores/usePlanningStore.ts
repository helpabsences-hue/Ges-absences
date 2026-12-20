// // src/stores/usePlanningStore.ts
// import { create } from 'zustand'
// import { createClient } from '@/lib/supabase/client'
// import { useAuthStore } from './useAuthStore'
// import type { TeacherPlanningFull, Profile, Group, Course, AddPlanningPayload } from '@/types'

// interface PlanningState {
//   slots:        TeacherPlanningFull[]
//   teachers:     Pick<Profile, 'id' | 'name' | 'email'>[]
//   groups:       Pick<Group,   'id' | 'name' | 'year'>[]
//   courses:      Pick<Course,  'id' | 'name'>[]
//   loading:      boolean
//   error:        string | null

//   fetchSlots:    () => Promise<void>
//   fetchDropdowns: () => Promise<void>   // teachers + groups + courses in one call
//   addSlot:       (data: AddPlanningPayload) => Promise<string | null>
//   updateSlot:    (id: string, data: AddPlanningPayload) => Promise<boolean>
//   deleteSlot:    (id: string) => Promise<void>
// }

// export const usePlanningStore = create<PlanningState>((set, get) => ({
//   slots:    [],
//   teachers: [],
//   groups:   [],
//   courses:  [],
//   loading:  false,
//   error:    null,

//   // ── Fetch planning slots (with all joins) ──────────────
//   fetchSlots: async () => {
//     set({ loading: true, error: null })
//     const supabase = createClient()

//     const { data, error } = await supabase
//       .from('teacher_planning')
//       .select(`
//         *,
//         profiles ( id, name, email ),
//         groups   ( id, name, year ),
//         courses  ( id, name )
//       `)
//       .order('day')
//       .order('start_time')

//     if (error) {
//       set({ error: error.message, loading: false })
//       return
//     }

//     set({ slots: data as TeacherPlanningFull[], loading: false })
//   },

//   // ── Fetch dropdown options for the form ───────────────
//   fetchDropdowns: async () => {
//     const supabase = createClient()

//     const [
//       { data: teachers },
//       { data: groups },
//       { data: courses },
//     ] = await Promise.all([
//       supabase
//         .from('profiles')
//         .select('id, name, email')
//         .eq('role', 'teacher')
//         .order('name'),
//       supabase
//         .from('groups')
//         .select('id, name, year')
//         .order('year')
//         .order('name'),
//       supabase
//         .from('courses')
//         .select('id, name')
//         .order('name'),
//     ])

//     set({
//       teachers: teachers ?? [],
//       groups:   groups   ?? [],
//       courses:  courses  ?? [],
//     })
//   },

//   // ── Add slot ──────────────────────────────────────────
//   addSlot: async (data) => {
//     const school_id = useAuthStore.getState().profile?.school_id
//     if (!school_id) return null

//     // Validate no overlap for same teacher + day + time range
//     const existing = get().slots.filter(
//       (s) =>
//         s.teacher_id === data.teacher_id &&
//         s.day        === data.day
//     )

//     const newStart = data.start_time
//     const newEnd   = data.end_time

//     const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
//     const ns = toMin(newStart), ne = toMin(newEnd)
//     const hasOverlap = existing.some((s) => {
//       // Skip if editing same slot
//       const ss = toMin(s.start_time.slice(0,5)), se = toMin(s.end_time.slice(0,5))
//       // True overlap: strictly inside — touching is NOT overlap
//       return ns < se && ne > ss
//     })

//     if (hasOverlap) {
//       set({ error: 'This teacher already has a class during that time slot.' })
//       return null
//     }

//     set({ error: null })
//     const supabase = createClient()

//     const { data: inserted, error } = await supabase
//       .from('teacher_planning')
//       .insert({
//         teacher_id:   data.teacher_id,
//         group_id:     data.group_id,
//         course_id:    data.course_id,
//         day:          data.day,
//         start_time:   data.start_time,
//         end_time:     data.end_time,
//         session_date: data.session_date || null,  // null = weekly recurring
//         school_id,
//       })
//       .select()
//       .single()

//     if (error) {
//       set({ error: error.message })
//       return null
//     }

//     await get().fetchSlots()
//     return inserted.id
//   },

//   // ── Update slot ──────────────────────────────────────
//   updateSlot: async (id, data) => {
//     const supabase = createClient()
//     const { error } = await supabase
//       .from('teacher_planning')
//       .update({
//         teacher_id:   data.teacher_id,
//         group_id:     data.group_id,
//         course_id:    data.course_id,
//         day:          data.day,
//         start_time:   data.start_time,
//         end_time:     data.end_time,
//         session_date: data.session_date || null,
//       })
//       .eq('id', id)

//     if (error) { set({ error: error.message }); return false }
//     await get().fetchSlots()
//     return true
//   },

//   // ── Delete slot ───────────────────────────────────────
//   deleteSlot: async (id) => {
//     const supabase = createClient()
//     const { error } = await supabase
//       .from('teacher_planning')
//       .delete()
//       .eq('id', id)

//     if (error) { set({ error: error.message }); return }
//     set((s) => ({ slots: s.slots.filter((sl) => sl.id !== id) }))
//   },
// }))


// src/stores/usePlanningStore.ts
import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from './useAuthStore'
import type { TeacherPlanningFull, Profile, Group, Course, Room, AddPlanningPayload } from '@/types'

// A slot is never deleted: its class sessions (and their attendance) point to it.
// "Remove" archives it; editing a slot that already has sessions archives the old version
// and creates a new one, so past sessions keep their real teacher, time and room.

export interface Conflict { kind: 'teacher' | 'room' | 'group'; slot: TeacherPlanningFull }

const toMin = (t: string) => { const [h, m] = t.slice(0, 5).split(':').map(Number); return h * 60 + m }

export function findConflicts(slots: TeacherPlanningFull[], data: AddPlanningPayload, ignoreId?: string): Conflict[] {
  const ns = toMin(data.start_time), ne = toMin(data.end_time)
  const out: Conflict[] = []
  for (const s of slots) {
    if (s.id === ignoreId || s.day !== data.day) continue
    // one-off slots only clash with weekly slots or with the same date
    if (data.session_date && s.session_date && s.session_date !== data.session_date) continue
    const ss = toMin(s.start_time), se = toMin(s.end_time)
    if (!(ns < se && ne > ss)) continue          // touching is not overlapping
    if (s.teacher_id === data.teacher_id)                     out.push({ kind: 'teacher', slot: s })
    if (data.room_id && s.room_id === data.room_id)           out.push({ kind: 'room', slot: s })
    if (s.group_id === data.group_id)                         out.push({ kind: 'group', slot: s })
  }
  return out
}

interface PlanningState {
  slots:        TeacherPlanningFull[]
  teachers:     Pick<Profile, 'id' | 'name' | 'email'>[]
  groups:       Pick<Group,   'id' | 'name' | 'year'>[]
  courses:      Pick<Course,  'id' | 'name'>[]
  rooms:        Room[]
  loading:      boolean
  error:        string | null
  conflicts:    Conflict[]

  fetchSlots:     () => Promise<void>
  fetchDropdowns: () => Promise<void>   // teachers + groups + courses + rooms
  addSlot:        (data: AddPlanningPayload) => Promise<string | null>
  updateSlot:     (id: string, data: AddPlanningPayload) => Promise<boolean>
  deleteSlot:     (id: string) => Promise<void>        // archives
  addRoom:        (name: string, capacity?: number | null) => Promise<Room | null>
  renameRoom:     (id: string, name: string, capacity?: number | null) => Promise<boolean>
  archiveRoom:    (id: string) => Promise<boolean>
}

const SLOT_SELECT = `*, profiles ( id, name, email ), groups ( id, name, year ), courses ( id, name ), rooms ( id, name )`

export const usePlanningStore = create<PlanningState>((set, get) => ({
  slots:    [],
  teachers: [],
  groups:   [],
  courses:  [],
  rooms:    [],
  loading:  false,
  error:    null,
  conflicts: [],

  fetchSlots: async () => {
    set({ loading: true, error: null })
    const school_id = useAuthStore.getState().profile?.school_id
    if (!school_id) { set({ loading: false }); return }
    const { data, error } = await createClient()
      .from('teacher_planning')
      .select(SLOT_SELECT)
      .eq('school_id', school_id)
      .is('archived_at', null)
      .order('day')
      .order('start_time')
    if (error) { set({ error: error.message, loading: false }); return }
    set({ slots: data as TeacherPlanningFull[], loading: false })
  },

  fetchDropdowns: async () => {
    const supabase  = createClient()
    const school_id = useAuthStore.getState().profile?.school_id
    if (!school_id) return
    const [{ data: teachers }, { data: groups }, { data: courses }, { data: rooms }] = await Promise.all([
      supabase.from('profiles').select('id, name, email').eq('role', 'teacher').eq('school_id', school_id)
        .is('archived_at', null).order('name'),
      supabase.from('groups').select('id, name, year').eq('school_id', school_id).order('year').order('name'),
      supabase.from('courses').select('id, name').eq('school_id', school_id).order('name'),
      supabase.from('rooms').select('id, school_id, name, capacity, archived_at').eq('school_id', school_id)
        .is('archived_at', null).order('name'),
    ])
    set({ teachers: teachers ?? [], groups: groups ?? [], courses: courses ?? [], rooms: (rooms ?? []) as Room[] })
  },

  addSlot: async (data) => {
    const school_id = useAuthStore.getState().profile?.school_id
    if (!school_id) return null
    const conflicts = findConflicts(get().slots, data)
    if (conflicts.length) { set({ conflicts, error: 'conflict' }); return null }
    set({ error: null, conflicts: [] })
    const { data: inserted, error } = await createClient()
      .from('teacher_planning')
      .insert({
        teacher_id: data.teacher_id, group_id: data.group_id, course_id: data.course_id,
        day: data.day, start_time: data.start_time, end_time: data.end_time,
        session_date: data.session_date || null, room_id: data.room_id || null, school_id,
      })
      .select().single()
    if (error) { set({ error: error.message }); return null }
    await get().fetchSlots()
    return inserted.id
  },

  updateSlot: async (id, data) => {
    const conflicts = findConflicts(get().slots, data, id)
    if (conflicts.length) { set({ conflicts, error: 'conflict' }); return false }
    set({ error: null, conflicts: [] })
    const supabase = createClient()
    const values = {
      teacher_id: data.teacher_id, group_id: data.group_id, course_id: data.course_id,
      day: data.day, start_time: data.start_time, end_time: data.end_time,
      session_date: data.session_date || null, room_id: data.room_id || null,
    }
    // Does this slot already have sessions (attendance history)?
    const { count } = await supabase.from('class_sessions')
      .select('id', { count: 'exact', head: true }).eq('planning_id', id)
    if ((count ?? 0) > 0) {
      // keep the old version for history, start a new one
      const school_id = useAuthStore.getState().profile?.school_id
      const { error: insErr } = await supabase.from('teacher_planning').insert({ ...values, school_id })
      if (insErr) { set({ error: insErr.message }); return false }
      const { error: arcErr } = await supabase.from('teacher_planning')
        .update({ archived_at: new Date().toISOString() }).eq('id', id)
      if (arcErr) { set({ error: arcErr.message }); return false }
    } else {
      const { error } = await supabase.from('teacher_planning').update(values).eq('id', id)
      if (error) { set({ error: error.message }); return false }
    }
    await get().fetchSlots()
    return true
  },

  deleteSlot: async (id) => {
    const { error } = await createClient()
      .from('teacher_planning')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', id)
    if (error) { set({ error: error.message }); return }
    set((s) => ({ slots: s.slots.filter((sl) => sl.id !== id) }))
  },

  addRoom: async (name, capacity = null) => {
    const school_id = useAuthStore.getState().profile?.school_id
    if (!school_id || !name.trim()) return null
    const { data, error } = await createClient().from('rooms')
      .insert({ school_id, name: name.trim().slice(0, 60), capacity: capacity || null })
      .select('id, school_id, name, capacity, archived_at').single()
    if (error) { set({ error: error.message }); return null }
    set((s) => ({ rooms: [...s.rooms, data as Room].sort((a, b) => a.name.localeCompare(b.name)) }))
    return data as Room
  },

  renameRoom: async (id, name, capacity = null) => {
    const { error } = await createClient().from('rooms')
      .update({ name: name.trim().slice(0, 60), capacity: capacity || null }).eq('id', id)
    if (error) { set({ error: error.message }); return false }
    set((s) => ({ rooms: s.rooms.map(r => r.id === id ? { ...r, name: name.trim(), capacity: capacity || null } : r) }))
    return true
  },

  archiveRoom: async (id) => {
    const { error } = await createClient().from('rooms')
      .update({ archived_at: new Date().toISOString() }).eq('id', id)
    if (error) { set({ error: error.message }); return false }
    set((s) => ({ rooms: s.rooms.filter(r => r.id !== id) }))
    return true
  },
}))
