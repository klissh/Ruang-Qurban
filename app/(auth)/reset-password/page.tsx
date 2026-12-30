'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { periksaSandi, SandiBaru } from '@/components/auth/IsianSandi'
import KerangkaAuth, { Galat } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { pesanAuth } from '@/lib/auth'
import { createClient } from '@/lib/supabase/client'

export default function ResetPasswordPage() {
  const [tahap, setTahap] = useState<'memeriksa' | 'siap' | 'tanpa_sesi' | 'selesai'>('memeriksa')
  const [sandi, setSandi] = useState('')
  const [ulang, setUlang] = useState('')
  const [memuat, setMemuat] = useState(false)
  const [error, setError] = useState('')

  // Sesi dibuat oleh link di email lewat /auth/callback. Pengunjung demo tidak punya password untuk diganti.
  useEffect(() => {
    createClient().auth.getSession().then(({ data: { session } }) =>
      setTahap(session && !session.user.is_anonymous ? 'siap' : 'tanpa_sesi'))
  }, [])

  async function simpan(e: React.FormEvent) {
    e.preventDefault()
    const salah = periksaSandi(sandi, ulang)
    if (salah) { setError(salah); return }
    setError('')
    setMemuat(true)
    const { error: gagal } = await createClient().auth.updateUser({ password: sandi })
    setMemuat(false)
    if (!gagal) setTahap('selesai')
    else if (gagal.status === 401 || gagal.status === 403 || gagal.name === 'AuthSessionMissingError') setTahap('tanpa_sesi')
    else setError(pesanAuth(gagal, 'Password gagal diperbarui. Coba lagi.'))
  }

  if (tahap === 'selesai') return (
    <KerangkaAuth judul="Password Diperbarui" keterangan="Mulai sekarang masuk dengan password baru Anda.">
      <Link href="/" className={`${TOMBOL.utama} w-full`}>Lanjut ke Ruang Qurban</Link>
    </KerangkaAuth>
  )
  if (tahap === 'tanpa_sesi') return (
    <KerangkaAuth judul="Link Sudah Tidak Berlaku" keterangan="Link reset password hanya bisa dipakai sekali dan berlaku 1 jam. Minta link baru, lalu buka dari email terbaru.">
      <Link href="/forgot-password" className={`${TOMBOL.utama} w-full`}>Minta Link Baru</Link>
    </KerangkaAuth>
  )
  return (
    <KerangkaAuth judul="Buat Password Baru">
      <form onSubmit={simpan} noValidate className="space-y-4">
        <Galat>{error}</Galat>
        <SandiBaru sandi={sandi} ulang={ulang} onSandi={setSandi} onUlang={setUlang} />
        <button type="submit" disabled={memuat || tahap === 'memeriksa'} className={`${TOMBOL.utama} w-full`}>{memuat ? 'Menyimpan...' : 'Simpan Password Baru'}</button>
      </form>
    </KerangkaAuth>
  )
}
