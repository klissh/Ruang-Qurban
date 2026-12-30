import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { bacaInfoDaftar } from '@/lib/daftar'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { KARTU } from '@/components/ui/gaya'
import { paketAktif } from '@/lib/pendaftaran'
import { JENIS_PILIHAN } from '@/types'
import DaftarClient from './DaftarClient'

export const metadata: Metadata = {
  title: 'Pendaftaran Qurban',
  description: 'Formulir pendaftaran qurban online',
}
// Buka atau tutup pendaftaran harus langsung terlihat
export const dynamic = 'force-dynamic'

export default async function DaftarPage({ params }: { params: Promise<{ slug: string }> }) {
  // DB mati melempar LayananOfflineError dan tampil lewat app/error.tsx, bukan sebagai 404
  const hasil = await bacaInfoDaftar((await params).slug)
  if (!hasil) notFound()
  const { info } = hasil
  const paket = JENIS_PILIHAN.filter((j) => paketAktif(info, j))

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-xl items-center gap-3 py-2 pl-4 pr-2">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1">
            <Image src="/logo.png" alt="" width={40} height={40} className="h-full w-full object-contain" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">Pendaftaran Qurban Online{info.periode_aktif && ` ${info.periode_aktif.tahun}`}</p>
            <p className="break-words text-sm font-extrabold text-heading">{info.nama}</p>
          </div>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-10 pt-5">
        {info.pendaftaran_dibuka && info.periode_aktif && paket.length > 0 ? <DaftarClient info={info} paket={paket} /> : (
          <section className={`${KARTU} px-5 py-10 text-center`}>
            <h1 className="text-xl font-extrabold text-heading">Pendaftaran Sedang Ditutup</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm text-body">
              {info.nama} belum membuka atau sudah menutup pendaftaran qurban online. Silakan hubungi panitia masjid untuk informasi lebih lanjut.
            </p>
          </section>
        )}
      </main>
    </div>
  )
}
