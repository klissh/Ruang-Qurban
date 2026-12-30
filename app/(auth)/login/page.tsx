'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import IsianSandi from '@/components/auth/IsianSandi'
import KerangkaAuth, { Galat, TAUTAN } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { Isian } from '@/components/ui/kontrol'
import { pesanGangguan, simpanVerifikasi } from '@/lib/auth'
import { PESAN_LAYANAN_OFFLINE } from '@/lib/errors'
import { createClient } from '@/lib/supabase/client'

// Kode ?error= dari /auth/callback dan proxy.ts
const PESAN_ERROR: Record<string, string> = {
  service_unavailable: PESAN_LAYANAN_OFFLINE,
  workspace_failed: 'Data masjid gagal dibuat. Belum ada data yang tersimpan, silakan masuk untuk mencoba lagi.',
  verify_failed: 'Link verifikasi tidak valid atau sudah kedaluwarsa.',
  auth_failed: 'Verifikasi gagal. Silakan coba lagi.',
  no_code: 'Link verifikasi tidak lengkap.',
}

function LoginPageContent() {
  const searchParams = useSearchParams()
  const kode = searchParams.get('error') ?? ''
  const from = searchParams.get('from')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [memuat, setMemuat] = useState(false)
  const [error, setError] = useState(PESAN_ERROR[kode] ?? '')
  const [perluVerifikasi, setPerluVerifikasi] = useState(['verify_failed', 'auth_failed', 'no_code'].includes(kode))

  async function masuk(e: React.FormEvent) {
    e.preventDefault()
    setPerluVerifikasi(false)
    if (!email || !password) { setError('Isi email dan password dulu'); return }
    setError('')
    setMemuat(true)
    const { data, error: authError } = await createClient().auth.signInWithPassword({ email, password })
    if (authError || !data.user) {
      const belumVerifikasi = authError?.code === 'email_not_confirmed' || authError?.message === 'Email not confirmed'
      if (belumVerifikasi) simpanVerifikasi({ email, dikirimPada: 0 })
      setPerluVerifikasi(belumVerifikasi)
      setError(belumVerifikasi ? 'Email belum diverifikasi. Buka link yang kami kirim ke email Anda.'
        : (authError && pesanGangguan(authError)) ?? 'Email atau password salah')
      setMemuat(false)
      return
    }
    window.location.href = from?.startsWith('/w/') ? from : '/'
  }

  return (
    <KerangkaAuth judul="Masuk ke Ruang Qurban" keterangan="Untuk panitia dan pengurus masjid"
      kaki={<>
        <p>Belum punya akun? <Link href="/register" className={TAUTAN}>Daftar</Link></p>
        <p>Jamaah? <Link href="/tracking" className={TAUTAN}>Lacak hewan qurban Anda</Link></p>
      </>}>
      <form onSubmit={masuk} noValidate className="space-y-4">
        <Galat>{error && <>{error}{perluVerifikasi && <><br /><Link href="/verify-email" className="inline-flex min-h-11 items-center font-bold underline">Kirim ulang email verifikasi</Link></>}</>}</Galat>
        <Isian label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <IsianSandi label="Password" nilai={password} onUbah={setPassword} />
        <button type="submit" disabled={memuat} className={`${TOMBOL.utama} w-full`}>{memuat ? 'Memproses...' : 'Masuk'}</button>
        <p className="text-center text-sm"><Link href="/forgot-password" className={TAUTAN}>Lupa password?</Link></p>
      </form>
    </KerangkaAuth>
  )
}

export default function LoginPage() {
  return <Suspense fallback={null}><LoginPageContent /></Suspense>
}
