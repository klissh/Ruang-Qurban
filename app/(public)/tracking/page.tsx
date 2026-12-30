import type { Metadata } from 'next'
import { Suspense } from 'react'
import TrackingClient from './TrackingClient'

export const metadata: Metadata = { title: 'Lacak Hewan Qurban', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default function TrackingPage() {
  return (
    <Suspense fallback={null}>
      <TrackingClient />
    </Suspense>
  )
}
