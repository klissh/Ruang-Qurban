'use client'

import { useEffect } from 'react'
import LayarPesan, { gayaTombol } from '@/components/ui/LayarPesan'
import { DIGEST_LAYANAN_OFFLINE, PESAN_LAYANAN_OFFLINE } from '@/lib/errors'

export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error) }, [error])
  const offline = error.digest === DIGEST_LAYANAN_OFFLINE

  return (
    <LayarPesan
      judul={offline ? 'Layanan Tidak Tersedia' : 'Terjadi Kesalahan'}
      pesan={offline ? PESAN_LAYANAN_OFFLINE : `Halaman gagal dimuat. Coba lagi, atau laporkan kode ini: ${error.digest ?? '-'}`}
    >
      {/* Muat ulang penuh: reset() saja tidak mengambil ulang data server */}
      <button style={gayaTombol} onClick={() => window.location.reload()}>Coba Lagi</button>
    </LayarPesan>
  )
}
