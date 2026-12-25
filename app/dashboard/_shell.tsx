'use client'
// app/dashboard/_shell.tsx

import { useEffect } from 'react'
import { useAuthStore } from '@/stores/useAuthStore'
import Sidebar from '@/components/shared/Sidebar'
import Header  from '@/components/shared/Header'

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const fetchProfile = useAuthStore((s) => s.fetchProfile)
  const ready        = useAuthStore((s) => !!s.profile)
  useEffect(() => { fetchProfile() }, [fetchProfile])

  return (
    <div className="flex h-screen overflow-hidden bg-slate-950">
      {/* Sidebar — desktop only (mobile is a fixed drawer inside Sidebar) */}
      <Sidebar />

      {/* Right column */}
      <div className="flex flex-col flex-1 min-w-0">
        <Header />
        {/* pt-0 on md+ (no hamburger), extra top padding on mobile so content clears the hamburger button */}
        <main className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6">
          {/* Pages read the school from the profile: wait for it, so a refresh never shows empty lists */}
          {ready ? children : (
            <div className="flex justify-center py-24">
              <div className="w-6 h-6 rounded-full border-2 border-slate-700 border-t-blue-500 animate-spin" />
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
