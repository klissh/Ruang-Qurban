import 'server-only'
import { hpUntukTautan } from '@/lib/lapangan'
import { rupiah } from '@/lib/pendaftaran'
import { BAYAR_CONFIG } from '@/lib/statusLabels'
import type { HasilWa, StatusBayar } from '@/types'

// ============================================================
// Fonnte WhatsApp API Integration
// ============================================================

const FONNTE_API_URL = 'https://api.fonnte.com/send'
const BATAS_WAKTU_MS = 10_000

interface SendMessageParams {
  target: string | null // nomor HP tujuan, dari tulisan apa pun
  message: string
  demo: boolean     // workspace demo tidak pernah mengirim pesan sungguhan
  delay?: number    // delay antar pesan dalam detik (hindari spam)
}

export async function sendWhatsApp({ target, message, demo, delay = 2 }: SendMessageParams): Promise<{ success: boolean; reason?: string }> {
  // "tidak ada" atau kosong bukan nomor: jangan pernah sampai ke Fonnte sebagai "62"
  const formattedTarget = hpUntukTautan(target)
  if (!formattedTarget) return { success: false, reason: 'nomor_tidak_valid' }
  if (demo) return { success: false, reason: 'demo' }
  const token = process.env.FONNTE_TOKEN
  if (!token) {
    console.warn('[Fonnte] FONNTE_TOKEN tidak ditemukan, skip notifikasi')
    return { success: false, reason: 'no_token' }
  }

  try {
    const res = await fetch(FONNTE_API_URL, {
      method: 'POST',
      headers: {
        Authorization: token,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        target: formattedTarget,
        message,
        delay: String(delay),
      }),
      signal: AbortSignal.timeout(BATAS_WAKTU_MS),
    })

    const data = await res.json()
    if (data.status === true) return { success: true }
    console.error('[Fonnte] Ditolak:', data.reason ?? data.detail ?? res.status)
    return { success: false, reason: 'ditolak' }
  } catch (err) {
    console.error('[Fonnte] Gagal kirim pesan:', err)
    return { success: false, reason: 'network_error' }
  }
}

// ============================================================
// Template Pesan Notifikasi
// ============================================================

export function buildPesanDisembelih(params: {
  namaJamaah: string
  kodeResi: string
  namaWorkspace: string
  kodePublik: string
  baseUrl: string
}): string {
  return `Assalamu'alaikum Warahmatullahi Wabarakatuh 🌙

Yth. Bapak/Ibu *${params.namaJamaah}*,

Kami dari *${params.namaWorkspace}* mengucapkan Selamat Hari Raya Idul Adha.

Hewan qurban Anda (${params.kodeResi}) saat ini *sedang dalam proses penyembelihan*.

Pantau status langsung di:
${params.baseUrl}/tracking?kode=${params.kodePublik}

Semoga ibadah qurban Anda diterima oleh Allah SWT. 🤲`
}

export function buildPesanSelesai(params: {
  namaJamaah: string
  kodeResi: string
  namaWorkspace: string
  kodePublik: string
  baseUrl: string
  adaDokumentasi: boolean
}): string {
  return `Assalamu'alaikum Warahmatullahi Wabarakatuh 🌙

Yth. Bapak/Ibu *${params.namaJamaah}*,

Alhamdulillah, hewan qurban Anda (${params.kodeResi}) telah *selesai disembelih dan dikemas* ✅

${params.adaDokumentasi ? 'Anda dapat menyaksikan dokumentasi penyembelihan di:' : 'Pantau status pengantaran di:'}
${params.baseUrl}/tracking?kode=${params.kodePublik}

Jazakumullah khairan atas kepercayaan Anda.
Panitia Qurban *${params.namaWorkspace}* 🙏`
}

export function buildPesanDisetujui(params: {
  namaPendaftar: string
  kode: string // kode di Tanda Terima, berlaku untuk semua hewan rombongan ini
  jamaah: { nama: string; kode_jamaah: string | null; kode_resi: string }[]
  namaWorkspace: string
  baseUrl: string
  statusBayar: StatusBayar
  terbayar: number
}): string {
  // Satu pesan untuk satu rombongan, dikelompokkan per hewan
  const perHewan = [...new Set(params.jamaah.map((j) => j.kode_resi))].map((kode) => {
    const isi = params.jamaah.filter((j) => j.kode_resi === kode)
    return `*${kode}*
${isi.map((j) => `- ${j.nama}${j.kode_jamaah && j.kode_jamaah !== kode ? ` (${j.kode_jamaah})` : ''}`).join('\n')}`
  })
  return `Assalamu'alaikum Warahmatullahi Wabarakatuh

Yth. Bapak/Ibu *${params.namaPendaftar}*,

Alhamdulillah, pendaftaran qurban Anda di *${params.namaWorkspace}* sudah *disetujui*.

Pembayaran: *${BAYAR_CONFIG[params.statusBayar].label}*${params.terbayar > 0 ? ` (${rupiah(params.terbayar)})` : ''}

${perHewan.join('\n\n')}

Kode lacak Anda tetap sama dengan di Tanda Terima: *${params.kode}*
Pantau sampai pengantaran selesai lewat tautan berikut:
${params.baseUrl}/tracking?kode=${params.kode}

Semoga ibadah qurban Anda diterima oleh Allah SWT.`
}

// ============================================================
// Kirim banyak pesan sekaligus dan laporkan hasil sebenarnya
// ============================================================

/** Bersamaan, jadi lamanya sebatas satu pesan (maks. 10 detik) berapa pun penerimanya. Tidak pernah melempar galat. */
export async function kirimSemua(daftar: { id: string; nama: string; no_hp: string | null; pesan: string }[], demo: boolean): Promise<HasilWa> {
  const hasil = await Promise.all(daftar.map(async (d) => ({
    d, r: await sendWhatsApp({ target: d.no_hp, message: d.pesan, demo, delay: 3 }), // 3 detik jeda antar pesan di antrean Fonnte
  })))
  const dilewati = hasil.filter(({ r }) => r.reason === 'nomor_tidak_valid' || r.reason === 'no_token' || r.reason === 'demo')
  const gagal = hasil.filter((h) => !h.r.success && !dilewati.includes(h))
  return {
    terkirim: hasil.length - dilewati.length - gagal.length,
    gagal: gagal.length,
    dilewati: dilewati.length,
    daftar_gagal: gagal.map(({ d }) => ({ id: d.id, nama: d.nama })),
    ...(hasil.some(({ r }) => r.reason === 'no_token' || r.reason === 'demo') && { tidak_aktif: true }),
  }
}
