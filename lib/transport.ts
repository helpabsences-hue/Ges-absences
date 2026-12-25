// lib/transport.ts — school transport: types, translations and helpers
// (director page, accompagnatrice phone screen, parent section)

export type Lang = 'fr' | 'en' | 'ar'
export type Direction = 'morning' | 'evening'
export type CheckStatus = 'boarded' | 'dropped' | 'absent'
export type IncidentKind = 'delay' | 'breakdown' | 'accident' | 'behaviour' | 'other'

export interface Vehicle {
  id: string; name: string; plate: string | null; seats: number
  insurance_until: string | null; technical_until: string | null; authorization_until: string | null
  notes: string | null; archived_at: string | null
}
export interface Circuit {
  id: string; name: string; vehicle_id: string | null; driver_id: string | null; attendant_id: string | null
  monthly_fee: number; archived_at: string | null
}
export interface Stop {
  id: string; circuit_id: string; name: string; position: number
  morning_time: string | null; evening_time: string | null; archived_at: string | null
}
export interface Assignment {
  student_id: string; circuit_id: string; morning_stop_id: string | null; evening_stop_id: string | null
  monthly_fee: number | null
  created_at?: string
}
export interface TransportStaff { id: string; name: string; email: string; phone: string | null; archived_at: string | null }
export interface TStudent {
  id: string; name: string; group_id: string | null; massar_code: string | null
  parent_name: string | null; parent_phone: string | null
}
export interface Trip {
  id: string; circuit_id: string; trip_date: string; direction: Direction
  status: 'in_progress' | 'done'; started_at: string; ended_at: string | null
}
export interface Check { trip_id: string; student_id: string; status: CheckStatus; boarded_at: string | null; dropped_at: string | null }
export interface Incident {
  id: string; circuit_id: string; trip_id: string | null; kind: IncidentKind; delay_minutes: number | null
  message: string; student_id: string | null; created_by: string | null; created_at: string
}
export interface Notice { id: string; student_id: string; notice_date: string; direction: Direction | 'both'; note: string | null }
export interface RosterRow {
  student_id: string; student_name: string; group_name: string | null
  stop_id: string | null; stop_name: string | null; stop_position: number | null; stop_time: string | null
  parent_name: string | null; parent_phone: string | null
  status: CheckStatus | null; boarded_at: string | null; dropped_at: string | null
  notice: string | null
}

export const VEHICLE_COLUMNS = 'id, name, plate, seats, insurance_until, technical_until, authorization_until, notes, archived_at'
export const CIRCUIT_COLUMNS = 'id, name, vehicle_id, driver_id, attendant_id, monthly_fee, archived_at'
export const STOP_COLUMNS    = 'id, circuit_id, name, position, morning_time, evening_time, archived_at'
export const ASSIGN_COLUMNS  = 'student_id, circuit_id, morning_stop_id, evening_stop_id, monthly_fee, created_at'
export const INCIDENT_COLUMNS = 'id, circuit_id, trip_id, kind, delay_minutes, message, student_id, created_by, created_at'

// '07:30:00' → '07:30'
export const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')

// Time of day of a timestamp, in the browser's time zone
export function clock(ts: string | null | undefined, lang: Lang): string {
  if (!ts) return ''
  return new Date(ts).toLocaleTimeString(lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })
}

// Default direction for "now": morning until 12:00
export const nowDirection = (d = new Date()): Direction => (d.getHours() < 12 ? 'morning' : 'evening')

// Document expiry: expired / soon (≤ 30 days) / ok / unknown
export type Expiry = 'expired' | 'soon' | 'ok' | 'none'
export function expiry(date: string | null, today = new Date()): Expiry {
  if (!date) return 'none'
  const d = new Date(date + 'T23:59:59')
  const days = (d.getTime() - today.getTime()) / 86_400_000
  return days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok'
}
export const DOCS = ['insurance_until', 'technical_until', 'authorization_until'] as const
export type DocKey = typeof DOCS[number]

// Vehicles with at least one document expired or due within 30 days
export function vehicleAlerts(vs: Vehicle[]): { vehicle: Vehicle; doc: DocKey; state: 'expired' | 'soon' }[] {
  const out: { vehicle: Vehicle; doc: DocKey; state: 'expired' | 'soon' }[] = []
  vs.filter(v => !v.archived_at).forEach(v => DOCS.forEach(doc => {
    const e = expiry(v[doc])
    if (e === 'expired' || e === 'soon') out.push({ vehicle: v, doc, state: e })
  }))
  return out.sort((a, b) => (a.state === b.state ? 0 : a.state === 'expired' ? -1 : 1))
}

export function feeOf(a: Assignment, c: Circuit | undefined): number {
  return a.monthly_fee ?? c?.monthly_fee ?? 0
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

// Printable list of a circuit for the driver: stops in order, students, class, parent phone
export function printCircuitList(opts: {
  lang: Lang; schoolName: string; circuit: Circuit; vehicle?: Vehicle; driver?: TransportStaff; attendant?: TransportStaff
  stops: Stop[]; assignments: Assignment[]; students: Record<string, TStudent>; groupName: Record<string, string>
}) {
  const { lang, schoolName, circuit, vehicle, driver, attendant, stops, assignments, students, groupName } = opts
  const t = T[lang]
  const rtl = lang === 'ar'
  const ordered = [...stops].filter(s => !s.archived_at).sort((a, b) => a.position - b.position)
  const section = (dir: Direction) => {
    const key = dir === 'morning' ? 'morning_stop_id' : 'evening_stop_id'
    const stopsDir = dir === 'morning' ? ordered : [...ordered].reverse()
    const noStop = assignments.filter(a => !a[key] || !ordered.some(s => s.id === a[key]))
    const block = (title: string, time: string, list: Assignment[]) => list.length === 0 ? '' : `
      <tr class="stop"><td colspan="4">${esc(title)}${time ? ` <span class="time"><bdi dir="ltr">${esc(time)}</bdi></span>` : ''}</td></tr>
      ${list.map(a => {
        const s = students[a.student_id]
        return `<tr><td class="box"></td><td>${esc(s?.name ?? '')}</td><td>${esc(groupName[s?.group_id ?? ''] ?? '')}</td>
                <td><bdi dir="ltr">${esc(s?.parent_phone ?? '')}</bdi> ${esc(s?.parent_name ?? '')}</td></tr>`
      }).join('')}`
    const rows = stopsDir.map(st => block(st.name, hm(dir === 'morning' ? st.morning_time : st.evening_time),
      assignments.filter(a => a[key] === st.id))).join('') + block(t.noStop, '', noStop)
    return `<h2>${esc(dir === 'morning' ? t.morning : t.evening)}</h2>
      <table><thead><tr><th style="width:28px">✓</th><th>${esc(t.student)}</th><th>${esc(t.group)}</th><th>${esc(t.parentPhone)}</th></tr></thead>
      <tbody>${rows || `<tr><td colspan="4">${esc(t.noStudents)}</td></tr>`}</tbody></table>`
  }
  const html = `<!doctype html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(circuit.name)}</title>
<style>
 body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;margin:0;padding:24px}
 h1{font-size:20px;margin:0 0 4px;color:#1e40af} h2{font-size:15px;margin:22px 0 8px}
 .meta{font-size:12px;color:#475569;line-height:1.7}
 table{width:100%;border-collapse:collapse;font-size:12px} th,td{padding:6px;border-bottom:1px solid #e2e8f0;text-align:${rtl ? 'right' : 'left'}}
 th{background:#f1f5f9;color:#475569} tr.stop td{background:#eff6ff;font-weight:bold;color:#1e3a8a} .time{color:#475569;font-weight:normal}
 td.box{width:28px} td.box:before{content:'';display:inline-block;width:14px;height:14px;border:1px solid #64748b;border-radius:3px}
 .btn{display:block;margin:18px auto 0;padding:10px 24px;background:#1e40af;color:#fff;border:0;border-radius:8px;font-size:14px;cursor:pointer}
 @media print{body{padding:0}.btn{display:none} h2{page-break-after:avoid}}
</style></head><body>
<div class="meta">${esc(schoolName)}</div><h1>${esc(t.circuit)} : ${esc(circuit.name)}</h1>
<div class="meta">
 ${vehicle ? `${esc(t.vehicle)} : ${esc(vehicle.name)} ${vehicle.plate ? `(<bdi dir="ltr">${esc(vehicle.plate)}</bdi>)` : ''}<br>` : ''}
 ${driver ? `${esc(t.driver)} : ${esc(driver.name)} <bdi dir="ltr">${esc(driver.phone ?? '')}</bdi><br>` : ''}
 ${attendant ? `${esc(t.attendant)} : ${esc(attendant.name)} <bdi dir="ltr">${esc(attendant.phone ?? '')}</bdi><br>` : ''}
 ${esc(t.students)} : ${assignments.length}
</div>
${section('morning')}${section('evening')}
<button class="btn" onclick="window.print()">${esc(t.printSave)}</button>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.open(); w.document.write(html); w.document.close()
  return true
}

// ── Translations ──────────────────────────────────────────
export const T: Record<Lang, Record<string, string>> = {
  fr: {
    title: 'Transport scolaire', subtitle: 'Circuits, arrêts, véhicules et suivi du jour',
    tabToday: 'Aujourd’hui', tabCircuits: 'Circuits', tabStudents: 'Élèves', tabVehicles: 'Véhicules', tabStaff: 'Personnel', tabFees: 'Frais',
    circuit: 'Circuit', circuits: 'Circuits', vehicle: 'Véhicule', vehicles: 'Véhicules', driver: 'Chauffeur', attendant: 'Accompagnatrice',
    student: 'Élève', students: 'Élèves', group: 'Classe', parentPhone: 'Téléphone parent', stop: 'Arrêt', stops: 'Arrêts',
    morning: 'Matin (aller)', evening: 'Soir (retour)', morningShort: 'Matin', eveningShort: 'Soir',
    noStop: 'Sans arrêt', noStudents: 'Aucun élève', none: '—', choose: 'Choisir…', all: 'Tous',
    add: 'Ajouter', save: 'Enregistrer', cancel: 'Annuler', close: 'Fermer', edit: 'Modifier', archive: 'Archiver', remove: 'Retirer',
    print: 'Imprimer la liste', printSave: 'Imprimer / Enregistrer en PDF', popup: 'Autorisez les fenêtres pop-up pour imprimer.',
    newCircuit: 'Nouveau circuit', circuitName: 'Nom du circuit', circuitNamePh: 'Ex. : Hay Riad', monthlyFee: 'Frais mensuels (MAD)',
    seats: 'Places', plate: 'Immatriculation', insurance: 'Assurance', technical: 'Visite technique', authorization: 'Autorisation de transport',
    validUntil: 'Valable jusqu’au', notes: 'Notes', newVehicle: 'Nouveau véhicule', vehicleName: 'Nom', vehicleNamePh: 'Ex. : Bus 1, Minibus Hyundai',
    expired: 'Expiré', soon: 'À renouveler', ok: 'Valide', missing: 'Date non renseignée',
    docsAlert: 'Documents à renouveler', docsAlertHint: 'expiré ou expire dans moins de 30 jours',
    overCapacity: 'Plus d’élèves que de places', addStop: 'Ajouter un arrêt', stopName: 'Nom de l’arrêt', stopNamePh: 'Ex. : Mosquée Hay Riad',
    morningTime: 'Heure matin', eveningTime: 'Heure soir', up: 'Monter', down: 'Descendre',
    noCircuits: 'Aucun circuit. Créez votre premier circuit avec ses arrêts.', noVehicles: 'Aucun véhicule.',
    noStaff: 'Aucun chauffeur ni accompagnatrice. Invitez-les depuis Invitations (rôle « Transport »).', inviteStaff: 'Inviter du personnel',
    phone: 'Téléphone', staffHint: 'Chauffeurs et accompagnatrices : ils voient uniquement leur circuit, sur leur téléphone.',
    transportOnly: 'Seulement les élèves transportés', search: 'Rechercher un élève…', customFee: 'Tarif propre', notTransported: 'Pas de transport',
    assigned: 'élève(s) transporté(s)', saved: 'Enregistré', error: 'Erreur',
    notStarted: 'Pas commencé', inProgress: 'En cours', done: 'Terminé',
    boarded: 'Monté', dropped: 'Déposé', absent: 'Absent', pending: 'À cocher',
    notices: 'Ne prend pas le bus', incidents: 'Incidents', noIncidents: 'Aucun incident aujourd’hui.',
    boardedAbsentClass: 'Monté dans le bus mais absent en classe', boardedAbsentHint: 'À vérifier tout de suite avec l’accompagnatrice.',
    refresh: 'Actualiser', lastUpdate: 'Mis à jour à',
    kind_delay: 'Retard', kind_breakdown: 'Panne', kind_accident: 'Accident', kind_behaviour: 'Comportement', kind_other: 'Autre',
    minutes: 'min', reportIncident: 'Signaler un incident', message: 'Message', delayMinutes: 'Retard (minutes)', send: 'Envoyer',
    fees: 'Frais de transport', schoolYear: 'Année scolaire', collect: 'Encaisser', amount: 'Montant (MAD)', method: 'Mode',
    cash: 'Espèces', virement: 'Virement', cheque: 'Chèque', date: 'Date', note: 'Note', months: 'Mois', selectMonths: 'Choisissez au moins un mois.',
    enterAmount: 'Entrez un montant.', alreadyPaid: 'Un de ces mois est déjà payé.', unpaid: 'Impayés', receipts: 'Reçus', receipt: 'Reçu',
    totalCollected: 'Encaissé', remind: 'Rappel WhatsApp', perMonth: '/mois', archived: 'Archivé',
    remindMsg: 'Bonjour {parent}, nous vous rappelons que les frais de transport de {student} pour {months} ({amount}) restent à régler. Merci. — {school}',
    confirmArchive: 'Archiver ?', archiveVehicleMsg: 'Le véhicule ne sera plus proposé. Son historique est conservé.',
    archiveCircuitMsg: 'Le circuit disparaît des listes et les élèves sont retirés du transport. L’historique des trajets est conservé.',
    archiveStaffMsg: 'Son compte est désactivé. L’historique des trajets est conservé.',
    removeStopMsg: 'L’arrêt est retiré du circuit. Les élèves qui l’utilisaient passent « sans arrêt ».',
    needStops: 'Ajoutez les arrêts du circuit pour pouvoir y placer les élèves.',
  },
  en: {
    title: 'School transport', subtitle: 'Routes, stops, vehicles and today’s trips',
    tabToday: 'Today', tabCircuits: 'Routes', tabStudents: 'Students', tabVehicles: 'Vehicles', tabStaff: 'Staff', tabFees: 'Fees',
    circuit: 'Route', circuits: 'Routes', vehicle: 'Vehicle', vehicles: 'Vehicles', driver: 'Driver', attendant: 'Bus assistant',
    student: 'Student', students: 'Students', group: 'Class', parentPhone: 'Parent phone', stop: 'Stop', stops: 'Stops',
    morning: 'Morning (to school)', evening: 'Evening (home)', morningShort: 'Morning', eveningShort: 'Evening',
    noStop: 'No stop', noStudents: 'No students', none: '—', choose: 'Choose…', all: 'All',
    add: 'Add', save: 'Save', cancel: 'Cancel', close: 'Close', edit: 'Edit', archive: 'Archive', remove: 'Remove',
    print: 'Print list', printSave: 'Print / Save as PDF', popup: 'Allow pop-ups to print.',
    newCircuit: 'New route', circuitName: 'Route name', circuitNamePh: 'e.g. Hay Riad', monthlyFee: 'Monthly fee (MAD)',
    seats: 'Seats', plate: 'Plate number', insurance: 'Insurance', technical: 'Technical inspection', authorization: 'Transport licence',
    validUntil: 'Valid until', notes: 'Notes', newVehicle: 'New vehicle', vehicleName: 'Name', vehicleNamePh: 'e.g. Bus 1, Hyundai minibus',
    expired: 'Expired', soon: 'Renew soon', ok: 'Valid', missing: 'No date',
    docsAlert: 'Documents to renew', docsAlertHint: 'expired or expiring within 30 days',
    overCapacity: 'More students than seats', addStop: 'Add a stop', stopName: 'Stop name', stopNamePh: 'e.g. Hay Riad mosque',
    morningTime: 'Morning time', eveningTime: 'Evening time', up: 'Up', down: 'Down',
    noCircuits: 'No routes yet. Create your first route with its stops.', noVehicles: 'No vehicles.',
    noStaff: 'No drivers or bus assistants yet. Invite them from Invitations (role “Transport”).', inviteStaff: 'Invite staff',
    phone: 'Phone', staffHint: 'Drivers and bus assistants only see their own route, on their phone.',
    transportOnly: 'Only students using transport', search: 'Search a student…', customFee: 'Own fee', notTransported: 'No transport',
    assigned: 'student(s) using transport', saved: 'Saved', error: 'Error',
    notStarted: 'Not started', inProgress: 'In progress', done: 'Done',
    boarded: 'On board', dropped: 'Dropped off', absent: 'Absent', pending: 'To check',
    notices: 'Not taking the bus', incidents: 'Incidents', noIncidents: 'No incidents today.',
    boardedAbsentClass: 'Got on the bus but absent in class', boardedAbsentHint: 'Check right away with the bus assistant.',
    refresh: 'Refresh', lastUpdate: 'Updated at',
    kind_delay: 'Delay', kind_breakdown: 'Breakdown', kind_accident: 'Accident', kind_behaviour: 'Behaviour', kind_other: 'Other',
    minutes: 'min', reportIncident: 'Report an incident', message: 'Message', delayMinutes: 'Delay (minutes)', send: 'Send',
    fees: 'Transport fees', schoolYear: 'School year', collect: 'Collect', amount: 'Amount (MAD)', method: 'Method',
    cash: 'Cash', virement: 'Transfer', cheque: 'Cheque', date: 'Date', note: 'Note', months: 'Months', selectMonths: 'Choose at least one month.',
    enterAmount: 'Enter an amount.', alreadyPaid: 'One of these months is already paid.', unpaid: 'Unpaid', receipts: 'Receipts', receipt: 'Receipt',
    totalCollected: 'Collected', remind: 'WhatsApp reminder', perMonth: '/month', archived: 'Archived',
    remindMsg: 'Hello {parent}, this is a reminder that the transport fees of {student} for {months} ({amount}) are still due. Thank you. — {school}',
    confirmArchive: 'Archive?', archiveVehicleMsg: 'The vehicle will no longer be offered. Its history is kept.',
    archiveCircuitMsg: 'The route disappears from lists and its students are removed from transport. Trip history is kept.',
    archiveStaffMsg: 'Their account is disabled. Trip history is kept.',
    removeStopMsg: 'The stop is removed from the route. Students who used it become “no stop”.',
    needStops: 'Add the route’s stops to place students on it.',
  },
  ar: {
    title: 'النقل المدرسي', subtitle: 'الخطوط والمحطات والحافلات وتتبع اليوم',
    tabToday: 'اليوم', tabCircuits: 'الخطوط', tabStudents: 'التلاميذ', tabVehicles: 'الحافلات', tabStaff: 'الطاقم', tabFees: 'الواجبات',
    circuit: 'الخط', circuits: 'الخطوط', vehicle: 'الحافلة', vehicles: 'الحافلات', driver: 'السائق', attendant: 'المرافقة',
    student: 'التلميذ', students: 'التلاميذ', group: 'القسم', parentPhone: 'هاتف ولي الأمر', stop: 'المحطة', stops: 'المحطات',
    morning: 'الصباح (الذهاب)', evening: 'المساء (العودة)', morningShort: 'الصباح', eveningShort: 'المساء',
    noStop: 'بدون محطة', noStudents: 'لا يوجد تلاميذ', none: '—', choose: 'اختر…', all: 'الكل',
    add: 'إضافة', save: 'حفظ', cancel: 'إلغاء', close: 'إغلاق', edit: 'تعديل', archive: 'أرشفة', remove: 'إزالة',
    print: 'طباعة اللائحة', printSave: 'طباعة / حفظ PDF', popup: 'اسمح بالنوافذ المنبثقة للطباعة.',
    newCircuit: 'خط جديد', circuitName: 'اسم الخط', circuitNamePh: 'مثال: حي الرياض', monthlyFee: 'الواجب الشهري (درهم)',
    seats: 'المقاعد', plate: 'رقم التسجيل', insurance: 'التأمين', technical: 'الفحص التقني', authorization: 'رخصة النقل',
    validUntil: 'صالح إلى غاية', notes: 'ملاحظات', newVehicle: 'حافلة جديدة', vehicleName: 'الاسم', vehicleNamePh: 'مثال: الحافلة 1',
    expired: 'منتهي', soon: 'يجب التجديد', ok: 'صالح', missing: 'بدون تاريخ',
    docsAlert: 'وثائق يجب تجديدها', docsAlertHint: 'منتهية أو تنتهي خلال 30 يوماً',
    overCapacity: 'عدد التلاميذ أكبر من المقاعد', addStop: 'إضافة محطة', stopName: 'اسم المحطة', stopNamePh: 'مثال: مسجد حي الرياض',
    morningTime: 'ساعة الصباح', eveningTime: 'ساعة المساء', up: 'أعلى', down: 'أسفل',
    noCircuits: 'لا توجد خطوط. أنشئ أول خط مع محطاته.', noVehicles: 'لا توجد حافلات.',
    noStaff: 'لا يوجد سائقون أو مرافقات. ادعهم من صفحة الدعوات (دور «النقل»).', inviteStaff: 'دعوة الطاقم',
    phone: 'الهاتف', staffHint: 'السائقون والمرافقات يرون خطهم فقط، على هاتفهم.',
    transportOnly: 'التلاميذ المستفيدون من النقل فقط', search: 'ابحث عن تلميذ…', customFee: 'واجب خاص', notTransported: 'بدون نقل',
    assigned: 'تلميذ(ة) يستفيد من النقل', saved: 'تم الحفظ', error: 'خطأ',
    notStarted: 'لم تبدأ', inProgress: 'جارية', done: 'انتهت',
    boarded: 'صعد', dropped: 'نزل', absent: 'غائب', pending: 'للتأشير',
    notices: 'لن يركب الحافلة', incidents: 'الحوادث', noIncidents: 'لا توجد حوادث اليوم.',
    boardedAbsentClass: 'صعد الحافلة لكنه غائب في القسم', boardedAbsentHint: 'تحقق فوراً مع المرافقة.',
    refresh: 'تحديث', lastUpdate: 'آخر تحديث',
    kind_delay: 'تأخر', kind_breakdown: 'عطل', kind_accident: 'حادثة', kind_behaviour: 'سلوك', kind_other: 'آخر',
    minutes: 'د', reportIncident: 'الإبلاغ عن حادث', message: 'الرسالة', delayMinutes: 'التأخر (بالدقائق)', send: 'إرسال',
    fees: 'واجبات النقل', schoolYear: 'السنة الدراسية', collect: 'استخلاص', amount: 'المبلغ (درهم)', method: 'طريقة الأداء',
    cash: 'نقداً', virement: 'تحويل', cheque: 'شيك', date: 'التاريخ', note: 'ملاحظة', months: 'الأشهر', selectMonths: 'اختر شهراً واحداً على الأقل.',
    enterAmount: 'أدخل المبلغ.', alreadyPaid: 'أحد هذه الأشهر مؤدى مسبقاً.', unpaid: 'غير مؤدى', receipts: 'الوصولات', receipt: 'وصل',
    totalCollected: 'المستخلص', remind: 'تذكير واتساب', perMonth: '/شهر', archived: 'مؤرشف',
    remindMsg: 'السلام عليكم {parent}، نذكركم بأن واجبات النقل الخاصة بـ {student} عن {months} ({amount}) لم تؤدَّ بعد. شكراً. — {school}',
    confirmArchive: 'أرشفة؟', archiveVehicleMsg: 'لن تظهر الحافلة في الاختيارات. يتم الاحتفاظ بتاريخها.',
    archiveCircuitMsg: 'يختفي الخط من اللوائح ويُزال تلاميذه من النقل. يتم الاحتفاظ بتاريخ الرحلات.',
    archiveStaffMsg: 'يتم تعطيل حسابه. يتم الاحتفاظ بتاريخ الرحلات.',
    removeStopMsg: 'تُزال المحطة من الخط. التلاميذ الذين يستعملونها يصبحون «بدون محطة».',
    needStops: 'أضف محطات الخط لتتمكن من وضع التلاميذ فيها.',
  },
}
