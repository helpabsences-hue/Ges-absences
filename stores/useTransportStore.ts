// stores/useTransportStore.ts — director side of school transport:
// vehicles, circuits, stops, student assignments, transport staff
import { create } from 'zustand'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import {
  type Vehicle, type Circuit, type Stop, type Assignment, type TransportStaff, type TStudent,
  VEHICLE_COLUMNS, CIRCUIT_COLUMNS, STOP_COLUMNS, ASSIGN_COLUMNS,
} from '@/lib/transport'

// Supabase returns at most 1000 rows per request: read page by page
async function all<T>(make: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = []
  for (let a = 0; ; a += 1000) {
    const { data, error } = await make(a, a + 999)
    if (error) throw error
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

const fail = (msg: string) => { toast.error(msg); return false }

interface TransportState {
  schoolId:    string | null
  loading:     boolean
  loaded:      boolean            // first load finished
  vehicles:    Vehicle[]          // incl. archived (history)
  circuits:    Circuit[]          // active only
  stops:       Stop[]             // active only
  assignments: Assignment[]
  staff:       TransportStaff[]   // incl. archived
  students:    TStudent[]         // active only
  groups:      { id: string; name: string }[]

  load: (schoolId: string) => Promise<void>

  saveVehicle:    (v: Partial<Vehicle> & { name: string }) => Promise<boolean>
  archiveVehicle: (id: string) => Promise<boolean>

  saveCircuit:    (c: Partial<Circuit> & { name: string }) => Promise<string | null>
  archiveCircuit: (id: string) => Promise<boolean>

  addStop:    (circuitId: string, name: string, morning: string, evening: string) => Promise<boolean>
  updateStop: (id: string, patch: Partial<Pick<Stop, 'name' | 'morning_time' | 'evening_time'>>) => Promise<boolean>
  moveStop:   (id: string, dir: -1 | 1) => Promise<void>
  removeStop: (id: string) => Promise<boolean>

  assign:   (studentId: string, patch: Partial<Assignment> & { circuit_id: string }) => Promise<boolean>
  unassign: (studentId: string) => Promise<boolean>
}

export const useTransportStore = create<TransportState>((set, get) => ({
  schoolId: null, loading: false, loaded: false,
  vehicles: [], circuits: [], stops: [], assignments: [], staff: [], students: [], groups: [],

  load: async (schoolId) => {
    set({ loading: true, schoolId })
    const sb = createClient()
    try {
      const [vehicles, circuits, stops, assignments, staffRows, details, students, groups] = await Promise.all([
        all<Vehicle>((a, b) => sb.from('transport_vehicles').select(VEHICLE_COLUMNS).eq('school_id', schoolId).order('name').range(a, b)),
        all<Circuit>((a, b) => sb.from('transport_circuits').select(CIRCUIT_COLUMNS).eq('school_id', schoolId).is('archived_at', null).order('name').range(a, b)),
        all<Stop>((a, b) => sb.from('transport_stops').select(STOP_COLUMNS).eq('school_id', schoolId).is('archived_at', null).order('position').range(a, b)),
        all<Assignment>((a, b) => sb.from('transport_assignments').select(ASSIGN_COLUMNS).eq('school_id', schoolId).range(a, b)),
        all<any>((a, b) => sb.from('profiles').select('id, name, email, archived_at').eq('school_id', schoolId).eq('role', 'transport').order('name').range(a, b)),
        all<any>((a, b) => sb.from('staff_details').select('profile_id, phone').eq('school_id', schoolId).range(a, b)),
        all<TStudent>((a, b) => sb.from('students').select('id, name, group_id, massar_code, parent_name, parent_phone')
          .eq('school_id', schoolId).is('archived_at', null).order('name').range(a, b)),
        all<any>((a, b) => sb.from('groups').select('id, name').eq('school_id', schoolId).order('name').range(a, b)),
      ])
      const phone: Record<string, string | null> = {}
      details.forEach(d => { phone[d.profile_id] = d.phone })
      set({
        vehicles: vehicles.map(v => ({ ...v, seats: Number(v.seats) })),
        circuits: circuits.map(c => ({ ...c, monthly_fee: Number(c.monthly_fee) })),
        stops,
        assignments: assignments.map(x => ({ ...x, monthly_fee: x.monthly_fee == null ? null : Number(x.monthly_fee) })),
        staff: staffRows.map(p => ({ id: p.id, name: p.name, email: p.email, archived_at: p.archived_at, phone: phone[p.id] ?? null })),
        students, groups, loading: false, loaded: true,
      })
    } catch (e: any) {
      set({ loading: false })
      toast.error(e?.message ?? 'Erreur de chargement')
    }
  },

  // ── Vehicles ──
  saveVehicle: async (v) => {
    const schoolId = get().schoolId; if (!schoolId) return false
    const row = {
      name: v.name.trim(), plate: v.plate?.trim() || null, seats: v.seats ?? 20,
      insurance_until: v.insurance_until || null, technical_until: v.technical_until || null,
      authorization_until: v.authorization_until || null, notes: v.notes?.trim() || null,
    }
    const sb = createClient()
    const q = v.id
      ? sb.from('transport_vehicles').update(row).eq('id', v.id).select(VEHICLE_COLUMNS).single()
      : sb.from('transport_vehicles').insert({ ...row, school_id: schoolId }).select(VEHICLE_COLUMNS).single()
    const { data, error } = await q
    if (error || !data) return fail(error?.message ?? 'Erreur')
    const saved = { ...(data as Vehicle), seats: Number((data as Vehicle).seats) }
    set(s => ({ vehicles: v.id ? s.vehicles.map(x => x.id === v.id ? saved : x) : [...s.vehicles, saved].sort((a, b) => a.name.localeCompare(b.name)) }))
    return true
  },
  archiveVehicle: async (id) => {
    const sb = createClient()
    const now = new Date().toISOString()
    const { error } = await sb.from('transport_vehicles').update({ archived_at: now }).eq('id', id)
    if (error) return fail(error.message)
    // circuits using it lose their vehicle
    const using = get().circuits.filter(c => c.vehicle_id === id).map(c => c.id)
    if (using.length) await sb.from('transport_circuits').update({ vehicle_id: null }).in('id', using)
    set(s => ({
      vehicles: s.vehicles.map(v => v.id === id ? { ...v, archived_at: now } : v),
      circuits: s.circuits.map(c => c.vehicle_id === id ? { ...c, vehicle_id: null } : c),
    }))
    return true
  },

  // ── Circuits ──
  saveCircuit: async (c) => {
    const schoolId = get().schoolId; if (!schoolId) return null
    const row = {
      name: c.name.trim(), vehicle_id: c.vehicle_id || null, driver_id: c.driver_id || null,
      attendant_id: c.attendant_id || null, monthly_fee: Number(c.monthly_fee) || 0,
    }
    const sb = createClient()
    const q = c.id
      ? sb.from('transport_circuits').update(row).eq('id', c.id).select(CIRCUIT_COLUMNS).single()
      : sb.from('transport_circuits').insert({ ...row, school_id: schoolId }).select(CIRCUIT_COLUMNS).single()
    const { data, error } = await q
    if (error || !data) {
      fail(error?.code === '23505' ? 'Un circuit porte déjà ce nom.' : error?.message ?? 'Erreur')
      return null
    }
    const saved = { ...(data as Circuit), monthly_fee: Number((data as Circuit).monthly_fee) }
    set(s => ({ circuits: c.id ? s.circuits.map(x => x.id === c.id ? saved : x) : [...s.circuits, saved].sort((a, b) => a.name.localeCompare(b.name)) }))
    return saved.id
  },
  archiveCircuit: async (id) => {
    const sb = createClient()
    const { error } = await sb.from('transport_circuits').update({ archived_at: new Date().toISOString() }).eq('id', id)
    if (error) return fail(error.message)
    await sb.from('transport_assignments').delete().eq('circuit_id', id)
    set(s => ({
      circuits: s.circuits.filter(c => c.id !== id),
      stops: s.stops.filter(x => x.circuit_id !== id),
      assignments: s.assignments.filter(a => a.circuit_id !== id),
    }))
    return true
  },

  // ── Stops ──
  addStop: async (circuitId, name, morning, evening) => {
    const schoolId = get().schoolId; if (!schoolId) return false
    const last = Math.max(0, ...get().stops.filter(s => s.circuit_id === circuitId).map(s => s.position))
    const { data, error } = await createClient().from('transport_stops').insert({
      school_id: schoolId, circuit_id: circuitId, name: name.trim(), position: last + 1,
      morning_time: morning || null, evening_time: evening || null,
    }).select(STOP_COLUMNS).single()
    if (error || !data) return fail(error?.message ?? 'Erreur')
    set(s => ({ stops: [...s.stops, data as Stop] }))
    return true
  },
  updateStop: async (id, patch) => {
    const row: Record<string, any> = {}
    if (patch.name !== undefined) row.name = patch.name.trim()
    if (patch.morning_time !== undefined) row.morning_time = patch.morning_time || null
    if (patch.evening_time !== undefined) row.evening_time = patch.evening_time || null
    const { error } = await createClient().from('transport_stops').update(row).eq('id', id)
    if (error) return fail(error.message)
    set(s => ({ stops: s.stops.map(x => x.id === id ? { ...x, ...row } : x) }))
    return true
  },
  moveStop: async (id, dir) => {
    const stop = get().stops.find(s => s.id === id); if (!stop) return
    const list = get().stops.filter(s => s.circuit_id === stop.circuit_id).sort((a, b) => a.position - b.position)
    const i = list.findIndex(s => s.id === id), j = i + dir
    if (j < 0 || j >= list.length) return
    // renumber 1..n with the two swapped, so equal positions can't block the move
    const order = [...list]; [order[i], order[j]] = [order[j], order[i]]
    const changed = order.map((s, k) => ({ id: s.id, position: k + 1 })).filter(x => list.find(s => s.id === x.id)!.position !== x.position)
    const sb = createClient()
    const res = await Promise.all(changed.map(x => sb.from('transport_stops').update({ position: x.position }).eq('id', x.id)))
    if (res.some(r => r.error)) { toast.error(res.find(r => r.error)!.error!.message); return }
    const pos = Object.fromEntries(changed.map(x => [x.id, x.position]))
    set(s => ({ stops: s.stops.map(x => pos[x.id] ? { ...x, position: pos[x.id] } : x) }))
  },
  removeStop: async (id) => {
    const sb = createClient()
    const { error } = await sb.from('transport_stops').update({ archived_at: new Date().toISOString() }).eq('id', id)
    if (error) return fail(error.message)
    await sb.from('transport_assignments').update({ morning_stop_id: null }).eq('morning_stop_id', id)
    await sb.from('transport_assignments').update({ evening_stop_id: null }).eq('evening_stop_id', id)
    set(s => ({
      stops: s.stops.filter(x => x.id !== id),
      assignments: s.assignments.map(a => ({
        ...a,
        morning_stop_id: a.morning_stop_id === id ? null : a.morning_stop_id,
        evening_stop_id: a.evening_stop_id === id ? null : a.evening_stop_id,
      })),
    }))
    return true
  },

  // ── Students ──
  assign: async (studentId, patch) => {
    const schoolId = get().schoolId; if (!schoolId) return false
    const prev = get().assignments.find(a => a.student_id === studentId)
    const circuitChanged = prev && prev.circuit_id !== patch.circuit_id
    const row: Assignment = {
      student_id: studentId, circuit_id: patch.circuit_id, created_at: prev?.created_at ?? new Date().toISOString(),
      morning_stop_id: patch.morning_stop_id !== undefined ? patch.morning_stop_id : circuitChanged ? null : prev?.morning_stop_id ?? null,
      evening_stop_id: patch.evening_stop_id !== undefined ? patch.evening_stop_id : circuitChanged ? null : prev?.evening_stop_id ?? null,
      monthly_fee: patch.monthly_fee !== undefined ? patch.monthly_fee : prev?.monthly_fee ?? null,
    }
    const { error } = await createClient().from('transport_assignments')
      .upsert({ student_id: row.student_id, circuit_id: row.circuit_id, morning_stop_id: row.morning_stop_id,
        evening_stop_id: row.evening_stop_id, monthly_fee: row.monthly_fee, school_id: schoolId }, { onConflict: 'student_id' })
    if (error) return fail(error.message)
    set(s => ({ assignments: prev ? s.assignments.map(a => a.student_id === studentId ? row : a) : [...s.assignments, row] }))
    return true
  },
  unassign: async (studentId) => {
    const { error } = await createClient().from('transport_assignments').delete().eq('student_id', studentId)
    if (error) return fail(error.message)
    set(s => ({ assignments: s.assignments.filter(a => a.student_id !== studentId) }))
    return true
  },
}))
