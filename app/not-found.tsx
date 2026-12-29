import Link from 'next/link'
import LayarPesan, { gayaTombol } from '@/components/ui/LayarPesan'

export default function NotFound() {
  return (
    <LayarPesan judul="Halaman Tidak Ditemukan" pesan="Alamat yang Anda buka tidak ada atau sudah dipindahkan.">
      <Link href="/" style={gayaTombol}>Ke Halaman Utama</Link>
    </LayarPesan>
  )
}
