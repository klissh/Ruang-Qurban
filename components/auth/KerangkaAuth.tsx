import Image from 'next/image'
import Link from 'next/link'
import ThemeToggle from '@/components/ui/ThemeToggle'
import { KARTU } from '@/components/ui/gaya'

export const TAUTAN = 'inline-flex min-h-11 items-center font-semibold text-primary-text underline'

/** Bingkai bersama halaman akun: logo, judul, kartu isi, lalu tautan di bawahnya. */
export default function KerangkaAuth({ judul, keterangan, kaki, children }: {
  judul: string; keterangan?: React.ReactNode; kaki?: React.ReactNode; children: React.ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <div className="flex justify-end p-2"><ThemeToggle /></div>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-14">
        <Link href="/" className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-white p-2">
          <Image src="/logo.png" alt="Ruang Qurban, ke halaman depan" width={64} height={64} priority className="h-full w-full object-contain" />
        </Link>
        <h1 className="mt-4 text-center text-2xl font-extrabold tracking-tight text-heading">{judul}</h1>
        {keterangan && <p className="mx-auto mt-1.5 max-w-sm text-pretty text-center text-sm text-body">{keterangan}</p>}
        <div className={`${KARTU} mt-6 p-5 sm:p-7`}>{children}</div>
        {kaki && <div className="mt-3 text-center text-sm text-body">{kaki}</div>}
      </main>
    </div>
  )
}

export function Galat({ children }: { children: React.ReactNode }) {
  return children && (
    <div role="alert" className="rounded-xl border border-(--gagal-line) bg-gagal-soft px-4 py-3 text-sm text-gagal">{children}</div>
  )
}
