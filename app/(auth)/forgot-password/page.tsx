'use client'

import { useState } from 'react'
import Link from 'next/link'
import KerangkaAuth, { Galat, TAUTAN } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { Isian } from '@/components/ui/kontrol'
import { pesanAuth } from '@/lib/auth'
import { createClient } from '@/lib/supabase/client'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [memuat, setMemuat] = useState(false)
  const [error, setError] = useState('')
  const [terkirim, setTerkirim] = useState(false)

  async function kirim(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) { setError('Isi email Anda dulu'); return }
    setError('')
    setMemuat(true)
    const { error: gagal } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback`,
    })
    setMemuat(false)
    if (gagal) setError(pesanAuth(gagal, 'Email gagal dikirim. Coba lagi beberapa saat lagi.'))
    else setTerkirim(true)
  }

  const kaki = <p><Link href="/login" className={TAUTAN}>Kembali ke halaman masuk</Link></p>
  if (terkirim) return (
    <KerangkaAuth judul="Cek Email Anda" kaki={kaki}>
      <div role="status" className="space-y-3 text-sm text-body">
        <p>Bila <strong className="break-all text-heading">{email.trim()}</strong> terdaftar, link untuk membuat password baru sudah dikirim ke sana. Link berlaku 1 jam.</p>
        <p>Belum masuk? Periksa folder Spam, atau pastikan alamatnya tidak salah ketik.</p>
      </div>
      <button type="button" onClick={() => setTerkirim(false)} className={`${TOMBOL.sekunder} mt-4 w-full`}>Ubah Email atau Kirim Lagi</button>
    </KerangkaAuth>
  )

  return (
    <KerangkaAuth judul="Lupa Password?" keterangan="Kami kirim link untuk membuat password baru." kaki={kaki}>
      <form onSubmit={kirim} noValidate className="space-y-4">
        <Galat>{error}</Galat>
        <Isian label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" disabled={memuat} className={`${TOMBOL.utama} w-full`}>{memuat ? 'Mengirim...' : 'Kirim Link Reset'}</button>
      </form>
    </KerangkaAuth>
  )
}
