'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import KerangkaAuth from '@/components/auth/KerangkaAuth'
import { TOMBOL } from '@/components/ui/gaya'
import { salin } from '@/components/ui/kontrol'
import { isAuthOffline } from '@/lib/errors'
import { createClient } from '@/lib/supabase/client'

export default function WaitingPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [memeriksa, setMemeriksa] = useState(true)

  const periksa = useCallback(async () => {
    const supabase = createClient()
    const { data: { user }, error } = await supabase.auth.getUser()
    // Layanan auth mati bukan alasan untuk mengeluarkan user: coba lagi 30 detik berikutnya
    if (!user && !isAuthOffline(error)) { router.push('/login'); return }
    if (user) {
      setEmail(user.email ?? '')
      const { data: profile } = await supabase.from('profiles').select('id_workspace').eq('id', user.id).maybeSingle()
      // Halaman utama yang memilih tujuan sesuai izin
      if (profile?.id_workspace) router.push('/')
    }
    setMemeriksa(false)
  }, [router])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- setState baru terjadi setelah await
    periksa()
    const interval = setInterval(periksa, 30_000)
    return () => clearInterval(interval)
  }, [periksa])

  async function keluar() {
    await createClient().auth.signOut()
    router.push('/login')
  }

  return (
    <KerangkaAuth judul="Akun Anda Sudah Siap" keterangan="Tinggal satu langkah: pengurus masjid Anda perlu menambahkan akun ini sebagai panitia.">
      <p className="text-sm text-body">Anda masuk sebagai</p>
      <div className="mt-1 flex min-h-11 items-center gap-2">
        <strong className="min-w-0 flex-1 break-all text-heading">{email || 'Memuat email...'}</strong>
        <button type="button" disabled={!email} onClick={async () => { if (await salin(email)) toast.success('Email disalin') }}
          className={`${TOMBOL.sekunder} flex-shrink-0 px-3`}><Copy size={16} aria-hidden /> Salin<span className="sr-only"> email</span></button>
      </div>
      <ol className="mt-4 list-decimal space-y-1.5 border-t border-line pl-5 pt-4 text-sm text-body">
        <li>Kirim email di atas ke Super Admin masjid Anda.</li>
        <li>Minta ditambahkan lewat menu <strong>Manajemen Anggota</strong>.</li>
        <li>Halaman ini terbuka sendiri setelah Anda ditambahkan.</li>
      </ol>
      <button type="button" onClick={() => { setMemeriksa(true); periksa() }} disabled={memeriksa} className={`${TOMBOL.utama} mt-5 w-full`}>
        {memeriksa ? 'Memeriksa...' : 'Periksa Sekarang'}
      </button>
      <button type="button" onClick={keluar} className={`${TOMBOL.sekunder} mt-2.5 w-full`}><LogOut size={16} aria-hidden /> Keluar</button>
    </KerangkaAuth>
  )
}
