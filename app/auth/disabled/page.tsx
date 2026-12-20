'use client'
// app/auth/disabled/page.tsx — shown to a user whose account the school archived
import { useEffect } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

export default function DisabledPage() {
  // Close the session that was still open when the account was archived
  useEffect(() => { createClient().auth.signOut().catch(() => {}) }, [])

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-6">
        <p className="text-2xl font-bold text-white">Attend<span className="text-blue-400">efy</span></p>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
          <h1 className="text-xl font-bold text-white">Compte désactivé</h1>
          <p className="text-slate-400 text-sm leading-relaxed">
            Votre accès a été désactivé par votre établissement. Si vous pensez qu’il s’agit d’une erreur,
            contactez la direction de votre école.
          </p>
          <p className="text-slate-500 text-sm leading-relaxed" dir="rtl">
            تم تعطيل حسابكم من طرف المؤسسة. إذا كان هذا خطأ، المرجو التواصل مع إدارة المدرسة.
          </p>
        </div>
        <Link href="/auth/login" className="text-slate-500 hover:text-slate-300 text-sm">← Connexion</Link>
      </div>
    </div>
  )
}
