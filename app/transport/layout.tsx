// app/transport/layout.tsx — drivers and accompagnatrices only
import { requireAuth } from '@/lib/auth'

export default async function TransportLayout({ children }: { children: React.ReactNode }) {
  await requireAuth(['transport'])
  return <>{children}</>
}
