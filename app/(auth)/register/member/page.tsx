'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { periksaSandi, SandiBaru } from '@/components/auth/IsianSandi'
import KerangkaAuth, { Galat, TAUTAN } from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { Isian } from '@/components/ui/kontrol'
import { pesanDaftar, simpanVerifikasi } from '@/lib/auth'
import { createClient } from '@/lib/supabase/client'

export default function RegisterMemberPage() {
  const router = useRouter()
  const [form, setForm] = useState({ nama: '', email: '', sandi: '', ulang: '' })
  const [memuat, setMemuat] = useState(false)
  const [error, setError] = useState('')
  const isi = (kolom: keyof typeof form) => (nilai: string) => setForm((f) => ({ ...f, [kolom]: nilai }))

  async function daftar(e: React.FormEvent) {
    e.preventDefault()
    const nama = form.nama.trim(), email = form.email.trim()
    const salah = !nama || !email ? 'Isi nama dan email dulu' : periksaSandi(form.sandi, form.ulang)
    if (salah) { setError(salah); return }
    setError('')
    setMemuat(true)
    const { error: gagal } = await createClient().auth.signUp({
      email,
      password: form.sandi,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: { nama_lengkap: nama } },
    })
    if (gagal) {
      setError(pesanDaftar(gagal))
      setMemuat(false)
      return
    }
    simpanVerifikasi({ email, dikirimPada: Date.now() })
    router.push('/verify-email')
  }

  return (
    <KerangkaAuth judul="Bergabung sebagai Panitia" keterangan="Setelah mendaftar, pengurus masjid Anda yang menambahkan akun ini."
      kaki={<p><Link href="/register" className={TAUTAN}>Kembali</Link> atau <Link href="/login" className={TAUTAN}>masuk dengan akun yang ada</Link></p>}>
      <form onSubmit={daftar} noValidate className="space-y-4">
        <Galat>{error}</Galat>
        <Isian label="Nama Lengkap" autoComplete="name" required maxLength={255} value={form.nama} onChange={(e) => isi('nama')(e.target.value)} />
        <Isian label="Email" type="email" autoComplete="email" inputMode="email" required value={form.email} onChange={(e) => isi('email')(e.target.value)} />
        <SandiBaru sandi={form.sandi} ulang={form.ulang} onSandi={isi('sandi')} onUlang={isi('ulang')} />
        <button type="submit" disabled={memuat} className={`${TOMBOL.utama} w-full`}>{memuat ? 'Mendaftar...' : 'Daftar'}</button>
      </form>
    </KerangkaAuth>
  )
}
