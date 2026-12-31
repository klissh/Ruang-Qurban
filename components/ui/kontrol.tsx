'use client'

import { useId } from 'react'
import { ChevronLeft, ChevronRight, ScanLine, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Nada } from '@/lib/statusLabels'
import type { FilterJenis } from '@/lib/lapangan'
import { bacaRupiah, MAX_RUPIAH, PESAN_MAKS_RUPIAH } from '@/lib/pendaftaran'
import ModalPortal from './ModalPortal'
import { INPUT, LABEL, TOMBOL, TOMBOL_IKON } from './gaya'

/** `galat` menggantikan petunjuk di bawah isian dan menandainya salah. */
export function Isian({ label, petunjuk, galat, ...props }: { label: string; petunjuk?: string; galat?: string | null } & React.ComponentProps<'input'>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input id={id} type="text" aria-describedby={petunjuk || galat ? `${id}-p` : undefined} aria-invalid={galat ? true : undefined} {...props} className={`${INPUT} disabled:cursor-not-allowed disabled:bg-surface-2`} />
      <p id={`${id}-p`} aria-live="polite" className={`mt-1 empty:mt-0 ${galat ? 'text-sm font-semibold text-gagal' : 'text-xs text-muted'}`}>{galat || petunjuk}</p>
    </div>
  )
}

/** Nominal rupiah: titik ribuan muncul sendiri. Dengan `name`, yang terkirim ke formulir hanya angkanya. */
export function IsianRupiah({ label, nilai, onUbah, name, galat, ...props }: {
  label: string; petunjuk?: string; galat?: string | null; nilai: number | null; onUbah: (n: number | null) => void; name?: string; disabled?: boolean; placeholder?: string
}) {
  return (
    <>
      <Isian label={label} inputMode="numeric" autoComplete="off" {...props} galat={galat || ((nilai ?? 0) > MAX_RUPIAH ? PESAN_MAKS_RUPIAH : null)}
        value={nilai === null ? '' : nilai.toLocaleString('id-ID')} onChange={(e) => onUbah(bacaRupiah(e.target.value))} />
      {name && <input type="hidden" name={name} value={nilai ?? 0} />}
    </>
  )
}

/** Beberapa pilihan sejajar, satu yang aktif. */
export function PilihSatu<T extends string>({ label, pilihan, nilai, onPilih, turunBaris }: {
  label: string; pilihan: { key: T; label: string }[]; nilai: T | null; onPilih: (v: T) => void
  /** Untuk pilihan banyak: turun baris di layar sempit, bukan menyempit di bawah 44px. */
  turunBaris?: boolean
}) {
  return (
    <div role="group" aria-label={label}>
      <p className={LABEL}>{label}</p>
      <div className={`flex gap-1.5 ${turunBaris ? 'flex-wrap *:min-w-11' : ''}`}>
        {pilihan.map((p) => (
          <button key={p.key} type="button" aria-pressed={nilai === p.key} onClick={() => onPilih(p.key)}
            className={`min-h-11 flex-auto cursor-pointer rounded-xl border px-1.5 text-sm font-semibold ${nilai === p.key
              ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function AreaTeks({ label, petunjuk, ...props }: { label: string; petunjuk?: string } & React.ComponentProps<'textarea'>) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <textarea id={id} rows={2} aria-describedby={petunjuk ? `${id}-p` : undefined} {...props} className={`${INPUT} resize-none`} />
      {petunjuk && <p id={`${id}-p`} className="mt-1 text-xs text-muted">{petunjuk}</p>}
    </div>
  )
}

/** Checkbox asli dengan area sentuh 44px. */
export function Centang({ label, checked, sebagian = false, onChange }: {
  label: string; checked: boolean; sebagian?: boolean; onChange: () => void
}) {
  const id = useId()
  return (
    <label htmlFor={id} onClick={(e) => e.stopPropagation()}
      className="flex min-h-[44px] min-w-[44px] flex-shrink-0 cursor-pointer items-center justify-center">
      <span className="sr-only">{label}</span>
      <input id={id} type="checkbox" checked={checked} onChange={onChange}
        ref={(el) => { if (el) el.indeterminate = sebagian && !checked }}
        className="h-5 w-5 cursor-pointer accent-(--primary-solid)" />
    </label>
  )
}

export function KotakCari({ label, nilai, onUbah }: { label: string; nilai: string; onUbah: (v: string) => void }) {
  const id = useId()
  return (
    <div className="relative min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search size={16} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
      <input id={id} type="text" enterKeyHint="search" autoComplete="off" value={nilai} placeholder={label}
        onChange={(e) => onUbah(e.target.value)} className={`${INPUT} pl-10 text-ellipsis ${nilai ? 'pr-11' : ''}`} />
      {nilai && (
        <button type="button" aria-label="Hapus pencarian" onClick={() => onUbah('')} className={`${TOMBOL_IKON} absolute right-0 top-0`}>
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  )
}

const JENIS: [FilterJenis, string][] = [['SEMUA', 'Semua'], ['SAPI-A', 'Sapi A'], ['SAPI-B', 'Sapi B'], ['KAMBING', 'Kambing']]

export function PilihJenis({ nilai, onPilih, jumlah }: {
  nilai: FilterJenis; onPilih: (f: FilterJenis) => void; jumlah: (f: FilterJenis) => number
}) {
  return (
    <div role="group" aria-label="Jenis hewan" className="grid grid-cols-4 rounded-xl border border-line-strong bg-surface p-0.5 lg:w-96 lg:flex-shrink-0">
      {JENIS.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={nilai === key} onClick={() => onPilih(key)}
          className={`min-h-11 cursor-pointer whitespace-nowrap rounded-[10px] text-xs font-semibold sm:text-sm ${nilai === key ? 'bg-primary-soft text-primary-text' : 'text-body hover:bg-surface-2'}`}>
          {label} <span className="font-bold">{jumlah(key)}</span>
        </button>
      ))}
    </div>
  )
}

export function BarisChip<T extends string>({ label, pilihan, nilai, onPilih }: {
  label: string; nilai: T; onPilih: (v: T) => void
  pilihan: { key: T; label: string; jumlah?: number; nada?: Nada }[]
}) {
  return (
    // HP: digeser ke samping sampai tepi layar. Layar lebar: turun baris, jadi tidak ada yang terpotong.
    <div role="group" aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto scroll-smooth whitespace-nowrap px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
      {pilihan.map(({ key, label: teks, jumlah, nada }) => {
        const aktif = nilai === key
        return (
          <button key={key} type="button" aria-pressed={aktif} onClick={() => onPilih(key)}
            style={aktif && nada ? { background: nada.bg, color: nada.color, borderColor: nada.border } : undefined}
            className={`min-h-11 flex-shrink-0 cursor-pointer rounded-full border px-3.5 text-sm font-semibold ${aktif ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
            {teks}{jumlah !== undefined && <span className="ml-1.5 font-bold">{jumlah}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** perHalaman 0 = semua. */
export function Paginasi({ total, halaman, perHalaman, pilihan, satuan, onHalaman, onPerHalaman }: {
  total: number; halaman: number; perHalaman: number; pilihan: number[]; satuan: string
  onHalaman: (n: number) => void; onPerHalaman: (n: number) => void
}) {
  if (total === 0) return null
  const ukuran = perHalaman || total
  const jumlahHalaman = Math.ceil(total / ukuran)
  return (
    <nav aria-label="Halaman daftar" className="mt-4 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
      <p className="text-xs text-muted">
        {Math.min((halaman - 1) * ukuran + 1, total)}–{Math.min(halaman * ukuran, total)} dari {total} {satuan}
      </p>
      {jumlahHalaman > 1 && (
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Halaman sebelumnya" disabled={halaman <= 1} onClick={() => onHalaman(halaman - 1)}
            className={`${TOMBOL_IKON} border border-line-strong bg-surface`}><ChevronLeft size={18} aria-hidden /></button>
          <span className="min-w-16 text-center text-sm font-semibold text-body">{halaman} / {jumlahHalaman}</span>
          <button type="button" aria-label="Halaman berikutnya" disabled={halaman >= jumlahHalaman} onClick={() => onHalaman(halaman + 1)}
            className={`${TOMBOL_IKON} border border-line-strong bg-surface`}><ChevronRight size={18} aria-hidden /></button>
        </div>
      )}
      <div role="group" aria-label={`Jumlah ${satuan} per halaman`} className="flex gap-1.5">
        {pilihan.map((n) => (
          <button key={n} type="button" aria-pressed={perHalaman === n} onClick={() => onPerHalaman(n)}
            className={`min-h-11 min-w-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold ${perHalaman === n ? 'border-primary-line bg-primary-soft text-primary-text' : 'border-line-strong bg-surface text-body hover:bg-surface-2'}`}>
            {n || 'Semua'}
          </button>
        ))}
      </div>
    </nav>
  )
}

/** Bilah aksi massal, mengambang di atas navigasi bawah HP. */
export function BilahMassal({ jumlah, satuan, onBatal, onUbah }: {
  jumlah: number; satuan: string; onBatal: () => void; onUbah: () => void
}) {
  if (jumlah === 0) return null
  return (
    <ModalPortal>
      <div role="region" aria-label="Aksi massal"
        className="fixed inset-x-4 bottom-[calc(var(--nav-bawah)+1rem)] z-30 mx-auto flex max-w-lg items-center gap-2 rounded-2xl border border-primary-line bg-surface p-2.5 pl-4 shadow-(--shadow-modal) lg:bottom-6 lg:left-68">
        <p aria-live="polite" className="min-w-0 flex-1 text-sm text-body"><strong className="text-primary-text">{jumlah}</strong> {satuan} dipilih</p>
        <button type="button" onClick={onBatal} className={`${TOMBOL.sekunder} px-3`}>Batal</button>
        <button type="button" onClick={onUbah} className={`${TOMBOL.utama} px-3`}>Ubah Status</button>
      </div>
    </ModalPortal>
  )
}

/** Tombol mengambang di jangkauan jempol, di atas navigasi bawah HP. */
export function TombolScan({ onClick }: { onClick: () => void }) {
  return (
    <ModalPortal>
      <button type="button" onClick={onClick}
        className={`${TOMBOL.utama} fixed bottom-[calc(var(--nav-bawah)+1rem)] right-4 z-30 min-h-14 rounded-full px-5 text-base shadow-(--shadow-modal) lg:bottom-6 lg:right-8`}>
        <ScanLine size={20} aria-hidden /> Scan QR
      </button>
    </ModalPortal>
  )
}

/** Clipboard hanya tersedia di https/localhost; bila gagal, teksnya ditampilkan supaya bisa disalin manual. */
export async function salin(teks: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(teks)
    return true
  } catch {
    toast.error(`Tidak bisa menyalin otomatis. Salin manual: ${teks}`, { duration: 10000 })
    return false
  }
}
