// lib/staff.ts — staff archive / restore + private staff details (phone, CIN)

export interface StaffDetails { profile_id: string; phone: string | null; cin: string | null }

// Archive (or restore) a user: login blocked, hidden from lists, history kept.
export async function archiveUser(userId: string, restore = false): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/delete-user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, restore }),
    })
    const data = await res.json().catch(() => ({}))
    return res.ok ? { ok: true } : { ok: false, error: data.error }
  } catch {
    return { ok: false, error: 'network' }
  }
}

// Moroccan CIN: 1–2 letters then digits (e.g. AB123456, J123456)
export const CIN_RE   = /^[A-Z]{1,2}[0-9]{3,8}$/
export const PHONE_RE = /^[+0-9][0-9 .-]{7,19}$/
export const normCin  = (v: string) => v.toUpperCase().replace(/\s+/g, '')
