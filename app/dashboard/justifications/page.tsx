'use client'
export const dynamic = 'force-dynamic'
// app/dashboard/justifications/page.tsx — director: review absence justifications sent by parents

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { useAuthStore } from '@/stores/useAuthStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import {
  type Lang, type Justification, T, JUSTIF_COLUMNS, openCertificate, statusBadge,
} from '@/lib/justifications'
import { periodLabel } from '@/components/justifications/ParentJustify'

type Tab = 'pending' | 'all'
type Decision = 'approved' | 'rejected'

// Ready-made, professional replies (the director can edit them before sending)
const TEMPLATES: Record<Lang, Record<Decision, string[]>> = {
  fr: {
    approved: [
      'Votre justification a bien été acceptée. Merci de nous avoir informés.',
      'Justification acceptée. Nous souhaitons un prompt rétablissement à votre enfant.',
      "Justification acceptée. Merci de nous prévenir à l'avance lorsque cela est possible.",
    ],
    rejected: [
      "Merci de nous transmettre un certificat médical afin de justifier cette absence.",
      "Le justificatif fourni ne couvre pas les dates de l'absence. Merci d'envoyer un document correspondant.",
      "Le document joint est illisible. Merci de nous en transmettre une copie lisible.",
      "Le motif indiqué n'est pas recevable selon le règlement intérieur de l'établissement.",
    ],
  },
  en: {
    approved: [
      'Your justification has been accepted. Thank you for letting us know.',
      'Justification accepted. We wish your child a speedy recovery.',
      'Justification accepted. Please let us know in advance whenever possible.',
    ],
    rejected: [
      'Please send us a medical certificate to justify this absence.',
      'The document provided does not cover the dates of the absence. Please send a matching document.',
      'The attached document is not readable. Please send us a clear copy.',
      "The reason given is not accepted under the school's rules.",
    ],
  },
  ar: {
    approved: [
      'تم قبول تبريركم. شكراً لإخبارنا.',
      'تم قبول التبرير. نتمنى لطفلكم الشفاء العاجل.',
      'تم قبول التبرير. المرجو إخبارنا مسبقاً كلما أمكن ذلك.',
    ],
    rejected: [
      'المرجو موافاتنا بشهادة طبية لتبرير هذا الغياب.',
      'الوثيقة المقدمة لا تغطي تواريخ الغياب. المرجو إرسال وثيقة مطابقة.',
      'الوثيقة المرفقة غير مقروءة. المرجو إرسال نسخة واضحة.',
      'السبب المقدم غير مقبول وفق النظام الداخلي للمؤسسة.',
    ],
  },
}

const UI: Record<Lang, Record<string, string>> = {
  fr: { acceptTitle: 'Accepter la justification', refuseTitle: 'Refuser la justification',
        message: 'Message au parent', messageOpt: 'Message au parent (facultatif)', templates: 'Messages types',
        visible: 'Ce message sera visible par le parent dans son espace.', required: 'Merci d’indiquer le motif du refus.',
        confirmAccept: 'Accepter', confirmRefuse: 'Refuser', cancel: 'Annuler', saving: 'Enregistrement…',
        doneAccept: 'Justification acceptée', doneRefuse: 'Justification refusée', visibleShort: 'Le parent verra votre réponse dans son espace.',
        error: "L'enregistrement a échoué. Réessayez." },
  en: { acceptTitle: 'Accept the justification', refuseTitle: 'Refuse the justification',
        message: 'Message to the parent', messageOpt: 'Message to the parent (optional)', templates: 'Suggested messages',
        visible: 'The parent will see this message in their space.', required: 'Please give the reason for refusing.',
        confirmAccept: 'Accept', confirmRefuse: 'Refuse', cancel: 'Cancel', saving: 'Saving…',
        doneAccept: 'Justification accepted', doneRefuse: 'Justification refused', visibleShort: 'The parent will see your reply in their space.',
        error: 'Saving failed. Please try again.' },
  ar: { acceptTitle: 'قبول التبرير', refuseTitle: 'رفض التبرير',
        message: 'رسالة إلى الولي', messageOpt: 'رسالة إلى الولي (اختياري)', templates: 'رسائل جاهزة',
        visible: 'ستظهر هذه الرسالة للولي في فضائه.', required: 'المرجو ذكر سبب الرفض.',
        confirmAccept: 'قبول', confirmRefuse: 'رفض', cancel: 'إلغاء', saving: 'جارٍ الحفظ…',
        doneAccept: 'تم قبول التبرير', doneRefuse: 'تم رفض التبرير', visibleShort: 'سيرى الولي ردكم في فضائه.',
        error: 'فشل الحفظ. حاول مرة أخرى.' },
}

export default function JustificationsPage() {
  const { profile }  = useAuthStore()
  const { language } = useSettingsStore()
  const lang  = (language || 'fr') as Lang
  const t     = T[lang]
  const u     = UI[lang]
  const isRtl = lang === 'ar'
  const schoolId = profile?.school_id

  const [tab, setTab]         = useState<Tab>('pending')
  const [items, setItems]     = useState<Justification[]>([])
  const [covered, setCovered] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [review, setReview]   = useState<{ j: Justification; decision: Decision } | null>(null)
  const [note, setNote]       = useState('')
  const [saving, setSaving]   = useState(false)
  const [err, setErr]         = useState('')

  const load = useCallback(async () => {
    if (!schoolId) return
    setLoading(true)
    const supabase = createClient()
    let q = supabase.from('absence_justifications')
      .select(`${JUSTIF_COLUMNS}, students(name, massar_code, groups(name))`)
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false }).limit(200)
    if (tab === 'pending') q = q.eq('status', 'pending')
    const { data } = await q
    const list = (data ?? []) as unknown as Justification[]
    setItems(list)

    // How many absences / lates each request covers
    const counts: Record<string, number> = {}
    await Promise.all(list.map(async j => {
      const { count } = await supabase.from('attendance')
        .select('id, class_sessions!inner(session_date)', { count: 'exact', head: true })
        .eq('student_id', j.student_id).in('status', ['absent', 'late'])
        .gte('class_sessions.session_date', j.date_from).lte('class_sessions.session_date', j.date_to)
      counts[j.id] = count ?? 0
    }))
    setCovered(counts)
    setLoading(false)
  }, [schoolId, tab])

  useEffect(() => { load() }, [load])

  const openReview = (j: Justification, decision: Decision) => {
    setReview({ j, decision }); setErr('')
    setNote(decision === 'approved' ? TEMPLATES[lang].approved[0] : '')
  }

  const submit = async () => {
    if (!review) return
    const text = note.trim()
    if (review.decision === 'rejected' && !text) { setErr(u.required); return }
    setSaving(true); setErr('')
    const { error } = await createClient().from('absence_justifications').update({
      status: review.decision, review_note: text.slice(0, 500) || null,
      reviewed_by: profile?.id, reviewed_at: new Date().toISOString(),
    }).eq('id', review.j.id)
    setSaving(false)
    if (error) { setErr(u.error); return }
    toast.success(review.decision === 'approved' ? u.doneAccept : u.doneRefuse, { description: u.visibleShort })
    setReview(null)
    load()
  }

  const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(
    lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

  if (!profile) return null

  // Each piece in its own <bdi>, so an Arabic name next to Latin text keeps the right order
  const studentLine = (j: Justification) => (
    <p className="text-sm text-white flex flex-wrap items-baseline gap-x-1.5">
      <bdi className="font-semibold">{j.students?.name ?? '—'}</bdi>
      <span className="text-slate-600">·</span>
      <bdi className="text-slate-400">{j.students?.groups?.name ?? '—'}</bdi>
      <span className="text-slate-600">·</span>
      <bdi className="text-slate-500 font-mono text-xs">{j.students?.massar_code ?? ''}</bdi>
    </p>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-semibold text-white">{t.title}</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{t.subtitle}</p>
        </div>
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit">
          {(['pending', 'all'] as Tab[]).map(k => (
            <button key={k} onClick={() => setTab(k)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium ${tab === k ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}>
              {k === 'pending' ? t.pendingTab : t.allTab}
            </button>
          ))}
        </div>
      </div>

      {loading ? <div className="animate-pulse bg-slate-900 rounded-2xl h-32" />
      : items.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl py-14 text-center">
          <p className="text-slate-400">{tab === 'pending' ? t.noPending : t.nothing}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map(j => (
            <div key={j.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  {studentLine(j)}
                  <p className="text-sm text-blue-300">{periodLabel(j, lang)} · {t[j.reason_type]}</p>
                  {j.reason && <p className="text-sm text-slate-300 whitespace-pre-line break-words">« <bdi>{j.reason}</bdi> »</p>}
                  <p className="text-xs text-slate-500">
                    {covered[j.id] ?? 0} {t.absencesCovered} · {t.submitted} {fmtDay(j.created_at)}
                    {j.reviewed_at && <> · {t.reviewed} {fmtDay(j.reviewed_at)}</>}
                  </p>
                  {j.review_note && (
                    <p className="text-xs text-slate-400"><span className="text-slate-500">{t.note} :</span> <bdi>{j.review_note}</bdi></p>
                  )}
                </div>
                <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-lg ${statusBadge(j.status)}`}>{t[j.status]}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-3">
                {j.attachment_path && (
                  <button onClick={() => openCertificate(j.attachment_path!)}
                    className="text-xs font-medium text-blue-300 bg-blue-500/10 border border-blue-500/30 rounded-lg px-3 py-1.5">
                    📎 {t.viewFile}
                  </button>
                )}
                <div className="flex-1" />
                {j.status !== 'approved' && (
                  <button onClick={() => openReview(j, 'approved')}
                    className="text-sm font-semibold text-white bg-green-600 hover:bg-green-500 rounded-lg px-4 py-1.5">
                    ✓ {t.approve}
                  </button>
                )}
                {j.status !== 'rejected' && (
                  <button onClick={() => openReview(j, 'rejected')}
                    className="text-sm font-semibold text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg px-4 py-1.5">
                    ✕ {t.refuse}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Accept / refuse dialog ── */}
      {review && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !saving && setReview(null)} />
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0
                ${review.decision === 'approved' ? 'bg-green-500/10 border-green-500/20 text-green-400' : 'bg-red-500/10 border-red-500/20 text-red-400'}`}>
                {review.decision === 'approved' ? '✓' : '✕'}
              </div>
              <h3 className="text-base font-bold text-white">{review.decision === 'approved' ? u.acceptTitle : u.refuseTitle}</h3>
            </div>

            <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl px-4 py-3 space-y-1">
              {studentLine(review.j)}
              <p className="text-sm text-blue-300">{periodLabel(review.j, lang)} · {t[review.j.reason_type]}</p>
              <p className="text-xs text-slate-500">{covered[review.j.id] ?? 0} {t.absencesCovered}</p>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-400 mb-2">{u.templates}</p>
              <div className="flex flex-col gap-1.5">
                {TEMPLATES[lang][review.decision].map(m => (
                  <button key={m} type="button" onClick={() => { setNote(m); setErr('') }}
                    className={`text-start text-sm rounded-lg px-3 py-2 border transition
                      ${note === m ? 'border-blue-500 bg-blue-500/10 text-white' : 'border-slate-700 bg-slate-800/40 text-slate-300 hover:border-slate-500'}`}>
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-400">{review.decision === 'approved' ? u.messageOpt : u.message}</span>
              <textarea rows={3} maxLength={500} value={note} onChange={e => { setNote(e.target.value); setErr('') }}
                className="mt-1 w-full bg-slate-800 border border-slate-700 focus:border-blue-500 outline-none rounded-lg px-3 py-2 text-sm text-white" />
              <span className="text-[11px] text-slate-500">{u.visible}</span>
            </label>

            {err && <p className="text-sm text-red-400">{err}</p>}

            <div className="flex gap-3 pt-1">
              <button onClick={() => setReview(null)} disabled={saving}
                className="flex-1 px-4 py-2.5 rounded-xl text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50">
                {u.cancel}
              </button>
              <button onClick={submit} disabled={saving}
                className={`flex-1 px-4 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50
                  ${review.decision === 'approved' ? 'bg-green-600 hover:bg-green-500' : 'bg-red-600 hover:bg-red-500'}`}>
                {saving ? u.saving : review.decision === 'approved' ? u.confirmAccept : u.confirmRefuse}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
