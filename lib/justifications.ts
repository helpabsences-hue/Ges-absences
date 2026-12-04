// lib/justifications.ts — parent absence justifications (database: supabase/justifications-2026-12.sql)

// The browser client is loaded only when a browser helper runs, so this file can also be
// imported by server code (the AI assistant) without creating a browser connection.
const browserClient = async () => (await import('@/lib/supabase/client')).createClient()

export type Lang = 'fr' | 'en' | 'ar'
export type JustStatus = 'pending' | 'approved' | 'rejected'
export type ReasonType = 'sick' | 'family' | 'transport' | 'other'

export interface Justification {
  id: string
  school_id: string
  student_id: string
  date_from: string
  date_to: string
  reason_type: ReasonType
  reason: string | null
  attachment_path: string | null
  attachment_name: string | null
  status: JustStatus
  submitted_by: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  review_note: string | null
  created_at: string
  students?: { name: string; massar_code: string; groups?: { name: string } | null } | null
}

export const JUSTIF_COLUMNS =
  'id, school_id, student_id, date_from, date_to, reason_type, reason, attachment_path, attachment_name, status, submitted_by, reviewed_by, reviewed_at, review_note, created_at'

export const REASONS: ReasonType[] = ['sick', 'family', 'transport', 'other']
export const MAX_DAYS = 31
export const ACCEPTED_FILES = '.pdf,.jpg,.jpeg,.png,.webp,.heic'

// Status of one absence (by date) given the child's justifications:
// approved beats pending beats rejected; null = nothing sent for that day.
export function statusForDate(date: string, list: Pick<Justification, 'date_from' | 'date_to' | 'status'>[]): JustStatus | null {
  const covering = list.filter(j => j.date_from <= date && date <= j.date_to)
  if (covering.some(j => j.status === 'approved')) return 'approved'
  if (covering.some(j => j.status === 'pending'))  return 'pending'
  if (covering.some(j => j.status === 'rejected')) return 'rejected'
  return null
}

export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000)
}

export async function uploadCertificate(schoolId: string, studentId: string, file: File) {
  if (file.size > 10 * 1024 * 1024) throw new Error('size')
  const safe = file.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'fichier'
  const path = `${schoolId}/${studentId}/${crypto.randomUUID()}-${safe}`
  const { error } = await (await browserClient()).storage.from('justifications').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return { path, name: file.name.slice(0, 200) }
}
export async function removeCertificate(path: string | null) {
  if (path) await (await browserClient()).storage.from('justifications').remove([path])
}
export async function openCertificate(path: string) {
  const win = window.open('', '_blank')
  const { data, error } = await (await browserClient()).storage.from('justifications').createSignedUrl(path, 600)
  if (error || !data?.signedUrl) { win?.close(); (await import('sonner')).toast.error('Fichier introuvable.'); return }
  if (win) win.location.href = data.signedUrl; else window.location.href = data.signedUrl
}

export function statusBadge(s: JustStatus | null): string {
  return s === 'approved' ? 'bg-green-500/15 text-green-400'
    : s === 'pending'  ? 'bg-amber-500/15 text-amber-400'
    : s === 'rejected' ? 'bg-red-500/15 text-red-400'
    : 'bg-slate-800 text-slate-400'
}

type Texts = Record<string, string>
export const T: Record<Lang, Texts> = {
  fr: {
    title: 'Justifications', justify: 'Justifier', report: "Signaler / justifier une absence",
    from: 'Du', to: 'au', reasonType: 'Motif', reason: 'Explication (facultatif)',
    reasonPh: 'Ex. : fièvre, rendez-vous médical…', certificate: 'Justificatif (facultatif)',
    certHint: 'Photo ou PDF du certificat — 10 Mo max.', send: 'Envoyer', cancel: 'Annuler', sending: 'Envoi…',
    sick: 'Maladie', family: 'Raison familiale', transport: 'Problème de transport', other: 'Autre',
    pending: 'En attente', approved: 'Justifiée', rejected: 'Refusée',
    sent: 'Justificatifs envoyés', none: 'Aucun justificatif envoyé.', delete: 'Supprimer',
    confirmDelete: 'Supprimer cette demande ?', note: 'Réponse de l’école', viewFile: 'Voir le justificatif',
    tooLong: 'Période trop longue (31 jours max.).', badDates: 'La date de fin doit être après la date de début.',
    fileTooBig: 'Fichier trop lourd (10 Mo max.).', error: "Une erreur s'est produite. Réessayez.",
    sentOk: 'Envoyé ! L’école va le vérifier.', days: 'jour(s)',
    // admin
    pendingTab: 'À traiter', allTab: 'Toutes', approve: 'Accepter', refuse: 'Refuser',
    refuseNote: 'Motif du refus (visible par le parent) :', approveNote: 'Message au parent (facultatif) :',
    noPending: 'Aucune justification à traiter 🎉', nothing: 'Aucune justification.', student: 'Élève',
    absencesCovered: 'absence(s) / retard(s) concernée(s)', submitted: 'Envoyée le', reviewed: 'Traitée le',
    subtitle: 'Justifications d’absence envoyées par les parents',
  },
  en: {
    title: 'Justifications', justify: 'Justify', report: 'Report / justify an absence',
    from: 'From', to: 'to', reasonType: 'Reason', reason: 'Details (optional)',
    reasonPh: 'e.g. fever, doctor appointment…', certificate: 'Supporting document (optional)',
    certHint: 'Photo or PDF of the certificate — 10 MB max.', send: 'Send', cancel: 'Cancel', sending: 'Sending…',
    sick: 'Illness', family: 'Family reason', transport: 'Transport problem', other: 'Other',
    pending: 'Pending', approved: 'Justified', rejected: 'Refused',
    sent: 'Justifications sent', none: 'No justification sent.', delete: 'Delete',
    confirmDelete: 'Delete this request?', note: 'School’s answer', viewFile: 'View document',
    tooLong: 'Period too long (31 days max).', badDates: 'The end date must be after the start date.',
    fileTooBig: 'File too large (10 MB max).', error: 'Something went wrong. Please try again.',
    sentOk: 'Sent! The school will review it.', days: 'day(s)',
    pendingTab: 'To review', allTab: 'All', approve: 'Accept', refuse: 'Refuse',
    refuseNote: 'Reason for refusing (shown to the parent):', approveNote: 'Message to the parent (optional):',
    noPending: 'Nothing to review 🎉', nothing: 'No justifications.', student: 'Student',
    absencesCovered: 'absence(s) / late(s) covered', submitted: 'Sent on', reviewed: 'Reviewed on',
    subtitle: 'Absence justifications sent by parents',
  },
  ar: {
    title: 'التبريرات', justify: 'تبرير', report: 'الإبلاغ عن غياب / تبريره',
    from: 'من', to: 'إلى', reasonType: 'السبب', reason: 'توضيح (اختياري)',
    reasonPh: 'مثال: حمى، موعد طبي…', certificate: 'وثيقة مثبتة (اختياري)',
    certHint: 'صورة أو PDF للشهادة — 10 ميغا كحد أقصى.', send: 'إرسال', cancel: 'إلغاء', sending: 'جارٍ الإرسال…',
    sick: 'مرض', family: 'سبب عائلي', transport: 'مشكل في النقل', other: 'آخر',
    pending: 'في الانتظار', approved: 'مبرّر', rejected: 'مرفوض',
    sent: 'التبريرات المرسلة', none: 'لم يتم إرسال أي تبرير.', delete: 'حذف',
    confirmDelete: 'حذف هذا الطلب؟', note: 'رد المؤسسة', viewFile: 'عرض الوثيقة',
    tooLong: 'المدة طويلة جداً (31 يوماً كحد أقصى).', badDates: 'يجب أن يكون تاريخ النهاية بعد تاريخ البداية.',
    fileTooBig: 'الملف كبير جداً (10 ميغا كحد أقصى).', error: 'حدث خطأ. حاول مرة أخرى.',
    sentOk: 'تم الإرسال! ستتحقق منه المؤسسة.', days: 'يوم',
    pendingTab: 'للمعالجة', allTab: 'الكل', approve: 'قبول', refuse: 'رفض',
    refuseNote: 'سبب الرفض (يظهر للولي):', approveNote: 'رسالة إلى الولي (اختياري):',
    noPending: 'لا توجد تبريرات للمعالجة 🎉', nothing: 'لا توجد تبريرات.', student: 'التلميذ',
    absencesCovered: 'غياب / تأخر معني', submitted: 'أُرسل في', reviewed: 'عولج في',
    subtitle: 'تبريرات الغياب المرسلة من طرف الآباء',
  },
}
