import Link from 'next/link'
import { JUDUL, KARTU, TOMBOL } from './gaya'

/** Tampilan halaman operasional saat belum ada periode aktif. */
export default function TanpaPeriode({ judul, slug, bisaBuat }: { judul: string; slug: string; bisaBuat: boolean }) {
  return (
    <div className="animate-slide-up">
      <h1 className={JUDUL}>{judul}</h1>
      <div className={`${KARTU} mt-5 px-6 py-12 text-center`}>
        <h2 className="text-lg font-bold text-heading">Tidak Ada Periode Aktif</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">
          {bisaBuat
            ? 'Buat periode baru di halaman Arsip untuk mulai mengisi data qurban tahun ini.'
            : 'Data akan muncul setelah Super Admin membuat periode baru.'}
        </p>
        {bisaBuat && <Link href={`/w/${slug}/arsip`} className={`${TOMBOL.utama} mt-5`}>Kelola Periode</Link>}
      </div>
    </div>
  )
}
