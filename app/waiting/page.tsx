'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { isAuthOffline } from '@/lib/errors'
import { Moon, Clock, LogOut } from 'lucide-react'

const MARQUEE_TEXT = 'Mohon menunggu untuk diinvite ke workspace · Silakan hubungi Super Admin workspace Anda · '

export default function WaitingPage() {
  const router = useRouter()
  const supabase = createClient()
  const [checking, setChecking] = useState(true)

  async function checkWorkspace() {
    const { data: { user }, error } = await supabase.auth.getUser()
    // Layanan auth mati bukan alasan untuk mengeluarkan user: coba lagi 30 detik berikutnya
    if (!user && isAuthOffline(error)) {
      setChecking(false)
      return
    }
    if (!user) {
      router.push('/login')
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id_workspace')
      .eq('id', user.id)
      .maybeSingle()

    // Halaman utama yang memilih tujuan sesuai izin
    if (profile?.id_workspace) router.push('/')
    setChecking(false)
  }

  // Poll every 30 seconds
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- setState baru terjadi setelah await
    checkWorkspace()
    const interval = setInterval(checkWorkspace, 30000)
    return () => clearInterval(interval)
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center"
      style={{ background: 'var(--canvas)' }}
    >

      {/* Marquee */}
      <div
        className="fixed top-0 left-0 right-0 py-2.5 overflow-hidden"
        style={{ background: 'var(--primary-soft)', borderBottom: '1px solid var(--primary-line)' }}
      >
        <div
          className="whitespace-nowrap text-xs font-medium"
          style={{
            color: 'var(--primary-text)',
            animation: 'marquee 28s linear infinite',
            display: 'inline-block',
          }}
        >
          {MARQUEE_TEXT.repeat(6)}
        </div>
      </div>

      <style>{`
        @keyframes marquee {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>

      <div className="relative z-10 text-center px-6 mt-10">
        {/* Icon */}
        <div className="inline-flex mb-8">
          <div
            className="w-24 h-24 rounded-3xl flex items-center justify-center"
            style={{ background: '#ffffff', boxShadow: 'var(--shadow-kartu)', padding: '14px' }}
          >
            <img src="/logo.png" alt="Ruang Qurban" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        </div>

        <div
          className="w-2.5 h-2.5 rounded-full mx-auto mb-6"
          style={{
            background: 'var(--primary)',
            boxShadow: '0 0 0 3px var(--primary-soft)',
            animation: 'pulse 2s ease-in-out infinite',
          }}
        />
        <style>{`@keyframes pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(0.85)} }`}</style>

        <h1
          className="text-2xl font-extrabold mb-3"
          style={{ color: 'var(--heading)', letterSpacing: '-0.5px' }}
        >
          Menunggu Undangan Workspace
        </h1>
        <p
          className="text-sm max-w-sm mx-auto leading-relaxed mb-10"
          style={{ color: 'var(--muted)' }}
        >
          Akun Anda sudah terdaftar. Super Admin workspace akan menambahkan Anda.
          Halaman ini otomatis memperbarui setiap 30 detik.
        </p>

        <div className="flex flex-col items-center gap-3">
          <button
            onClick={() => { setChecking(true); checkWorkspace() }}
            disabled={checking}
            className="px-6 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-50"
            style={{ background: 'var(--primary-soft)', border: '1px solid var(--primary-line)', color: 'var(--primary-text)', cursor: 'pointer' }}
          >
            {checking ? 'Memeriksa...' : 'Periksa Sekarang'}
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 px-5 py-2 rounded-xl text-xs transition-all"
            style={{ background: 'none', border: '1px solid var(--border)', color: 'var(--muted)', cursor: 'pointer' }}
          >
            <LogOut size={13} /> Keluar
          </button>
        </div>
      </div>
    </div>
  )
}
