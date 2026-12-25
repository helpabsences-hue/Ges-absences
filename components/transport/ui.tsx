'use client'
// components/transport/ui.tsx — small shared pieces for the transport screens

import type { ReactNode } from 'react'

export const inp = 'w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500'
export const inpInline = 'bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500'
export const btnPrimary = 'bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold px-4 py-2 rounded-lg transition'
export const btnGhost = 'bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm px-3 py-2 rounded-lg border border-slate-700 transition'
export const card = 'bg-slate-900 border border-slate-800 rounded-2xl'

export function Modal({ title, onClose, children, rtl, wide }: {
  title: string; onClose: () => void; children: ReactNode; rtl?: boolean; wide?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-bold text-white">{title}</h3>
          <button onClick={onClose} aria-label="close" className="text-slate-400 hover:text-white text-xl leading-none px-1">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="block text-xs font-medium text-slate-400">{label}</span>
      {children}
    </label>
  )
}

const BADGE: Record<string, string> = {
  red:    'bg-red-500/10 text-red-400 border-red-500/20',
  amber:  'bg-amber-500/10 text-amber-400 border-amber-500/20',
  green:  'bg-green-500/10 text-green-400 border-green-500/20',
  blue:   'bg-blue-500/10 text-blue-400 border-blue-500/20',
  slate:  'bg-slate-700/40 text-slate-300 border-slate-600/40',
}
export function Badge({ tone, children }: { tone: keyof typeof BADGE; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap ${BADGE[tone]}`}>{children}</span>
}
