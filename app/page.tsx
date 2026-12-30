import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { QrCode, ScanLine, Truck, Wallet } from 'lucide-react'
import { loadSesi } from '@/lib/access'
import TombolDemo from '@/components/TombolDemo'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { KARTU, TOMBOL } from '@/components/ui/gaya'

const LANGKAH = [
  { ikon: Wallet,   judul: 'Pendaftaran & Pembayaran', isi: 'Jamaah daftar online, bendahara memeriksa.' },
  { ikon: ScanLine, judul: 'Check-In Hewan',           isi: 'Hewan yang tiba dicek dan diberi nametag.' },
  { ikon: QrCode,   judul: 'Station Sembelih & QR',    isi: '10 tahap sampai kantong berlabel nama.' },
  { ikon: Truck,    judul: 'Pengantaran & Tracking',   isi: 'Keluarga memantau dari HP masing-masing.' },
]

export default async function RootPage() {
  const { status, access } = await loadSesi()
  if (status === 'tanpa_workspace') redirect('/waiting')
  if (access && !access.workspace.is_demo) redirect(`/w/${access.workspace.slug}`)

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2.5 py-2 pl-4 pr-2 sm:px-6">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1">
          <Image src="/logo.png" alt="" width={40} height={40} priority className="h-full w-full object-contain" />
        </span>
        <p className="flex-1 font-extrabold tracking-tight text-heading">Ruang Qurban</p>
        <ThemeToggle />
        <Link href="/login" className={TOMBOL.sekunder}>Masuk</Link>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 content-center items-center gap-6 px-4 pb-6 pt-3 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-14 lg:pb-14">
        <div>
          <h1 className="text-balance text-[1.75rem] font-extrabold leading-[1.15] tracking-tight text-heading sm:text-4xl lg:text-5xl">
            Panitia qurban bekerja dari satu layar, jamaah memantau dari satu kode.
          </h1>
          <p className="mt-3 max-w-xl text-pretty text-sm text-body sm:text-base lg:mt-5 lg:text-lg">
            Ruang Qurban membantu panitia masjid mencatat pendaftaran, penyembelihan, dan pengantaran qurban tanpa kertas yang tercecer.
          </p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-start lg:mt-8">
            <TombolDemo label={access ? 'Lanjutkan Demo Dashboard' : 'Coba Demo Dashboard (1-Klik)'} />
            <Link href="/tracking" className={`${TOMBOL.sekunder} min-h-13 whitespace-nowrap px-5 text-base`}>Lacak Hewan Qurban</Link>
          </div>
          <p className="mt-1.5 text-sm text-muted">
            Pengurus masjid?{' '}
            <Link href="/register/workspace" className="inline-flex min-h-11 items-center font-semibold text-primary-text underline">Daftarkan Masjid</Link>
          </p>
        </div>

        <section aria-labelledby="judul-alur" className={`${KARTU} px-4 py-3 sm:p-6`}>
          <h2 id="judul-alur" className="text-sm font-bold text-heading sm:text-base">Alur satu hewan qurban</h2>
          <ol className="mt-2 sm:mt-4">
            {LANGKAH.map(({ ikon: Ikon, judul, isi }, i) => (
              <li key={judul} className="group relative flex gap-3 pb-3 last:pb-0 sm:gap-4 sm:pb-6">
                {/* Garis penghubung antar langkah, berhenti di langkah terakhir */}
                <span aria-hidden className="absolute bottom-0 left-[1.1875rem] top-10 w-0.5 bg-(--primary-line) group-last:hidden" />
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-primary-line bg-primary-soft text-primary-text">
                  <Ikon size={18} aria-hidden />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-heading sm:text-base">{i + 1}. {judul}</h3>
                  <p className="text-xs text-body sm:text-sm">{isi}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  )
}
