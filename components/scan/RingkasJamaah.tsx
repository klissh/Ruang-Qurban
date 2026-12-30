import { MapPin, Phone } from 'lucide-react'
import LencanaPermintaan from '@/components/permintaan/LencanaPermintaan'
import { LencanaMetode } from '@/components/station/bagian'
import type { JamaahQr } from '@/types'

/** Kartu hasil pindai satu jamaah; tombol aksinya di children. */
export default function RingkasJamaah({ jamaah, children }: { jamaah: JamaahQr; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="font-mono text-xl font-extrabold text-heading">{jamaah.kode_jamaah}</p>
          <LencanaMetode metode={jamaah.metode_ambil} />
        </div>
        <p className="break-words text-lg font-bold leading-snug text-heading">{jamaah.nama_lengkap}</p>
        {jamaah.atas_nama && <p className="text-sm text-muted">a.n. {jamaah.atas_nama}</p>}
      </div>
      {jamaah.alamat_lengkap && <p className="flex items-start gap-1.5 text-sm text-body"><MapPin size={15} aria-hidden className="mt-0.5 flex-shrink-0" /><span className="min-w-0 break-words">{jamaah.alamat_lengkap}</span></p>}
      {jamaah.no_hp && <p className="flex items-center gap-1.5 text-sm text-body"><Phone size={15} aria-hidden />{jamaah.no_hp}</p>}
      <LencanaPermintaan daftar={jamaah.permintaan} />
      {jamaah.catatan_khusus && <p className="break-words rounded-xl border border-(--proses-line) bg-(--proses-soft) px-3 py-2 text-sm font-bold text-(--proses)">Catatan: {jamaah.catatan_khusus}</p>}
      {children}
    </div>
  )
}
