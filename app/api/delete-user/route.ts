// app/api/delete-user/route.ts
// ARCHIVES a user instead of deleting them, so their history (attendance taken, grades,
// homework, sessions, payments recorded…) stays in the school. The account is blocked from
// logging in. POST { user_id, restore: true } brings it back.
// (Route name kept for the existing callers.)
import { NextResponse, type NextRequest } from 'next/server'
import { createClient, createServiceClient } from '@/lib/supabase/server'

// Which roles each caller role is allowed to archive / restore
const CAN_ARCHIVE: Record<string, string[]> = {
  platform_admin: ['super_admin', 'admin', 'teacher', 'transport', 'parent'],
  super_admin:    ['admin', 'teacher', 'transport', 'parent'],
  admin:          ['teacher', 'transport', 'parent'],
}

const BAN_FOREVER = '876000h'   // ~100 years

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, school_id, archived_at')
    .eq('id', user.id)
    .single()

  const allowed = profile && !profile.archived_at ? CAN_ARCHIVE[profile.role] : undefined
  if (!profile || !allowed) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const user_id = body.user_id
  const restore = body.restore === true
  if (!user_id || typeof user_id !== 'string') {
    return NextResponse.json({ error: 'user_id required' }, { status: 400 })
  }
  if (user_id === user.id) {
    return NextResponse.json({ error: 'You cannot archive your own account.' }, { status: 400 })
  }

  const admin = createServiceClient()

  const { data: target } = await admin
    .from('profiles')
    .select('role, school_id')
    .eq('id', user_id)
    .maybeSingle()

  if (!target) return NextResponse.json({ error: 'User not found' }, { status: 404 })
  if (!allowed.includes(target.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  if (profile.role !== 'platform_admin' && target.school_id !== profile.school_id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 1. Block (or unblock) the login
  const { error: banError } = await admin.auth.admin.updateUserById(user_id, {
    ban_duration: restore ? 'none' : BAN_FOREVER,
  } as any)
  if (banError) {
    return NextResponse.json({ error: banError.message }, { status: 500 })
  }

  // 2. Mark the profile (hidden from the lists, history kept)
  const { error } = await admin.from('profiles')
    .update({ archived_at: restore ? null : new Date().toISOString() })
    .eq('id', user_id)
  if (error) {
    // put the login back as it was
    await admin.auth.admin.updateUserById(user_id, { ban_duration: restore ? BAN_FOREVER : 'none' } as any)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, archived: !restore })
}
