'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import KerangkaAuth, { Galat, TAUTAN } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { Isian } from '@/components/ui/kontrol'
import { bacaVerifikasi, pesanAuth, simpanVerifikasi } from '@/lib/auth'
import { createClient } from '@/lib/supabase/client'
import { useDiBrowser } from '@/lib/useDiBrowser'

const JEDA_MS = 60_000 // sama dengan jeda bawaan Supabase untuk email verifikasi

function KirimUlang() {
  const [tujuan, setTujuan] = useState(bacaVerifikasi)
  const [isian, setIsian] = useState('')
  const [kini, setKini] = useState(Date.now)
  const [mengirim, setMengirim] = useState(false)
  const [error, setError] = useState('')
  const [terkirim, setTerkirim] = useState(false)
  const sisa = Math.min(60, Math.ceil((tujuan.dikirimPada + JEDA_MS - kini) / 1000))

  useEffect(() => {
    const timer = setInterval(() => setKini(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  async function kirim(e: React.FormEvent) {
    e.preventDefault()
    const email = tujuan.email || isian.trim()
    if (!email) { setError('Isi email yang Anda daftarkan'); return }
    setError('')
    setTerkirim(false)
    setMengirim(true)
    const { error: gagal } = await createClient().auth.resend({
      type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    setMengirim(false)
    if (gagal) { setError(pesanAuth(gagal, 'Email gagal dikirim ulang. Coba lagi beberapa saat lagi.')); return }
    const baru = { email, dikirimPada: Date.now() }
    simpanVerifikasi(baru)
    setTujuan(baru)
    setKini(Date.now())
    setTerkirim(true)
  }

  return (
    <form onSubmit={kirim} noValidate className="space-y-4">
      {tujuan.email ? (
        <p className="text-center text-sm text-body">Link verifikasi dikirim ke
          <strong className="mt-0.5 block break-all text-base text-heading">{tujuan.email}</strong>
        </p>
      ) : <Isian label="Email yang Anda daftarkan" type="email" autoComplete="email" inputMode="email" required value={isian} onChange={(e) => setIsian(e.target.value)} />}
      <Galat>{error}</Galat>
      <p role="status" className="text-center text-sm font-semibold text-primary-text empty:hidden">{terkirim && 'Email verifikasi sudah dikirim ulang.'}</p>
      <button type="submit" disabled={mengirim || sisa > 0} className={`${TOMBOL.sekunder} w-full`}>
        {mengirim ? 'Mengirim...' : sisa > 0 ? `Kirim ulang dalam ${sisa} detik` : 'Kirim Ulang Email Verifikasi'}
      </button>
    </form>
  )
}

export default function VerifyEmailPage() {
  // sessionStorage hanya ada di browser
  const diBrowser = useDiBrowser()
  return (
    <KerangkaAuth judul="Cek Email Anda" keterangan="Buka link di email itu untuk menyelesaikan pendaftaran."
      kaki={<p>Sudah verifikasi? <Link href="/login" className={TAUTAN}>Masuk</Link></p>}>
      {diBrowser ? <KirimUlang /> : <div className="h-28" />}
      <div className="mt-5 border-t border-line pt-4 text-sm text-body">
        <h2 className="font-bold text-heading">Email belum masuk?</h2>
        <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
          <li>Periksa folder Spam atau Promosi, lalu tunggu beberapa menit.</li>
          <li>Alamatnya salah ketik? Akun dengan alamat yang salah tidak akan aktif.<br /><Link href="/register" className={TAUTAN}>Daftar ulang dengan email yang benar</Link></li>
          <li>Pernah mendaftar dengan email ini?<br /><Link href="/forgot-password" className={TAUTAN}>Buat password baru</Link></li>
        </ul>
      </div>
    </KerangkaAuth>
  )
}
