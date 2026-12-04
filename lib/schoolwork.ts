// lib/schoolwork.ts — shared helpers + texts for HOMEWORK and TEST GRADES
// Database: supabase/homework-grades-2026-12.sql

// The browser client is loaded only when a browser helper runs, so this file can also be
// imported by server code (the AI assistant) without creating a browser connection.
const browserClient = async () => (await import('@/lib/supabase/client')).createClient()
import { localDate } from '@/lib/utils'

export type Lang = 'fr' | 'en' | 'ar'

// ── Plan rule (same as the database function school_has_grades) ─────────────
// Homework: every plan. Grades: Growth / Premium, and every school during its free trial.
export function canUseGrades(school?: { plan?: string | null; status?: string | null } | null): boolean {
  if (!school) return false
  return ['growth', 'premium'].includes(school.plan ?? 'starter') || school.status === 'trial'
}

// ── Types ─────────────────────────────────────────────────────────────────────
export interface Homework {
  id: string
  school_id: string
  group_id: string
  course_id: string
  teacher_id: string | null
  title: string
  description: string | null
  due_date: string
  attachment_path: string | null
  attachment_name: string | null
  created_at: string
  groups?:   { name: string } | null
  courses?:  { name: string } | null
  profiles?: { name: string } | null
}

export interface Evaluation {
  id: string
  school_id: string
  group_id: string
  course_id: string
  teacher_id: string | null
  title: string
  eval_date: string
  school_year: string
  semester: 1 | 2
  coefficient: number
  max_score: number
  published: boolean
  published_at: string | null
  groups?:  { name: string } | null
  courses?: { name: string } | null
}

export interface Grade {
  evaluation_id: string
  student_id: string
  score: number | null
  absent: boolean
  comment: string | null
}

export const HOMEWORK_COLUMNS =
  'id, school_id, group_id, course_id, teacher_id, title, description, due_date, attachment_path, attachment_name, created_at'
export const EVALUATION_COLUMNS =
  'id, school_id, group_id, course_id, teacher_id, title, eval_date, school_year, semester, coefficient, max_score, published, published_at'

// ── Dates / school year / semester ─────────────────────────────────────────────
export function schoolYearOf(dateStr: string): string {
  const [y, m] = dateStr.split('-').map(Number)
  return m >= 9 ? `${y}-${y + 1}` : `${y - 1}-${y}`
}
// Moroccan school year: semester 1 = September → January, semester 2 = February → June
export function semesterOf(dateStr: string): 1 | 2 {
  const m = Number(dateStr.split('-')[1])
  return m >= 9 || m === 1 ? 1 : 2
}
export function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + 'T00:00:00'); d.setDate(d.getDate() + n); return localDate(d)
}
export function dateLocale(lang: Lang) { return lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR' }
export function fmtDate(dateStr: string, lang: Lang, long = false) {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString(dateLocale(lang),
    long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' })
}

// ── Averages (all on 20) ───────────────────────────────────────────────────────
export function on20(score: number, max: number) { return (score / max) * 20 }
export function fmt20(n: number | null | undefined) {
  return n === null || n === undefined || Number.isNaN(n) ? '—' : (Math.round(n * 100) / 100).toFixed(2)
}
// Weighted by each test's coefficient; absences and empty grades are left out.
export function weightedAverage(items: { score: number | null; absent?: boolean; max: number; coef: number }[]): number | null {
  let sum = 0, w = 0
  for (const it of items) {
    if (it.absent || it.score === null || it.score === undefined) continue
    sum += on20(Number(it.score), Number(it.max)) * Number(it.coef); w += Number(it.coef)
  }
  return w > 0 ? sum / w : null
}
export function gradeColor(n: number | null) {
  if (n === null) return 'text-slate-500'
  return n >= 14 ? 'text-green-400' : n >= 10 ? 'text-blue-300' : n >= 8 ? 'text-amber-400' : 'text-red-400'
}

// ── Attachments (private bucket "homework") ────────────────────────────────────
export const MAX_FILE_MB = 10
export const ACCEPTED_FILES = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx'

export async function uploadAttachment(schoolId: string, file: File): Promise<{ path: string; name: string }> {
  if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error('size')
  const safe = file.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'fichier'
  const path = `${schoolId}/${crypto.randomUUID()}-${safe}`
  const { error } = await (await browserClient()).storage.from('homework').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return { path, name: file.name.slice(0, 200) }
}
export async function removeAttachment(path: string | null) {
  if (path) await (await browserClient()).storage.from('homework').remove([path])
}
export async function openAttachment(path: string) {
  // Open the tab first (popup blockers), then point it at a short-lived signed link
  const win = window.open('', '_blank')
  const { data, error } = await (await browserClient()).storage.from('homework').createSignedUrl(path, 600)
  if (error || !data?.signedUrl) { win?.close(); (await import('sonner')).toast.error('Fichier introuvable.'); return }
  if (win) win.location.href = data.signedUrl; else window.location.href = data.signedUrl
}

// ── Texts ──────────────────────────────────────────────────────────────────────
type Texts = Record<string, string>
export const T: Record<Lang, Texts> = {
  fr: {
    homework: 'Devoirs', grades: 'Notes', newHomework: 'Nouveau devoir', editHomework: 'Modifier le devoir',
    klass: 'Classe', subject: 'Matière', title: 'Titre', titlePh: 'Ex. : Exercices 1 à 5 page 42',
    instructions: 'Consignes (facultatif)', dueDate: 'À rendre le', attachment: 'Pièce jointe (facultatif)',
    attachHint: 'PDF, photo ou Word — 10 Mo max.', save: 'Enregistrer', cancel: 'Annuler', delete: 'Supprimer',
    edit: 'Modifier', open: 'Ouvrir', saving: 'Enregistrement…', confirmDelete: 'Supprimer ce devoir ?',
    upcoming: 'À venir', past: 'Passés', noHomework: 'Aucun devoir pour le moment', noHomeworkHint: 'Les devoirs publiés apparaîtront ici.',
    noClasses: "Aucune classe dans votre emploi du temps.", due: 'Pour le', today: "Aujourd'hui", tomorrow: 'Demain',
    fileTooBig: 'Fichier trop lourd (10 Mo max.).', error: "Une erreur s'est produite. Réessayez.", by: 'par',
    allGroups: 'Toutes les classes', from: 'Du', to: 'au', teacher: 'Enseignant', count: 'devoir(s)',
    // grades
    tests: 'Contrôles', newTest: 'Nouveau contrôle', testTitle: 'Intitulé', testTitlePh: 'Ex. : Contrôle 1',
    date: 'Date', semester: 'Semestre', s1: 'Semestre 1', s2: 'Semestre 2', coefficient: 'Coefficient', outOf: 'Noté sur',
    draft: 'Brouillon', published: 'Publié', publish: 'Publier aux parents', unpublish: 'Retirer la publication',
    confirmPublish: 'Publier ces notes ? Les parents pourront les voir.', confirmDeleteTest: 'Supprimer ce contrôle et ses notes ?',
    student: 'Élève', score: 'Note', absent: 'Absent', comment: 'Remarque', classAvg: 'Moyenne de la classe',
    min: 'Min', max: 'Max', average: 'Moyenne', generalAvg: 'Moyenne générale', noTests: 'Aucun contrôle pour le moment',
    noTestsHint: 'Créez un contrôle puis saisissez les notes.', noGrades: 'Aucune note publiée pour le moment',
    noGradesHint: 'Les notes apparaîtront ici dès que les enseignants les publient.', back: 'Retour',
    savedOk: 'Notes enregistrées', invalidScore: 'Note invalide', schoolYear: 'Année scolaire', entered: 'notes saisies',
    lockedTitle: 'Notes des contrôles', lockedText: 'Le suivi des notes (saisie par les enseignants, consultation par les parents, moyennes par matière) est inclus dans les plans Growth et Premium.',
    lockedCta: 'Passer à Growth', lockedTeacher: "Les notes ne sont pas activées pour votre établissement. Contactez la direction.",
    exportExcel: 'Exporter Excel', byGroup: 'Moyennes par classe', subjectsAvg: 'Moyennes par matière', evaluations: 'contrôle(s)',
    noData: 'Aucune donnée', chooseGroup: 'Choisissez une classe', yourChildGrades: 'Notes', coefShort: 'coef.',
  },
  en: {
    homework: 'Homework', grades: 'Grades', newHomework: 'New homework', editHomework: 'Edit homework',
    klass: 'Class', subject: 'Subject', title: 'Title', titlePh: 'e.g. Exercises 1–5, page 42',
    instructions: 'Instructions (optional)', dueDate: 'Due on', attachment: 'Attachment (optional)',
    attachHint: 'PDF, photo or Word — 10 MB max.', save: 'Save', cancel: 'Cancel', delete: 'Delete',
    edit: 'Edit', open: 'Open', saving: 'Saving…', confirmDelete: 'Delete this homework?',
    upcoming: 'Upcoming', past: 'Past', noHomework: 'No homework yet', noHomeworkHint: 'Homework will appear here.',
    noClasses: 'No classes in your timetable.', due: 'Due', today: 'Today', tomorrow: 'Tomorrow',
    fileTooBig: 'File too large (10 MB max).', error: 'Something went wrong. Please try again.', by: 'by',
    allGroups: 'All classes', from: 'From', to: 'to', teacher: 'Teacher', count: 'homework',
    tests: 'Tests', newTest: 'New test', testTitle: 'Name', testTitlePh: 'e.g. Test 1',
    date: 'Date', semester: 'Semester', s1: 'Semester 1', s2: 'Semester 2', coefficient: 'Coefficient', outOf: 'Out of',
    draft: 'Draft', published: 'Published', publish: 'Publish to parents', unpublish: 'Unpublish',
    confirmPublish: 'Publish these grades? Parents will be able to see them.', confirmDeleteTest: 'Delete this test and its grades?',
    student: 'Student', score: 'Grade', absent: 'Absent', comment: 'Comment', classAvg: 'Class average',
    min: 'Min', max: 'Max', average: 'Average', generalAvg: 'Overall average', noTests: 'No tests yet',
    noTestsHint: 'Create a test, then enter the grades.', noGrades: 'No published grades yet',
    noGradesHint: 'Grades will appear here as soon as teachers publish them.', back: 'Back',
    savedOk: 'Grades saved', invalidScore: 'Invalid grade', schoolYear: 'School year', entered: 'grades entered',
    lockedTitle: 'Test grades', lockedText: 'Grade tracking (entered by teachers, viewed by parents, averages per subject) is included in the Growth and Premium plans.',
    lockedCta: 'Upgrade to Growth', lockedTeacher: 'Grades are not enabled for your school. Please contact the administration.',
    exportExcel: 'Export Excel', byGroup: 'Averages by class', subjectsAvg: 'Averages by subject', evaluations: 'test(s)',
    noData: 'No data', chooseGroup: 'Choose a class', yourChildGrades: 'Grades', coefShort: 'coef.',
  },
  ar: {
    homework: 'الواجبات', grades: 'النقط', newHomework: 'واجب جديد', editHomework: 'تعديل الواجب',
    klass: 'القسم', subject: 'المادة', title: 'العنوان', titlePh: 'مثال: التمارين 1 إلى 5 صفحة 42',
    instructions: 'التعليمات (اختياري)', dueDate: 'آخر أجل', attachment: 'مرفق (اختياري)',
    attachHint: 'PDF أو صورة أو Word — 10 ميغا كحد أقصى.', save: 'حفظ', cancel: 'إلغاء', delete: 'حذف',
    edit: 'تعديل', open: 'فتح', saving: 'جارٍ الحفظ…', confirmDelete: 'حذف هذا الواجب؟',
    upcoming: 'القادمة', past: 'السابقة', noHomework: 'لا توجد واجبات حالياً', noHomeworkHint: 'ستظهر الواجبات هنا.',
    noClasses: 'لا توجد أقسام في جدولك.', due: 'ليوم', today: 'اليوم', tomorrow: 'غداً',
    fileTooBig: 'الملف كبير جداً (10 ميغا كحد أقصى).', error: 'حدث خطأ. حاول مرة أخرى.', by: 'من طرف',
    allGroups: 'كل الأقسام', from: 'من', to: 'إلى', teacher: 'الأستاذ', count: 'واجب',
    tests: 'الفروض', newTest: 'فرض جديد', testTitle: 'العنوان', testTitlePh: 'مثال: الفرض 1',
    date: 'التاريخ', semester: 'الدورة', s1: 'الدورة 1', s2: 'الدورة 2', coefficient: 'المعامل', outOf: 'النقطة على',
    draft: 'مسودة', published: 'منشور', publish: 'نشر للآباء', unpublish: 'إلغاء النشر',
    confirmPublish: 'نشر هذه النقط؟ سيتمكن الآباء من رؤيتها.', confirmDeleteTest: 'حذف هذا الفرض ونقطه؟',
    student: 'التلميذ', score: 'النقطة', absent: 'غائب', comment: 'ملاحظة', classAvg: 'معدل القسم',
    min: 'الأدنى', max: 'الأعلى', average: 'المعدل', generalAvg: 'المعدل العام', noTests: 'لا توجد فروض حالياً',
    noTestsHint: 'أنشئ فرضاً ثم أدخل النقط.', noGrades: 'لا توجد نقط منشورة حالياً',
    noGradesHint: 'ستظهر النقط هنا بمجرد نشرها من طرف الأساتذة.', back: 'رجوع',
    savedOk: 'تم حفظ النقط', invalidScore: 'نقطة غير صحيحة', schoolYear: 'السنة الدراسية', entered: 'نقطة مدخلة',
    lockedTitle: 'نقط الفروض', lockedText: 'تتبع النقط (إدخال من طرف الأساتذة، اطلاع الآباء، المعدلات حسب المادة) متاح في باقتي Growth و Premium.',
    lockedCta: 'الترقية إلى Growth', lockedTeacher: 'النقط غير مفعلة في مؤسستكم. المرجو التواصل مع الإدارة.',
    exportExcel: 'تصدير Excel', byGroup: 'المعدلات حسب القسم', subjectsAvg: 'المعدلات حسب المادة', evaluations: 'فرض',
    noData: 'لا توجد بيانات', chooseGroup: 'اختر قسماً', yourChildGrades: 'النقط', coefShort: 'معامل',
  },
}

export const UPGRADE_WHATSAPP =
  'https://wa.me/212628395183?text=' + encodeURIComponent("Bonjour, je souhaite activer les notes des contrôles (plan Growth) sur Attendefy.")
