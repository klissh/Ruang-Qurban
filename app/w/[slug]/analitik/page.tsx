import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { dataOrThrow, getCachedActivePeriode, requirePageAccess } from '@/lib/access'
import { bacaPaket } from '@/lib/daftar'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { FASE_SEMBELIH, persen, sudahDisembelih } from '@/lib/lapangan'
import { paketTampil } from '@/lib/paket'
import { rupiah } from '@/lib/pendaftaran'
import { STATUS_ANTAR_CONFIG, STATUS_CONFIG } from '@/lib/statusLabels'
import { JUDUL, KARTU } from '@/components/ui/gaya'
import TanpaPeriode from '@/components/ui/TanpaPeriode'
import SegarkanData from './SegarkanData'
import type { StatusAntar, StatusHewan } from '@/types'

function Bar({ nilai, warna }: { nilai: number; warna: string }) {
  return (
    <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-3">
      <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${nilai}%`, background: warna }} />
    </div>
  )
}

function KartuProgres({ judul, bagian, total, satuan }: { judul: string; bagian: number; total: number; satuan: string }) {
  const nilai = persen(bagian, total)
  return (
    <div className={`${KARTU} p-3.5 sm:p-5`}>
      <h2 className="text-xs font-bold text-body sm:text-sm">{judul}</h2>
      <p className="my-1 text-3xl font-extrabold tracking-tight text-primary-text sm:text-4xl">{nilai}%</p>
      <Bar nilai={nilai} warna="var(--primary)" />
      <p className="mt-2 text-xs text-muted">{bagian} dari {total} {satuan}</p>
    </div>
  )
}

export default async function AnalitikPage() {
  const access = await requirePageAccess('analitik')
  const { supabase, workspaceId: wid, workspace, isSuperAdmin, permissions } = access

  const periode = dataOrThrow(await getCachedActivePeriode(wid))
  if (!periode) return <TanpaPeriode judul="Ringkasan" slug={workspace.slug} bisaBuat={isSuperAdmin} />

  const [semuaPaket, perPaketRes, hewanRes, jamaahRes, antarRes] = await Promise.all([
    bacaPaket(access),
    supabase.rpc('ringkasan_paket', { p_periode_id: periode.id }),
    fetchAllRows((dari, sampai) => supabase
      .from('hewan')
      .select('jenis_hewan, status')
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .order('id')
      .range(dari, sampai)),
    supabase
      .from('jamaah')
      .select('id', { count: 'exact', head: true })
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .is('deleted_at', null),
    // Hanya hewan SELESAI, supaya angkanya sama dengan daftar di halaman Pengantaran
    fetchAllRows((dari, sampai) => supabase
      .from('jamaah')
      .select('status_antar, hewan!inner(status)')
      .eq('id_workspace', wid)
      .eq('periode_id', periode.id)
      .is('deleted_at', null)
      .eq('hewan.status', 'SELESAI')
      .order('id')
      .range(dari, sampai)),
  ])
  dataOrThrow(jamaahRes)
  const hewan = (dataOrThrow(hewanRes) ?? []) as { jenis_hewan: string; status: StatusHewan }[]
  const antar = dataOrThrow(antarRes) ?? []

  const totalJamaah = jamaahRes.count ?? 0
  const sapi = hewan.filter((h) => h.jenis_hewan === 'SAPI').length
  const jumlahStatus = (s: StatusHewan) => hewan.filter((h) => h.status === s).length
  const jumlahAntar = (s: StatusAntar) => antar.filter((j) => j.status_antar === s).length

  const perPaket = (dataOrThrow(perPaketRes) ?? []) as { id_paket: string; hewan: number; jamaah: number; tagihan: number; terbayar: number }[]
  const baris = paketTampil(semuaPaket, perPaket).map((p) => ({
    ...p, ...(perPaket.find((r) => r.id_paket === p.id) ?? { hewan: 0, jamaah: 0, tagihan: 0, terbayar: 0 }),
  }))
  const kelompok = [
    { judul: 'Paket Masjid (Beli)', isi: baris.filter((b) => !b.butuh_kedatangan) },
    { judul: 'Penitipan Sendiri', isi: baris.filter((b) => b.butuh_kedatangan) },
  ].filter((k) => k.isi.length)

  const angka = [
    { label: 'Total Hewan', nilai: hewan.length },
    { label: 'Sapi', nilai: sapi },
    { label: 'Kambing', nilai: hewan.length - sapi },
    { label: 'Total Jamaah', nilai: totalJamaah },
  ]

  return (
    <div className="animate-slide-up space-y-3 sm:space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={JUDUL}>Ringkasan</h1>
          <p className="mt-0.5 truncate text-sm text-muted">{periode.nama_event ?? `Qurban ${periode.tahun}`}</p>
        </div>
        <SegarkanData waktu={new Date().toISOString()} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <KartuProgres judul="Progres Sembelih" satuan="hewan sudah disembelih"
          bagian={hewan.filter((h) => sudahDisembelih(h.status)).length} total={hewan.length} />
        <KartuProgres judul="Progres Pengantaran" satuan="jamaah sudah menerima"
          bagian={jumlahAntar('SUDAH_DIANTAR')} total={totalJamaah} />
      </div>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {angka.map(({ label, nilai }) => (
          <div key={label} className={`${KARTU} flex flex-col-reverse px-3.5 py-2.5 sm:px-5 sm:py-3.5`}>
            <dt className="text-xs font-medium text-muted">{label}</dt>
            <dd className="text-2xl font-extrabold tracking-tight text-heading">{nilai}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="judul-per-paket" className={`${KARTU} p-4`}>
        <h2 id="judul-per-paket" className="text-sm font-bold text-heading">Hewan &amp; Kas per Paket</h2>
        <div className="mt-3 grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
          {kelompok.map(({ judul, isi }) => (
            <div key={judul} role="group" aria-label={judul}>
              <h3 className="flex flex-wrap justify-between gap-x-3 border-b border-line pb-1.5 text-sm font-semibold text-body">
                {judul} <span>{isi.reduce((n, b) => n + b.hewan, 0)} ekor · {rupiah(isi.reduce((n, b) => n + b.terbayar, 0))}</span>
              </h3>
              <ul className="divide-y divide-line">
                {isi.map((b) => (
                  <li key={b.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 break-words"><strong className="text-heading">Tipe {b.kode_huruf}</strong> <span className="text-body">{b.nama}</span>
                      <span className="block text-xs text-muted">{b.hewan} ekor, {b.jamaah} jamaah</span></span>
                    <span className="flex-shrink-0 text-right font-bold text-heading">{rupiah(b.terbayar)}
                      <span className="block text-xs font-normal text-muted">dari {rupiah(b.tagihan)}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <section aria-labelledby="judul-pipeline" className={KARTU}>
          <h2 id="judul-pipeline" className="px-4 pb-1 pt-4 text-sm font-bold text-heading">Pipeline Penyembelihan</h2>
          {FASE_SEMBELIH.map(({ nama, status }) => {
            const jumlah = status.reduce((n, s) => n + jumlahStatus(s), 0)
            const nada = STATUS_CONFIG[status[0]]
            return (
              <details key={nama} className="group border-t border-line first-of-type:border-t-0">
                <summary className="cursor-pointer list-none px-4 py-3 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                  <span className="mb-2 flex min-h-6 items-center gap-2 text-sm">
                    <span className="flex-1 font-semibold" style={{ color: nada.color }}>{nama}</span>
                    <span className="font-extrabold text-heading">{jumlah}</span>
                    <span className="w-10 text-right text-xs text-muted">{persen(jumlah, hewan.length)}%</span>
                    <ChevronDown size={16} aria-hidden className="text-muted transition-transform group-open:rotate-180" />
                  </span>
                  <Bar nilai={persen(jumlah, hewan.length)} warna={nada.dot} />
                </summary>
                <ul className="px-4 pb-3">
                  {status.map((s) => (
                    <li key={s} className="flex items-center gap-2.5 py-1.5 text-sm">
                      <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: STATUS_CONFIG[s].dot }} />
                      <span className="flex-1 text-body">{STATUS_CONFIG[s].label}</span>
                      <span className="font-bold text-heading">{jumlahStatus(s)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
        </section>

        <section aria-labelledby="judul-antar" className={`${KARTU} p-4`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="judul-antar" className="text-sm font-bold text-heading">Ringkasan Pengantaran</h2>
            {permissions.pengantaran !== 'none' && (
              <Link href={`/w/${workspace.slug}/pengantaran`} className="-my-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary-text">
                Buka Pengantaran <ArrowRight size={15} aria-hidden />
              </Link>
            )}
          </div>
          <dl className="grid grid-cols-2 gap-2.5">
            {(Object.keys(STATUS_ANTAR_CONFIG) as StatusAntar[]).map((s) => {
              const { label, color, bg, border } = STATUS_ANTAR_CONFIG[s]
              return (
                <div key={s} className="flex flex-col-reverse rounded-xl border px-3.5 py-2.5" style={{ background: bg, borderColor: border, color }}>
                  <dt className="text-xs font-semibold">{label}</dt>
                  <dd className="text-2xl font-extrabold">{jumlahAntar(s)}</dd>
                </div>
              )
            })}
          </dl>
          <p className="mt-3 text-xs text-muted">
            {antar.length} jamaah siap diantar. {totalJamaah - antar.length} lainnya menunggu hewannya Siap Distribusi.
          </p>
        </section>
      </div>
    </div>
  )
}
