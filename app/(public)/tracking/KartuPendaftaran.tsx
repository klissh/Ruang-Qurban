import { CheckCircle2, Clock, MessageCircle, XCircle } from 'lucide-react'
import { KARTU, TOMBOL } from '@/components/ui/gaya'
import { tautanWa } from '@/lib/lapangan'
import type { JenisPilihan, StatusDaftar } from '@/types'

const PAKET: Record<JenisPilihan, string> = { SAPI_A: 'Sapi Tipe A (patungan)', SAPI_B: 'Sapi Tipe B (penitipan)', KAMBING: 'Kambing' }
const TAMPILAN = {
  MENUNGGU: { Ikon: Clock, nada: 'border-(--proses-line) bg-(--proses-soft) text-(--proses)', judul: 'Menunggu Persetujuan Panitia', isi: 'Pendaftaran Anda sudah kami terima dengan baik. Panitia akan memeriksanya, dan halaman ini berubah sendiri setelah disetujui.' },
  DITOLAK: { Ikon: XCircle, nada: 'border-(--gagal-line) bg-gagal-soft text-gagal', judul: 'Pendaftaran Belum Bisa Diterima', isi: 'Mohon maaf, panitia belum bisa menerima pendaftaran ini. Silakan hubungi panitia bila ada yang ingin ditanyakan atau diperbaiki.' },
  DISETUJUI: { Ikon: CheckCircle2, nada: 'border-primary-line bg-primary-soft text-primary-text', judul: 'Pendaftaran Sudah Disetujui', isi: 'Data hewannya sedang diatur ulang oleh panitia, jadi belum bisa dilacak dari sini. Silakan hubungi panitia.' },
}

/** Status kode DFT yang belum punya hewan untuk dilacak. */
export default function KartuPendaftaran({ data, kode }: { data: StatusDaftar; kode: string }) {
  const { Ikon, nada, judul, isi } = TAMPILAN[data.status]
  const pesan = `Assalamu'alaikum, saya ingin menanyakan pendaftaran qurban di ${data.nama_masjid} dengan kode ${kode}.`
  return (
    <section role="status" className={`${KARTU} mx-auto max-w-[560px] p-5 text-base text-body sm:p-6`}>
      <div className={`rounded-xl border p-4 text-center ${nada}`}>
        <Ikon size={40} aria-hidden className="mx-auto" />
        <h2 className="mt-2 text-xl font-extrabold leading-tight">{judul}</h2>
        <p className="mt-1.5 font-mono font-bold">{kode}</p>
      </div>
      <p className="mt-4">{isi}</p>
      {data.status === 'DITOLAK' && data.alasan_tolak && (
        <p className="mt-3 whitespace-pre-line break-words rounded-xl bg-surface-2 px-4 py-3"><span className="block text-sm font-semibold">Alasan dari panitia</span><strong className="text-heading">{data.alasan_tolak}</strong></p>
      )}
      <dl className="mt-4 space-y-2">
        <Baris label="Masjid" isi={data.nama_masjid} />
        {data.status === 'MENUNGGU' && <>
          <Baris label="Paket" isi={`${PAKET[data.jenis_pilihan]}, ${data.jumlah_slot} nama`} />
          {data.porsi_info && <Baris label="Jatah daging" isi={data.porsi_info} />}
          <div>
            <dt className="text-sm text-muted">Nama pengqurban</dt>
            <dd><ol className="list-decimal space-y-1 pl-6 font-semibold text-heading">{data.daftar_nama.map((n, i) => <li key={i} className="break-words">{n}</li>)}</ol></dd>
          </div>
        </>}
      </dl>
      {data.cp_panitia.length > 0 && (
        <div className="mt-5 flex flex-col gap-2.5">
          {data.cp_panitia.map((k) => (
            <a key={k.no_hp} href={tautanWa(k.no_hp, pesan)} target="_blank" rel="noopener noreferrer" className={`${TOMBOL.utama} min-h-12 py-2 text-base`}>
              <MessageCircle size={18} aria-hidden className="flex-shrink-0" /> <span className="min-w-0 break-words">Tanya Panitia via WA ({k.nama})</span>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}

function Baris({ label, isi }: { label: string; isi: string }) {
  return <div><dt className="text-sm text-muted">{label}</dt><dd className="whitespace-pre-line break-words font-semibold text-heading">{isi}</dd></div>
}
