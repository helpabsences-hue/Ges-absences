// lib/pricing.ts — Attendefy pricing: a price PER STUDENT PER SCHOOL YEAR, by plan.
// Change the numbers here; the landing page (public/landing.html) has the same values in its script.
export const PRICE_PER_STUDENT: Record<string, number> = {
  starter: 30,   // MAD / student / year
  growth:  40,
  premium: 50,
}
export const priceOf = (plan: string | null | undefined) => PRICE_PER_STUDENT[plan ?? 'starter'] ?? PRICE_PER_STUDENT.starter
export const annualPrice = (plan: string | null | undefined, students: number) => priceOf(plan) * Math.max(0, students)
export const fmtMAD = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} MAD`
