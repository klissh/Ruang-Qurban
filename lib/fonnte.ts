import 'server-only'
import { normalisasiHp } from '@/lib/lapangan'
import { rupiah } from '@/lib/pendaftaran'

// ============================================================
// Fonnte WhatsApp API Integration
// ============================================================

const FONNTE_API_URL = 'https://api.fonnte.com/send'
const BATAS_WAKTU_MS = 10_000

interface SendMessageParams {
  target: string    // nomor HP tujuan (format: 628xxx)
  message: string
  demo: boolean     // workspace demo tidak pernah mengirim pesan sungguhan
  delay?: number    // delay antar pesan dalam detik (hindari spam)
}

export async function sendWhatsApp({ target, message, demo, delay = 2 }: SendMessageParams) {
  if (demo) return { success: false, reason: 'demo' }
  const token = process.env.FONNTE_TOKEN
  if (!token) {
    console.warn('[Fonnte] FONNTE_TOKEN tidak ditemukan, skip notifikasi')
    return { success: false, reason: 'no_token' }
  }

  const formattedTarget = normalisasiHp(target)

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
    return { success: data.status === true, data }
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
  namaJamaah: string
  kodeResi: string
  kodeJamaah: string | null
  namaWorkspace: string
  kodePublik: string
  baseUrl: string
  lunas: boolean
  terbayar: number
}): string {
  return `Assalamu'alaikum Warahmatullahi Wabarakatuh

Yth. Bapak/Ibu *${params.namaJamaah}*,

Alhamdulillah, pendaftaran qurban Anda di *${params.namaWorkspace}* sudah *disetujui*.

Nomor hewan: *${params.kodeResi}*${params.kodeJamaah && params.kodeJamaah !== params.kodeResi ? `\nNomor jamaah: *${params.kodeJamaah}*` : ''}
Pembayaran diterima: *${rupiah(params.terbayar)}* (${params.lunas ? 'Lunas' : 'DP'})
Kode tracking: *${params.kodePublik}*

Pantau status qurban Anda di:
${params.baseUrl}/tracking?kode=${params.kodePublik}

Semoga ibadah qurban Anda diterima oleh Allah SWT.`
}

// ============================================================
// Kirim notifikasi ke semua jamaah dalam satu hewan
// ============================================================

export async function notifikasiJamaahHewan(params: {
  jamaahList: Array<{ nama_lengkap: string; no_hp: string | null }>
  kodeResi: string
  kodePublik: string
  status: 'SEDANG_DISEMBELIH' | 'SELESAI'
  namaWorkspace: string
  baseUrl: string
  adaDokumentasi: boolean
  demo: boolean
}) {
  const { jamaahList, kodeResi, kodePublik, status, namaWorkspace, baseUrl, adaDokumentasi, demo } = params

  const results: Array<{ jamaah: string; success: boolean; [key: string]: unknown }> = []

  for (const jamaah of jamaahList) {
    if (!jamaah.no_hp) continue

    const message = status === 'SEDANG_DISEMBELIH'
      ? buildPesanDisembelih({ namaJamaah: jamaah.nama_lengkap, kodeResi, namaWorkspace, kodePublik, baseUrl })
      : buildPesanSelesai({ namaJamaah: jamaah.nama_lengkap, kodeResi, namaWorkspace, kodePublik, baseUrl, adaDokumentasi })

    const result = await sendWhatsApp({
      target: jamaah.no_hp,
      message,
      demo,
      delay: 3, // 3 detik jeda antar pesan
    })

    results.push({ jamaah: jamaah.nama_lengkap, ...result })
  }

  return results
}
