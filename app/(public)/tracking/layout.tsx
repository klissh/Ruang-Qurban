import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Lacak Hewan Qurban',
  description: 'Masukkan kode dari panitia untuk melihat tahap penyembelihan dan pengantaran hewan qurban Anda.',
}

export default function TrackingLayout({ children }: { children: React.ReactNode }) {
  return children
}
